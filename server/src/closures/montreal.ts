import type { Position } from "../geo.ts";
import { findBlock, streetsNear } from "./block.ts";
import { fetchJson, records, text } from "./fetch.ts";
import { localToIso } from "./time.ts";
import { inSchedule } from "./toronto.ts";
import { type Cause, type Closure, type ClosureSource, makeClosure, severityNow } from "./types.ts";

// The city's list of street work permits, updated once a day. Its live feed, export-cifs on
// api.montreal.ca, stopped answering in December 2026.
const TABLE = "https://donnees.montreal.ca/api/3/action/datastore_search?limit=32000&resource_id=";
const PERMITS = `${TABLE}cc41b532-f12d-40fb-9f55-eb58c9a2b12b`;
const IMPACTS = `${TABLE}a2bc8014-488c-495d-941b-e7ae1999d1bd`;

// The list changes once a day, so it isn't downloaded again on every refresh. Working hours are
// still checked each time.
const KEEP_MS = 3600_000;

/** Reads the list, and places each closed street on the routing engine's map. */
export function montreal(valhallaUrl: string): ClosureSource {
  let kept: { at: number; tables: [unknown, unknown]; blocks: Blocks } | undefined;
  return {
    id: "montreal",
    name: "Ville de Montréal",
    attribution: "Ville de Montréal, CC-BY 4.0",
    url: "https://donnees.montreal.ca/dataset/info-travaux",
    enabled: true,
    load: async (now) => {
      if (!kept || now.getTime() - kept.at >= KEEP_MS) {
        const tables: [unknown, unknown] = await Promise.all([fetchJson(PERMITS), fetchJson(IMPACTS)]);
        kept = { at: now.getTime(), tables, blocks: new Map() };
      }
      await findBlocks(kept.tables, kept.blocks, valhallaUrl);
      return parseMontreal(...kept.tables, now, kept.blocks);
    },
  };
}

/** The lines of each closed block, or null when the map doesn't show one that fits. */
type Blocks = Map<string, Position[][] | null>;

interface Work {
  permit: Record<string, unknown>;
  impact: string;
  closed: boolean;
  point: Position;
  street: string;
  from: string;
  to: string;
  /** The same for every permit on the same block. */
  block: string;
}

/** A permit says where and when; its impacts say what happens to each street. */
function readWork(permits: unknown, impacts: unknown): Work[] {
  const byId = new Map(rows(permits).map((p) => [text(p.id), p]));
  return rows(impacts).flatMap((r) => {
    const permit = byId.get(text(r.id_request));
    const impact = text(r.streetimpacttype);
    const closed = impact === "Rue barrée";
    // The rest only takes parking or a sidewalk.
    if (!permit || !(closed || /voie de circulation/i.test(impact))) return [];
    const point: Position = [Number(permit.longitude), Number(permit.latitude)];
    if (!point[0] || !point[1]) return [];
    const [street, from, to] = [streetName(r.name), streetName(r.fromname), streetName(r.toname)];
    return [{ permit, impact, closed, point, street, from, to, block: [point, street, from, to].join("|") }];
  });
}

/**
 * The city's point is often off the closed street, so the block is found by its three street names.
 * If the routing engine isn't answering, the points stay and the next refresh tries again.
 */
async function findBlocks(tables: [unknown, unknown], blocks: Blocks, valhallaUrl: string): Promise<void> {
  try {
    for (const { closed, point, street, from, to, block } of readWork(...tables)) {
      if (!closed || !street || !from || !to || blocks.has(block)) continue;
      blocks.set(block, findBlock(await streetsNear(valhallaUrl, point, street), point, street, from, to));
    }
  } catch {
    // Handled by the next refresh.
  }
}

export function parseMontreal(
  permits: unknown,
  impacts: unknown,
  now: Date,
  blocks: Blocks = new Map(),
): Closure[] {
  return readWork(permits, impacts).map(({ permit, impact, closed, point, street, from, to, block }) => {
    const lines = closed ? blocks.get(block) : null;
    const startsAt = permitTime(permit.duration_start_date);
    const severity = !closed ? "partial" : inSchedule(week(permit), now) ? "closed" : "info";
    const reason = text(permit.reason_category);
    return makeClosure(
      lines ? { type: "MultiLineString", coordinates: lines } : { type: "Point", coordinates: point },
      {
        id: `montreal:${text(permit.permit_permit_id) || text(permit.id)}`,
        source: "montreal",
        severity: severityNow(severity, startsAt, now),
        cause: cause(reason),
        road: street || null,
        direction: "unknown",
        title: street && from && to
          ? `${street}, entre ${from} et ${to}`
          : street || text(permit.occupancy_name) || "Entrave",
        description: [impact, reason === "Autre" ? "" : reason].filter(Boolean).join(". "),
        starts_at: startsAt,
        ends_at: permitTime(permit.duration_end_date),
        updated_at: localToIso(permit.load_date),
      },
    );
  });
}

function rows(answer: unknown): Record<string, unknown>[] {
  return records((answer as { result?: { records?: unknown } } | null)?.result?.records);
}

/** Drops the borough some names end with, as in "rue Victoria  (P.-A.-T.)". */
function streetName(value: unknown): string {
  const name = text(value).replace(/\s*\([^)]*\)$/, "");
  return /non-nomm[ée]e/i.test(name) ? "" : name;
}

/**
 * Permits run from midnight to 23:59:59, but the city converts those local times to UTC the wrong way:
 * the end of December 31 is published as "2026-12-31T18:59:59Z", which is 5 hours early instead of 5
 * hours late. Times outside that pattern are read as written, in case the city corrects this.
 */
export function permitTime(value: unknown): string | null {
  const published = /^(\d{4}-\d\d-\d\dT(?:18:59:59|19:59:59|19:00:00|20:00:00))Z$/.exec(text(value));
  if (!published) return localToIso(value);
  const midnight = localToIso(published[1]);
  return localToIso(midnight?.slice(0, -1));
}

const DAYS = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };

/** The permit's working hours, in the form that Toronto's feed uses. */
function week(permit: Record<string, unknown>): Record<string, string> {
  const schedule: Record<string, string> = {};
  for (const [short, day] of Object.entries(DAYS)) {
    const field = (name: string) => text(permit[`duration_days_${short}_${name}`]);
    if (field("active") !== "t") continue;
    const from = field("start_time");
    const to = field("end_time");
    schedule[`schedule${day}`] = field("all_day_round") === "t" || !from || !to ? "00:00-24:00" : `${from}-${to}`;
  }
  return schedule;
}

function cause(reason: string): Cause {
  if (/événement|tournage/i.test(reason)) return "event";
  return "construction";
}
