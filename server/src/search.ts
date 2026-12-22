import { REGION } from "./config.ts";
import { ApiError } from "./errors.ts";
import { callUpstream } from "./upstream.ts";

const coordinate = (value: unknown, limit: number) =>
  typeof value === "number" && Math.abs(value) <= limit ? value : undefined;

export async function search(photonUrl: string, input: unknown): Promise<unknown> {
  const body = (input ?? {}) as Record<string, unknown>;
  const q = typeof body.q === "string" ? body.q.trim() : "";
  if (q.length < 2 || q.length > 200) {
    throw new ApiError("bad_request", "q must be 2 to 200 characters");
  }
  const params = new URLSearchParams({
    q,
    limit: String(Math.min(20, Math.max(1, Math.trunc(Number(body.limit)) || 8))),
    lang: body.lang === "fr" ? "fr" : "en",
    bbox: [REGION.west, REGION.south, REGION.east, REGION.north].join(","),
  });
  const lat = coordinate(body.lat, 90);
  const lon = coordinate(body.lon, 180);
  if (lat !== undefined && lon !== undefined) {
    params.set("lat", String(lat));
    params.set("lon", String(lon));
  }
  return ask(`${photonUrl}/api?${params}`);
}

export async function reverse(photonUrl: string, input: unknown): Promise<unknown> {
  const body = (input ?? {}) as Record<string, unknown>;
  const lat = coordinate(body.lat, 90);
  const lon = coordinate(body.lon, 180);
  if (lat === undefined || lon === undefined) throw new ApiError("bad_request", "Send lat and lon");
  const lang = body.lang === "fr" ? "fr" : "en";
  return ask(`${photonUrl}/reverse?${new URLSearchParams({ lat: `${lat}`, lon: `${lon}`, lang, limit: "1" })}`);
}

async function ask(url: string): Promise<unknown> {
  const answer = await callUpstream("search", url);
  if (answer.status !== 200 || !Array.isArray(answer.body?.features)) {
    throw new ApiError("upstream_unavailable", "The search service is not available");
  }
  // OpenStreetMap often holds one address twice, as a point and as a building.
  const seen = new Set<string>();
  const features = answer.body.features.map(toPlace).filter((place: Place) => {
    const key = `${place.properties.name}|${place.properties.label}`.toLowerCase();
    return !seen.has(key) && seen.add(key);
  });
  return { type: "FeatureCollection", features };
}

interface Place {
  type: "Feature";
  geometry: unknown;
  properties: { id: string; name: string; label: string; kind: string };
}

/** Gives every result a name and one line of address, whatever kind of place it is. */
export function toPlace(feature: any): Place {
  const p = feature.properties ?? {};
  const street = [p.housenumber, p.street].filter(Boolean).join(" ");
  const name = p.name || street || p.city || p.county || p.state || "";
  const label = [street, p.district, p.city, p.state, p.postcode]
    .filter((part, i, all) => part && part !== name && all.indexOf(part) === i)
    .join(", ");
  return {
    type: "Feature",
    geometry: feature.geometry,
    properties: {
      id: `${p.osm_type ?? ""}${p.osm_id ?? ""}`,
      name,
      label,
      kind: `${p.osm_key ?? "place"}:${p.osm_value ?? "unknown"}`,
    },
  };
}
