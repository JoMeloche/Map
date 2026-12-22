import { resolve } from "node:path";

export interface Config {
  host: string;
  port: number;
  /** Address clients use, when a proxy sits in front. Empty: taken from each request. */
  publicUrl: string;
  /** Trust X-Forwarded-* headers. Only turn on behind a proxy that sets them. */
  trustProxy: boolean;
  valhallaUrl: string;
  photonUrl: string;
  mapDir: string;
  webDir: string;
  closureRefreshSeconds: number;
  ontario511Key: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const root = resolve(import.meta.dirname, "../..");
  return {
    host: env.HOST ?? "0.0.0.0",
    port: Number(env.PORT ?? 8080),
    publicUrl: (env.PUBLIC_URL ?? "").replace(/\/+$/, ""),
    trustProxy: env.TRUST_PROXY === "true",
    valhallaUrl: (env.VALHALLA_URL ?? "http://localhost:8002").replace(/\/+$/, ""),
    photonUrl: (env.PHOTON_URL ?? "http://localhost:2322").replace(/\/+$/, ""),
    mapDir: env.MAP_DIR ?? resolve(root, "server/data/map"),
    webDir: env.WEB_DIR ?? resolve(root, "web/dist"),
    closureRefreshSeconds: Number(env.CLOSURE_REFRESH_SECONDS ?? 120),
    ontario511Key: env.ONTARIO511_KEY ?? "",
  };
}

/** Rough bounds of Ontario and Quebec. */
export const REGION = { west: -95.2, south: 41.6, east: -57.0, north: 62.7 };

export function inRegion(lat: number, lon: number): boolean {
  return lat >= REGION.south && lat <= REGION.north && lon >= REGION.west && lon <= REGION.east;
}
