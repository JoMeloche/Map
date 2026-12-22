// The feeds publish local times. Ontario and Quebec's populated areas share this zone.
const ZONE = "America/Toronto";

const parts = new Intl.DateTimeFormat("en-CA", {
  timeZone: ZONE,
  hourCycle: "h23",
  weekday: "long",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

function localParts(date: Date): Record<string, string> {
  return Object.fromEntries(parts.formatToParts(date).map((p) => [p.type, p.value]));
}

/** Local weekday ("Monday") and minutes since midnight. */
export function localClock(date: Date): { weekday: string; minutes: number } {
  const p = localParts(date);
  return { weekday: p.weekday!, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

function offset(at: number): number {
  const p = localParts(new Date(at));
  const wall = Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour!, +p.minute!, +p.second!);
  return wall - Math.floor(at / 1000) * 1000;
}

/** Turns "2026/12/14 05:00:00" or "2026-12-14T05:00" in local time into ISO 8601 in UTC. */
export function localToIso(text: unknown): string | null {
  if (typeof text !== "string") return null;
  const m = /^(\d{4})[-/](\d{2})[-/](\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(text.trim());
  if (!m) return null;
  if (/(?:Z|[+-]\d{2}:?\d{2})$/.test(text.trim())) return epochToIso(Date.parse(text));
  const wall = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0));
  // Correct once more, because the first guess can sit on the other side of a clock change.
  const first = wall - offset(wall);
  return epochToIso(wall - offset(first));
}

export function epochToIso(value: unknown, unit: "ms" | "s" = "ms"): string | null {
  if (value === null || value === undefined || value === "") return null;
  const ms = Number(value) * (unit === "s" ? 1000 : 1);
  if (!Number.isFinite(ms) || ms <= 0 || ms > 8.64e15) return null;
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
}
