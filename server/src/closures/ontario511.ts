import { decodePolyline, type Position } from "../geo.ts";
import { fetchJson, records, text } from "./fetch.ts";
import { epochToIso } from "./time.ts";
import {
  type Cause,
  type Closure,
  type ClosureGeometry,
  type ClosureSource,
  type Direction,
  makeClosure,
  severityNow,
} from "./types.ts";

export function ontario511(key: string): ClosureSource {
  return {
    id: "ontario511",
    name: "Ontario 511",
    attribution: "Contains information licensed under the Open Government Licence – Ontario",
    url: "https://511on.ca",
    enabled: key !== "",
    load: async (now) =>
      parseOntario(
        await fetchJson(`https://511on.ca/api/v2/get/event?format=json&key=${encodeURIComponent(key)}`),
        now,
      ),
  };
}

export function parseOntario(feed: unknown, now: Date): Closure[] {
  return records(feed).flatMap((r) => {
    const geometry = readGeometry(r);
    if (!geometry) return [];
    const startsAt = epochToIso(r.StartDate, "s");
    // The feed describes repeating hours in words, so a repeating closure may be open right now.
    const repeats = text(r.Recurrence) !== "";
    const severity = r.IsFullClosure === true && !repeats ? "closed" : "partial";
    return [
      makeClosure(geometry, {
        id: `ontario511:${String(r.ID)}`,
        source: "ontario511",
        severity: severityNow(severity, startsAt, now),
        cause: cause(text(r.EventType)),
        road: text(r.RoadwayName) || null,
        direction: direction(text(r.DirectionOfTravel)),
        title: text(r.RoadwayName) || "Highway event",
        description: [text(r.Description), text(r.LanesAffected), text(r.Recurrence)]
          .filter(Boolean)
          .join(". "),
        starts_at: startsAt,
        ends_at: epochToIso(r.PlannedEndDate, "s"),
        updated_at: epochToIso(r.LastUpdated, "s"),
      }),
    ];
  });
}

function readGeometry(r: Record<string, unknown>): ClosureGeometry | null {
  const encoded = typeof r.EncodedPolyline === "string" ? r.EncodedPolyline : "";
  if (encoded) {
    try {
      const line = decodePolyline(encoded, 5);
      if (line.length > 1) return { type: "LineString", coordinates: line };
    } catch {
      // Fall back to the point.
    }
  }
  const point: Position = [Number(r.Longitude), Number(r.Latitude)];
  return point[0] && point[1] ? { type: "Point", coordinates: point } : null;
}

function cause(type: string): Cause {
  if (/roadwork|construction/i.test(type)) return "construction";
  if (/accident|incident/i.test(type)) return "incident";
  if (/event/i.test(type)) return "event";
  if (/weather|winter/i.test(type)) return "weather";
  return "other";
}

function direction(value: string): Direction {
  if (/both|all/i.test(value)) return "both";
  const m = /^(north|south|east|west)/i.exec(value);
  return m ? (m[1]![0]!.toUpperCase() as Direction) : "unknown";
}
