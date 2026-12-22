import type { Position } from "../geo.ts";

export type Severity = "closed" | "partial" | "info";
export type Cause = "construction" | "incident" | "event" | "weather" | "other";
export type Direction = "N" | "S" | "E" | "W" | "both" | "unknown";

export type ClosureGeometry =
  | { type: "Point"; coordinates: Position }
  | { type: "LineString"; coordinates: Position[] }
  | { type: "MultiLineString"; coordinates: Position[][] };

export interface ClosureProperties {
  id: string;
  source: string;
  severity: Severity;
  cause: Cause;
  road: string | null;
  direction: Direction;
  title: string;
  description: string;
  starts_at: string | null;
  ends_at: string | null;
  updated_at: string | null;
}

export interface Closure {
  type: "Feature";
  id: string;
  geometry: ClosureGeometry;
  properties: ClosureProperties;
}

export interface ClosureSource {
  id: string;
  name: string;
  attribution: string;
  url: string;
  /** False when the source can't run, for example without its API key. */
  enabled: boolean;
  load(now: Date): Promise<Closure[]>;
}

export function makeClosure(geometry: ClosureGeometry, properties: ClosureProperties): Closure {
  return { type: "Feature", id: properties.id, geometry, properties };
}

/** Drops a closure that is over, or that starts more than a day from now. */
export function isCurrent(closure: Closure, now: Date): boolean {
  const { starts_at, ends_at } = closure.properties;
  if (ends_at && Date.parse(ends_at) <= now.getTime()) return false;
  if (starts_at && Date.parse(starts_at) > now.getTime() + 24 * 3600_000) return false;
  return true;
}

/** A closure that hasn't started must not send anyone on a detour yet. */
export function severityNow(severity: Severity, startsAt: string | null, now: Date): Severity {
  return severity === "closed" && startsAt && Date.parse(startsAt) > now.getTime()
    ? "info"
    : severity;
}
