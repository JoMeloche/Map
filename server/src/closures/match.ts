import { angleBetween, LineIndex, type Position, sampleLine } from "../geo.ts";
import type { Closure, Direction } from "./types.ts";

const STEP = 25;
const TRIM = 15;
const RADIUS = 12;
const HEADING: Partial<Record<Direction, number>> = { N: 0, E: 90, S: 180, W: 270 };

/**
 * Finds where a route runs along a closed road, as points on the route. Empty when it doesn't.
 *
 * Being near a closure isn't enough: a route may cross a closed street, pass over it, or use the open
 * side of a divided highway. So the route has to run parallel to the closure for a stretch, and in the
 * closed direction when the feed gives one.
 */
export function closureOnRoute(closure: Closure, route: LineIndex, roads: Set<string>): Position[] {
  const { geometry, properties } = closure;
  const heading = HEADING[properties.direction];
  const open = (bearing: number) => heading !== undefined && angleBetween(heading, bearing) > 100;

  if (geometry.type === "Point") {
    // A lone point says nothing about which road it is on, so the names have to agree.
    if (!properties.road || !roadKeys(properties.road).some((k) => roads.has(k))) return [];
    const hit = route.near(geometry.coordinates, RADIUS).find((n) => !open(n.bearing));
    return hit ? [hit.at] : [];
  }

  const lines = geometry.type === "LineString" ? [geometry.coordinates] : geometry.coordinates;
  return lines.flatMap((line) => {
    const samples = sampleLine(line, STEP, TRIM);
    const hits = samples.map((sample) =>
      route.near(sample.at, RADIUS).find((n) => {
        if (open(n.bearing)) return false;
        if (sample.bearing === null) return true;
        const angle = angleBetween(sample.bearing, n.bearing);
        return Math.min(angle, 180 - angle) <= 30;
      }),
    );
    const needed = Math.min(2, samples.length);
    const points: Position[] = [];
    let run: Position[] = [];
    for (const hit of [...hits, undefined]) {
      if (hit) run.push(hit.at);
      else {
        if (run.length >= needed) points.push(...run);
        run = [];
      }
    }
    return thin(points, 12);
  });
}

function thin<T>(list: T[], most: number): T[] {
  if (list.length <= most) return list;
  return Array.from({ length: most }, (_, i) => list[Math.round((i * (list.length - 1)) / (most - 1))]!);
}

/**
 * Comparable forms of a road name. "Autoroute 40 Est", "A-40" and "HWY 40" all give "40"; "Rue
 * Sherbrooke Ouest" and "Sherbrooke St W" give "sherbrooke".
 */
export function roadKeys(name: string): string[] {
  const plain = name.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  const numbers = plain.match(/\b\d{1,3}\b/g) ?? [];
  const words = plain
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w && !GENERIC.has(w) && !/^\d+$/.test(w))
    .join(" ");
  return words ? [...numbers, words] : numbers;
}

const GENERIC = new Set(
  ("rue avenue av ave boulevard boul blvd chemin ch route rte autoroute aut a highway hwy street st " +
    "road rd drive dr crescent cres court lane parkway pkwy expressway expy regional county " +
    "nord sud est ouest north south east west n s e w northbound southbound eastbound westbound " +
    "de du des la le les l d the to on qc")
    .split(" "),
);
