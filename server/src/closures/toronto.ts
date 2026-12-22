import type { Position } from "../geo.ts";
import { fetchJson, records, text } from "./fetch.ts";
import { epochToIso, localClock } from "./time.ts";
import { type Cause, type Closure, type ClosureSource, makeClosure, severityNow } from "./types.ts";

const URL = "https://secure.toronto.ca/opendata/cart/road_restrictions/v3?format=json";

export const toronto: ClosureSource = {
  id: "toronto",
  name: "City of Toronto",
  attribution: "Contains information licensed under the Open Government Licence – Toronto",
  url: "https://open.toronto.ca/dataset/road-restrictions/",
  enabled: true,
  load: async (now) => parseToronto(await fetchJson(URL), now),
};

export function parseToronto(feed: unknown, now: Date): Closure[] {
  const closures: Closure[] = [];
  for (const r of records((feed as { Closure?: unknown } | null)?.Closure)) {
    if (Number(r.expired) === 1) continue;
    const line = parseLine(text(r.geoPolyline));
    const point: Position = [Number(r.longitude), Number(r.latitude)];
    if (line.length < 2 && !(point[0] && point[1])) continue;

    const startsAt = epochToIso(r.startTime);
    const closed = text(r.type) === "ROAD_CLOSED" || saysClosed(r);
    const severity = !closed ? "partial" : inSchedule(r, now) ? "closed" : "info";
    const id = `toronto:${text(r.id)}`;
    closures.push(
      makeClosure(
        line.length >= 2
          ? { type: "LineString", coordinates: line }
          : { type: "Point", coordinates: point },
        {
          id,
          source: "toronto",
          severity: severityNow(severity, startsAt, now),
          cause: cause(r),
          road: text(r.road) || null,
          direction: text(r.directionsAffected) === "BOTH_DIRECTIONS" ? "both" : "unknown",
          title: text(r.name) || text(r.road) || "Road restriction",
          description: text(r.description),
          starts_at: startsAt,
          ends_at: epochToIso(r.endTime),
          updated_at: epochToIso(r.lastUpdated),
        },
      ),
    );
  }
  return closures;
}

/**
 * Some full closures are filed as plain construction and only the note says so. Only a note that
 * opens with it counts, on work that never stops: others mention closing a lane, a sidewalk, one
 * block at a time, or the road at night.
 */
function saysClosed(r: Record<string, unknown>): boolean {
  return (
    text(r.workPeriod) === "Continuous" &&
    /^(?:Toronto-TMC:\s*)?(?:road closed (?:for|due)\b|full (?:road )?closure (?:to vehicles\b|of (?!.{0,40}\b(?:lanes?|sidewalks?|ramps?)\b)))/i.test(
      text(r.description),
    )
  );
}

function parseLine(value: string): Position[] {
  const line: Position[] = [];
  for (const m of value.matchAll(/\[\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\]/g)) {
    line.push([Number(m[1]), Number(m[2])]);
  }
  return line;
}

function cause(r: Record<string, unknown>): Cause {
  if (text(r.specialEvent) === "Yes") return "event";
  if (text(r.type) === "HAZARD") return "incident";
  if (Number(r.planned) === 1 || /CONSTRUCTION/.test(`${text(r.type)} ${text(r.subType)}`)) {
    return "construction";
  }
  return "other";
}

/** Many closures apply only during working hours, which the feed gives per weekday. */
export function inSchedule(r: Record<string, unknown>, now: Date): boolean {
  const days = ["Everyday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  if (!days.some((day) => text(r[`schedule${day}`]))) return true;
  const { weekday, minutes } = localClock(now);
  const yesterday = localClock(new Date(now.getTime() - 24 * 3600_000)).weekday;
  const covers = (value: string, minute: number) =>
    [...value.matchAll(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/g)].some((m) => {
      const from = +m[1]! * 60 + +m[2]!;
      const until = +m[3]! * 60 + +m[4]!;
      // "22:00-05:00" runs into the next day.
      return minute >= from && minute <= (until <= from ? until + 1440 : until);
    });
  const hours = (day: string) => text(r[`schedule${day}`]) || text(r.scheduleEveryday);
  return covers(hours(weekday), minutes) || covers(hours(yesterday), minutes + 1440);
}
