import type { FeedSource } from "../closures/store.ts";
import type { Position } from "../geo.ts";

/** `mobile_speed` is a stretch of road where a movable speed camera is sometimes set up. */
export type CameraKind = "red_light" | "speed" | "speed_and_red_light" | "mobile_speed";

export interface Camera {
  type: "Feature";
  id: string;
  geometry: { type: "Point"; coordinates: Position };
  properties: {
    id: string;
    source: string;
    kind: CameraKind;
    /** Where it is, in the publisher's words. */
    name: string;
    /** Direction of the traffic it watches, in degrees from north, or null when not published. */
    heading: number | null;
    /** Names of the roads it can watch. Empty when not published. */
    roads: string[];
  };
}

export type CameraSource = FeedSource<Camera>;

export function makeCamera(at: Position, properties: Camera["properties"]): Camera {
  return { type: "Feature", id: properties.id, geometry: { type: "Point", coordinates: at }, properties };
}

/** An empty list means that a feed broke, not that every camera was taken down. */
export function notEmpty(cameras: Camera[]): Camera[] {
  if (cameras.length === 0) throw new Error("no cameras in the feed");
  return cameras;
}

/** The roads of an intersection, from texts such as "Main Street & First Avenue / Second Avenue". */
export function splitRoads(intersection: string): string[] {
  return intersection.split(/\s*[&/]\s*|\s+(?:and|at)\s+/).filter(Boolean);
}
