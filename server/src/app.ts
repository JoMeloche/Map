import { existsSync } from "node:fs";
import { join } from "node:path";
import compress from "@fastify/compress";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import { Basemap, mapStyle } from "./basemap.ts";
import { CameraStore } from "./cameras/index.ts";
import { addCameras } from "./cameras/match.ts";
import type { ClosureStore, FeedFile } from "./closures/store.ts";
import type { Config } from "./config.ts";
import { ApiError } from "./errors.ts";
import { RateLimit } from "./limit.ts";
import { askValhalla, readRouteRequest, routeAroundClosures } from "./route.ts";
import { reverse, search } from "./search.ts";

// The browser itself refuses to contact any other host, so no library can leak a location.
const CONTENT_POLICY = [
  "default-src 'self'",
  "connect-src 'self'",
  "img-src 'self' data: blob:",
  "style-src 'self' 'unsafe-inline'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const DAY = 24 * 3600;

export async function buildApp(
  config: Config,
  store: ClosureStore,
  cameras = new CameraStore([]),
): Promise<FastifyInstance> {
  // Request logging stays off: a request says where someone is or wants to go.
  const app = Fastify({ logger: false, trustProxy: config.trustProxy, bodyLimit: 64 * 1024 });
  const basemap = new Basemap(join(config.mapDir, "basemap.pmtiles"));
  const ask = askValhalla(config.valhallaUrl);

  await app.register(compress, {
    customTypes: /^(?:text\/|application\/(?:geo\+)?json|application\/x-protobuf|application\/vnd\.mapbox-vector-tile|application\/javascript|image\/svg)/,
  });

  app.addHook("onSend", async (_request, reply) => {
    reply.header("x-content-type-options", "nosniff");
    reply.header("referrer-policy", "no-referrer");
    reply.header("content-security-policy", CONTENT_POLICY);
    // Browsers ask Google or Apple for a position, so pages here may not.
    reply.header("permissions-policy", "geolocation=()");
  });

  app.setErrorHandler((error: Error & { statusCode?: number }, _request, reply) => {
    const known =
      error instanceof ApiError
        ? error
        : (error.statusCode ?? 500) < 500
          ? new ApiError("bad_request", "The request could not be read")
          : new ApiError("upstream_unavailable", "Something went wrong on the server");
    if (!(error instanceof ApiError) && known.status >= 500) console.error("server error:", error.name);
    reply.code(known.status).send({ error: { code: known.code, message: known.message } });
  });

  const limited = (most: number) => {
    const limit = new RateLimit(most);
    return async (request: FastifyRequest, reply: FastifyReply) => {
      const wait = limit.hit(request.ip);
      if (wait === 0) return;
      reply.header("retry-after", wait);
      throw new ApiError("rate_limited", "Too many requests. Try again in a moment");
    };
  };
  const forSearch = limited(300);

  app.post("/api/route", { onRequest: limited(60) }, async (request, reply) => {
    const wanted = readRouteRequest(request.body);
    const answer = await routeAroundClosures(wanted, store.current(), ask);
    answer.closures.updated_at = store.updatedAt();
    addCameras(answer.routes, wanted.costing === "auto" ? cameras.current() : []);
    return reply.header("cache-control", "no-store").send(answer);
  });

  app.post("/api/search", { onRequest: forSearch }, async (request, reply) =>
    reply.header("cache-control", "no-store").send(await search(config.photonUrl, request.body)),
  );

  app.post("/api/reverse", { onRequest: forSearch }, async (request, reply) =>
    reply.header("cache-control", "no-store").send(await reverse(config.photonUrl, request.body)),
  );

  const sendFile = (file: () => FeedFile) => async (request: FastifyRequest, reply: FastifyReply) => {
    const { body, etag } = file();
    reply.header("etag", etag).header("cache-control", "no-cache");
    if (request.headers["if-none-match"]?.includes(etag)) return reply.code(304).send();
    return reply.type("application/geo+json").send(body);
  };
  app.get("/api/closures", sendFile(() => store.geojson()));
  app.get("/api/cameras", sendFile(() => cameras.geojson()));

  app.get("/api/health", async () => {
    const [routing, searching, map] = await Promise.all([
      reachable(`${config.valhallaUrl}/status`),
      reachable(`${config.photonUrl}/status`),
      basemap.ready(),
    ]);
    const parts = {
      routing: routing ? "ok" : "down",
      search: searching ? "ok" : "down",
      basemap: map ? "ok" : "down",
      closures: store.health(),
      cameras: cameras.health(),
    };
    return { status: Object.values(parts).every((p) => p === "ok") ? "ok" : "degraded", parts };
  });

  app.get<{ Params: { file: string }; Querystring: { lang?: string } }>(
    "/map/style/:file",
    async (request, reply) => {
      const flavor = /^(light|dark)\.json$/.exec(request.params.file)?.[1] as "light" | "dark" | undefined;
      if (!flavor) throw new ApiError("not_found", "There is no such map style");
      const base = config.publicUrl || `${request.protocol}://${request.host}`;
      reply.header("cache-control", "no-cache");
      return mapStyle(base, flavor, request.query.lang === "fr" ? "fr" : "en", await basemap.maxZoom().catch(() => 15));
    },
  );

  app.get<{ Params: { z: string; x: string; y: string } }>(
    "/map/tiles/:z/:x/:y.mvt",
    async (request, reply) => {
      const [z, x, y] = [request.params.z, request.params.x, request.params.y].map(Number) as [number, number, number];
      if (![z, x, y].every(Number.isInteger) || z < 0 || z > 15 || Math.min(x, y) < 0 || Math.max(x, y) >= 2 ** z) {
        throw new ApiError("not_found", "There is no such tile");
      }
      const tile = await basemap.tile(z, x, y).catch(() => {
        throw new ApiError("upstream_unavailable", "The map is not available");
      });
      reply.header("cache-control", `public, max-age=${DAY}`);
      if (!tile) return reply.code(204).send();
      return reply.type("application/vnd.mapbox-vector-tile").send(tile);
    },
  );

  for (const kind of ["fonts", "sprites"]) {
    await app.register(fastifyStatic, {
      root: join(config.mapDir, kind),
      prefix: `/map/${kind}/`,
      decorateReply: false,
      index: false,
      maxAge: 7 * DAY * 1000,
    });
  }

  if (existsSync(config.webDir)) {
    await app.register(fastifyStatic, { root: config.webDir, prefix: "/", decorateReply: false });
  }

  app.setNotFoundHandler((_request, reply) => {
    reply.code(404).send({ error: { code: "not_found", message: "There is nothing here" } });
  });
  return app;
}

async function reachable(url: string): Promise<boolean> {
  try {
    return (await fetch(url, { signal: AbortSignal.timeout(3000) })).ok;
  } catch {
    return false;
  }
}
