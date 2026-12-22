import type { Closure } from "./closures/types.ts";
import { closureOnRoute, roadKeys } from "./closures/match.ts";
import { inRegion } from "./config.ts";
import { ApiError } from "./errors.ts";
import { decodePolyline, LineIndex, type Position } from "./geo.ts";
import { callUpstream, type UpstreamAnswer } from "./upstream.ts";

const MAX_TRIES = 10;
const LANGUAGES = new Set(["en-CA", "en-US", "fr-FR"]);
const COSTINGS = new Set(["auto", "bicycle", "pedestrian"]);

export interface RouteRequest {
  costing: string;
  [field: string]: unknown;
}

function bad(message: string): never {
  throw new ApiError("bad_request", message);
}

function number(value: unknown, low: number, high: number): number | undefined {
  return typeof value === "number" && value >= low && value <= high ? value : undefined;
}

/** Builds the engine's request from the fields a client may set, and nothing else. */
export function readRouteRequest(input: unknown): RouteRequest {
  if (input === null || typeof input !== "object") bad("Send a JSON object");
  const body = input as Record<string, any>;
  if (!Array.isArray(body.locations) || body.locations.length < 2 || body.locations.length > 10) {
    bad("locations must hold 2 to 10 places");
  }
  const locations = body.locations.map((l: any, i: number) => {
    const lat = number(l?.lat, -90, 90);
    const lon = number(l?.lon, -180, 180);
    if (lat === undefined || lon === undefined) bad(`locations[${i}] needs lat and lon`);
    if (!inRegion(lat, lon)) {
      throw new ApiError("outside_region", "Directions cover Ontario and Quebec only");
    }
    const type = l.type === "via" || l.type === "through" || l.type === "break_through" ? l.type : "break";
    return defined({
      lat,
      lon,
      type,
      heading: number(l.heading, 0, 360),
      heading_tolerance: number(l.heading_tolerance, 0, 180),
      street_side_tolerance: number(l.street_side_tolerance, 0, 1000),
      search_cutoff: number(l.search_cutoff, 0, 35_000),
      radius: number(l.radius, 0, 200),
    });
  });

  const costing = body.costing ?? "auto";
  if (!COSTINGS.has(costing)) bad("costing must be auto, bicycle or pedestrian");
  const auto = body.costing_options?.auto;
  const alternates = locations.length === 2 ? Math.trunc(number(body.alternates, 0, 2) ?? 0) : 0;

  return {
    locations,
    costing,
    costing_options:
      costing === "auto"
        ? {
            auto: defined({
              use_tolls: number(auto?.use_tolls, 0, 1),
              use_highways: number(auto?.use_highways, 0, 1),
              use_ferry: number(auto?.use_ferry, 0, 1),
            }),
          }
        : {},
    language: LANGUAGES.has(body.language) ? body.language : "en-CA",
    units: body.units === "miles" ? "miles" : "kilometers",
    alternates,
    format: "osrm",
    shape_format: "polyline6",
    banner_instructions: true,
    voice_instructions: true,
    // Speed limits for the navigation screen.
    filters: {
      action: "include",
      attributes: [
        "shape_attributes.speed",
        "shape_attributes.speed_limit",
        "shape_attributes.time",
        "shape_attributes.length",
      ],
    },
  };
}

function defined<T extends Record<string, unknown>>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Partial<T>;
}

type Ask = (request: RouteRequest) => Promise<UpstreamAnswer>;

export function askValhalla(url: string): Ask {
  return (request) =>
    callUpstream("directions", `${url}/route`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
    });
}

/**
 * Asks for a route and, while it runs along a closed road, asks again without that road. Only closures
 * actually in the way are excluded, which keeps requests small however many closures there are.
 */
export async function routeAroundClosures(
  request: RouteRequest,
  closures: Closure[],
  ask: Ask,
): Promise<any> {
  const closed = request.costing === "auto" ? closures.filter((c) => c.properties.severity === "closed") : [];
  const excluded = new Map<string, Position[]>();
  let best = readAnswer(await ask(request));
  let blocking = findClosures(best.routes[0], closed);

  for (let i = 0; i < MAX_TRIES && blocking.size > 0; i++) {
    let added = false;
    for (const route of best.routes) {
      for (const [id, points] of findClosures(route, closed)) {
        const known = excluded.get(id) ?? [];
        const fresh = points.filter((p) => !known.some((k) => k[0] === p[0] && k[1] === p[1]));
        if (fresh.length === 0) continue;
        excluded.set(id, [...known, ...fresh]);
        added = true;
      }
    }
    if (!added) break;

    const answer = await ask({
      ...request,
      exclude_locations: [...excluded.values()].flat().map(([lon, lat]) => ({ lat, lon })),
    });
    // No way around, for example because the destination is on the closed road: keep the last route.
    if (!isRoute(answer)) break;
    best = answer.body;
    blocking = findClosures(best.routes[0], closed);
  }

  // An alternative through a closure is worse than no alternative.
  const [first, ...others] = best.routes;
  const routes = [first, ...others.filter((r: any) => findClosures(r, closed).size === 0)];
  return {
    ...best,
    routes,
    closures: {
      avoided: [...excluded.keys()].filter((id) => !blocking.has(id)),
      remaining: [...blocking.keys()],
    },
  };
}

function isRoute(answer: UpstreamAnswer): boolean {
  return answer.status === 200 && answer.body?.code === "Ok" && answer.body.routes?.length > 0;
}

function readAnswer(answer: UpstreamAnswer): any {
  if (isRoute(answer)) return answer.body;
  if (answer.status >= 500) {
    throw new ApiError("upstream_unavailable", "The directions service is not available");
  }
  throw new ApiError("no_route", "No route was found between these places");
}

function findClosures(route: any, closures: Closure[]): Map<string, Position[]> {
  const found = new Map<string, Position[]>();
  if (closures.length === 0) return found;
  const line = decodePolyline(route.geometry, 6);
  const index = new LineIndex(line);
  const roads = new Set<string>();
  for (const leg of route.legs ?? []) {
    for (const step of leg.steps ?? []) {
      for (const name of `${step.name ?? ""};${step.ref ?? ""}`.split(";")) {
        for (const key of roadKeys(name)) roads.add(key);
      }
    }
  }
  for (const closure of closures) {
    const points = closureOnRoute(closure, index, roads);
    if (points.length > 0) found.set(closure.id, points);
  }
  return found;
}
