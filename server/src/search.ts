import { REGION } from "./config.ts";
import { ApiError } from "./errors.ts";
import { distance, type Position } from "./geo.ts";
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
  const features = await ask(`${photonUrl}/api?${params}`);
  return collection(/^\d/.test(q) ? bestAtAddress(features) : features);
}

export async function reverse(photonUrl: string, input: unknown): Promise<unknown> {
  const body = (input ?? {}) as Record<string, unknown>;
  const lat = coordinate(body.lat, 90);
  const lon = coordinate(body.lon, 180);
  if (lat === undefined || lon === undefined) throw new ApiError("bad_request", "Send lat and lon");
  const lang = body.lang === "fr" ? "fr" : "en";
  const features = await ask(
    `${photonUrl}/reverse?${new URLSearchParams({ lat: `${lat}`, lon: `${lon}`, lang, limit: "15" })}`,
  );
  const best = bestNearby(features, [lon, lat]);
  return collection(best ? [best] : []);
}

/** The nearest place or address, else the road. The very nearest entry is often a footway or a bare postcode. */
export function bestNearby(features: any[], at: Position): any {
  const useful = features.filter((f) => !isMinor(f) && f.properties?.osm_value !== "postcode");
  return (
    useful.find((f) => f.properties?.type === "house" && distance(at, f.geometry.coordinates) <= NEARBY_M) ??
    useful.find((f) => f.properties?.osm_key !== "highway" || !FOOTWAYS.has(f.properties.osm_value)) ??
    features[0]
  );
}

/**
 * Puts the building or main place first among the results that share the top result's address, so a
 * bicycle stand doesn't hide the city hall. Other addresses keep their order: the same number and
 * street in another town must not move up.
 */
export function bestAtAddress(features: any[]): any[] {
  const top = addressKey(features[0]);
  if (!top) return features;
  const same = features.filter((f) => addressKey(f) === top).sort((a, b) => rank(a) - rank(b));
  return features.map((f) => (addressKey(f) === top ? same.shift() : f));
}

const NEARBY_M = 50;
const FOOTWAYS = new Set(["footway", "path", "steps", "pedestrian", "corridor", "cycleway"]);
const MINOR = new Set([
  "atm", "bench", "bicycle_parking", "bicycle_rental", "charging_station", "drinking_water", "parking",
  "parking_entrance", "parking_space", "post_box", "recycling", "telephone", "toilets", "vending_machine",
  "waste_basket",
]);

const isMinor = (f: any) => f.properties?.osm_key === "amenity" && MINOR.has(f.properties.osm_value);
const rank = (f: any) => (isMinor(f) ? 2 : ["place", "building"].includes(f.properties?.osm_key) ? 0 : 1);

const SHORT: Record<string, string> = {
  street: "st", avenue: "ave", road: "rd", boulevard: "blvd", drive: "dr",
  west: "w", east: "e", north: "n", south: "s", ouest: "o", est: "e", nord: "n", sud: "s",
};

function addressKey(f: any): string {
  const p = f?.properties ?? {};
  if (!p.housenumber || !p.street) return "";
  const street = `${p.street}`.toLowerCase().replace(/\./g, "").split(/\s+/).map((w) => SHORT[w] ?? w);
  return [p.housenumber, ...street, p.city].join(" ").toLowerCase();
}

async function ask(url: string): Promise<any[]> {
  const answer = await callUpstream("search", url);
  if (answer.status !== 200 || !Array.isArray(answer.body?.features)) {
    throw new ApiError("upstream_unavailable", "The search service is not available");
  }
  return answer.body.features;
}

function collection(found: any[]): unknown {
  // OpenStreetMap often holds one address twice, as a point and as a building.
  const seen = new Set<string>();
  const features = found.map(toPlace).filter((place: Place) => {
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
