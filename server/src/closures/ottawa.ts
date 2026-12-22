import type { Position } from "../geo.ts";
import { fetchJson, records, text } from "./fetch.ts";
import { localClock, localToIso } from "./time.ts";
import {
  type Cause,
  type Closure,
  type ClosureGeometry,
  type ClosureSource,
  type Direction,
  makeClosure,
  severityNow,
} from "./types.ts";

// https://traffic.ottawa.ca/en/opendata
const URL = "https://traffic.ottawa.ca/map/service/events?accept-language=en&version=v2&format=geojson";

export const ottawa: ClosureSource = {
  id: "ottawa",
  name: "City of Ottawa",
  // The feed's page names no licence, so this gives credit without claiming one.
  attribution: "City of Ottawa, traffic.ottawa.ca",
  url: "https://traffic.ottawa.ca/en/opendata",
  enabled: true,
  load: async (now) => parseOttawa(await fetchJson(URL), now),
};

export function parseOttawa(feed: unknown, now: Date): Closure[] {
  return records((feed as { features?: unknown } | null)?.features).flatMap((feature) => {
    const r = (feature.properties ?? {}) as Record<string, unknown>;
    const geometry = readGeometry(feature.geometry);
    if (!geometry || text(r.status) === "ARCHIVED") return [];

    const hours = hoursIn(text(r.message));
    const periods = (Array.isArray(r.schedule) ? records(r.schedule) : []).map((p) => ({ hours, ...p }));
    const starts = times(periods, "startDateTime");
    const ends = times(periods, "endDateTime");
    const startsAt = starts[0] ?? null;
    const road = text(r.mainStreet);
    const title = text(r.headline) || road || "Traffic event";
    // A closed ramp leaves the road itself open, and its point can sit on the road.
    const closed = text(r.closureType) === "ROAD_CLOSED" && !/\bramps?\b/i.test(`${title} ${road}`);
    const severity = !closed ? "partial" : inPeriods(periods, now) ? "closed" : "info";
    return [
      makeClosure(geometry, {
        id: `ottawa:${text(r.id)}`,
        source: "ottawa",
        severity: severityNow(severity, startsAt, now),
        cause: cause(text(r.eventType)),
        road: road || null,
        direction: direction(text(r.direction), title),
        title,
        description: text(r.message),
        starts_at: startsAt,
        ends_at: ends.length === periods.length ? (ends.at(-1) ?? null) : null,
        updated_at: localToIso(r.updated) ?? localToIso(r.created),
      }),
    ];
  });
}

function times(periods: Record<string, unknown>[], key: string): string[] {
  return periods.map((p) => localToIso(p[key])).filter((t) => t !== null).sort();
}

/** Daily hours are often only in the message: "between 9:00am and 3:00pm" becomes "09001500". */
function hoursIn(message: string): string | undefined {
  const m = /\bbetween (\d{1,2}):(\d{2}) ?([ap])m and (\d{1,2}):(\d{2}) ?([ap])m\b/i.exec(message);
  if (!m) return undefined;
  const clock = (hour: string, minute: string, half: string) =>
    String((Number(hour) % 12) + (half.toLowerCase() === "p" ? 12 : 0)).padStart(2, "0") + minute;
  return clock(m[1]!, m[2]!, m[3]!) + clock(m[4]!, m[5]!, m[6]!);
}

/**
 * Whether one of an event's periods covers this moment. A period can repeat on some days (1 is Monday)
 * and hours ("20000500" is 8 pm to 5 am the next morning).
 */
export function inPeriods(periods: Record<string, unknown>[], now: Date): boolean {
  if (periods.length === 0) return true;
  return periods.some((p) => {
    const start = localToIso(p.startDateTime);
    const end = localToIso(p.endDateTime);
    if (start && Date.parse(start) > now.getTime()) return false;
    if (end && Date.parse(end) <= now.getTime()) return false;

    const days = (Array.isArray(p.days) ? p.days.map(String).join() : text(p.days)).match(/[1-7]/g);
    const on = (date: Date) => !days || days.includes(String(DAYS.indexOf(localClock(date).weekday) + 1));
    const hours = /^(\d{2}):?(\d{2})\D*(\d{2}):?(\d{2})$/.exec(text(p.hours));
    if (!hours) return on(now);
    const from = +hours[1]! * 60 + +hours[2]!;
    const until = +hours[3]! * 60 + +hours[4]!;
    const { minutes } = localClock(now);
    if (until > from) return on(now) && minutes >= from && minutes < until;
    const yesterday = new Date(now.getTime() - 24 * 3600_000);
    return (on(now) && minutes >= from) || (on(yesterday) && minutes < until);
  });
}

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function readGeometry(value: unknown): ClosureGeometry | null {
  const g = value as { type?: unknown; coordinates?: unknown } | null;
  if (!g || !Array.isArray(g.coordinates) || g.coordinates.length === 0) return null;
  if (g.type === "Point") return { type: "Point", coordinates: g.coordinates as Position };
  if (g.type === "LineString") return { type: "LineString", coordinates: g.coordinates as Position[] };
  if (g.type === "MultiLineString") return { type: "MultiLineString", coordinates: g.coordinates as Position[][] };
  return null;
}

function cause(type: string): Cause {
  if (type === "CONSTRUCTION") return "construction";
  if (type === "INCIDENT") return "incident";
  if (type === "SPECIAL_EVENT") return "event";
  return "other";
}

/** City events give the direction only in the headline: "Byron W/B between Compton and Richardson". */
function direction(value: string, title: string): Direction {
  if (/both/i.test(value)) return "both";
  // After "between" or "at", the letters belong to a cross street.
  const own = title.split(/\b(?:between|at|from)\b/i)[0]!;
  const short = /\b([NSEW])\/B\b/.exec(own);
  if (!value && short) return short[1] as Direction;
  const m = /^(north|south|east|west)/i.exec(value);
  return m ? (m[1]![0]!.toUpperCase() as Direction) : "unknown";
}
