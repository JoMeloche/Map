import type { Position } from "../geo.ts";
import { fetchJson, records, text } from "./fetch.ts";
import { localToIso } from "./time.ts";
import { type Cause, type Closure, type ClosureSource, makeClosure, severityNow } from "./types.ts";

const URL =
  "https://api.montreal.ca/api/transportation/traffic-events-api/v1/export-cifs?type=json";

export const montreal: ClosureSource = {
  id: "montreal",
  name: "Ville de Montréal",
  attribution: "Ville de Montréal, CC-BY 4.0",
  url: "https://donnees.montreal.ca/dataset/entraves-circulation",
  enabled: true,
  load: async (now) => parseMontreal(await fetchJson(URL), now),
};

/** The city publishes the CIFS format: https://developers.google.com/waze/data-feed/cifs-specification */
export function parseMontreal(feed: unknown, now: Date): Closure[] {
  const list = Array.isArray(feed) ? feed : (feed as { incidents?: unknown } | null)?.incidents;
  return records(list).flatMap((r) => {
    const location = (r.location ?? {}) as Record<string, unknown>;
    const line = parseLine(text(r.polyline) || text(location.polyline));
    if (line.length === 0) return [];
    const road = text(r.street) || text(location.street);
    const startsAt = localToIso(r.starttime);
    const type = text(r.type);
    return [
      makeClosure(
        line.length > 1
          ? { type: "LineString", coordinates: line }
          : { type: "Point", coordinates: line[0]! },
        {
          id: `montreal:${text(r.id) || text(r["@id"]) || String(r.id)}`,
          source: "montreal",
          severity: severityNow(type === "ROAD_CLOSED" ? "closed" : "partial", startsAt, now),
          cause: cause(type, text(r.subtype)),
          road: road || null,
          // CIFS lines run in the direction of travel, but only the two-way case is certain.
          direction: /BOTH/.test(text(r.direction) || text(location.direction)) ? "both" : "unknown",
          title: road || "Entrave",
          description: text(r.description),
          starts_at: startsAt,
          ends_at: localToIso(r.endtime),
          updated_at: localToIso(r.updatetime) ?? localToIso(r.creationtime),
        },
      ),
    ];
  });
}

/** CIFS writes a line as "lat lon lat lon". */
function parseLine(value: string): Position[] {
  const n = value.split(/[\s,]+/).filter(Boolean).map(Number);
  const line: Position[] = [];
  for (let i = 0; i + 1 < n.length; i += 2) {
    if (Number.isFinite(n[i]) && Number.isFinite(n[i + 1])) line.push([n[i + 1]!, n[i]!]);
  }
  return line;
}

function cause(type: string, subtype: string): Cause {
  if (/EVENT/.test(subtype)) return "event";
  if (/CONSTRUCTION/.test(`${type} ${subtype}`)) return "construction";
  if (/WEATHER|FLOOD|ICE|SNOW/.test(subtype)) return "weather";
  if (/ACCIDENT|HAZARD/.test(type)) return "incident";
  return "other";
}
