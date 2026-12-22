import { roadKeys } from "../closures/match.ts";
import { angleBetween, bearing, decodePolyline, distance, LineIndex, type Position } from "../geo.ts";
import type { Camera, CameraKind } from "./types.ts";

/** Published points sit in the middle of an intersection or beside the road. */
const RADIUS = 60;
/** Published directions are the road's name for it: "north" in Montréal is nearly north-west. */
const MOST_TURN = 80;
/** Hits closer together than this are one drive past the camera. */
const SAME_PASS = 200;

export interface CameraOnRoute {
  id: string;
  kind: CameraKind;
  name: string;
  /** Metres from the start of the route. */
  distance: number;
  /** The point on the route. */
  location: Position;
}

interface Step {
  line: Position[];
  start: number;
  roads: Set<string>;
}

/** Adds to each route the cameras it drives past, in order. */
export function addCameras(routes: any[], cameras: Camera[]): void {
  for (const route of routes) route.cameras = camerasOnRoute(route, cameras);
}

export function camerasOnRoute(route: any, cameras: Camera[]): CameraOnRoute[] {
  if (cameras.length === 0) return [];
  const index = new LineIndex(decodePolyline(route.geometry, 6));
  const close = cameras.filter((c) => index.near(c.geometry.coordinates, RADIUS).length > 0);
  if (close.length === 0) return [];
  const steps = readSteps(route);
  return close.flatMap((c) => passes(c, steps)).sort((a, b) => a.distance - b.distance);
}

function readSteps(route: any): Step[] {
  let start = 0;
  return (route.legs ?? []).flatMap((leg: any) =>
    (leg.steps ?? []).map((step: any) => {
      const names = `${step.name ?? ""};${step.ref ?? ""}`.split(";");
      const read = { line: decodePolyline(step.geometry, 6), start, roads: new Set(names.flatMap(roadKeys)) };
      start += step.distance;
      return read;
    }),
  );
}

/**
 * Being near isn't enough: the route may cross on a bridge, or drive the other way. So it has to be on
 * a road the camera can watch, in the direction it watches, as far as the publisher says.
 */
function passes(camera: Camera, steps: Step[]): CameraOnRoute[] {
  const { id, kind, name, heading, roads } = camera.properties;
  const keys = roads.flatMap(roadKeys);
  const found: (CameraOnRoute & { away: number })[] = [];
  for (const step of steps) {
    if (keys.length > 0 && !keys.some((k) => step.roads.has(k))) continue;
    let walked = step.start;
    for (let i = 1; i < step.line.length; i++) {
      const a = step.line[i - 1]!;
      const b = step.line[i]!;
      const length = distance(a, b);
      const hit = length > 0 ? nearest(camera.geometry.coordinates, a, b) : null;
      if (hit && hit.away <= RADIUS && (heading === null || angleBetween(heading, bearing(a, b)) <= MOST_TURN)) {
        const at = walked + hit.share * length;
        const last = found.at(-1);
        const next = { id, kind, name, distance: Math.round(at), location: hit.at, away: hit.away };
        if (!last || at - last.distance > SAME_PASS) found.push(next);
        else if (hit.away < last.away) found[found.length - 1] = next;
      }
      walked += length;
    }
  }
  return found.map(({ away: _, ...pass }) => pass);
}

function nearest(point: Position, a: Position, b: Position): { at: Position; share: number; away: number } {
  const scale = Math.cos((point[1] * Math.PI) / 180);
  const dx = (b[0] - a[0]) * scale;
  const dy = b[1] - a[1];
  const along = ((point[0] - a[0]) * scale * dx + (point[1] - a[1]) * dy) / (dx * dx + dy * dy);
  const share = Math.max(0, Math.min(1, along));
  const at: Position = [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share];
  return { at, share, away: distance(point, at) };
}
