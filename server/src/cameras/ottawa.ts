import { fetchJson, records, text } from "../closures/fetch.ts";
import { type Camera, type CameraSource, makeCamera, notEmpty } from "./types.ts";

const URL = "https://traffic.ottawa.ca/map/service/red_light_camera";
const HEADINGS: Record<string, number> = { Northbound: 0, Eastbound: 90, Southbound: 180, Westbound: 270 };

export const ottawa: CameraSource = {
  id: "ottawa",
  name: "City of Ottawa",
  // The feed's page names no licence, so this gives credit without claiming one.
  attribution: "City of Ottawa, traffic.ottawa.ca",
  url: "https://traffic.ottawa.ca/en/opendata",
  enabled: true,
  load: async () => notEmpty(parseOttawa(await fetchJson(URL))),
};

export function parseOttawa(feed: unknown): Camera[] {
  return records((feed as { red_light_cameras?: unknown } | null)?.red_light_cameras).flatMap((r) => {
    const lon = Number(r.longitude);
    const lat = Number(r.latitude);
    if (!lon || !lat) return [];
    return [
      makeCamera([lon, lat], {
        id: `ottawa:${text(r.id)}`,
        source: "ottawa",
        kind: "red_light",
        name: text(r.location),
        heading: HEADINGS[text(r.direction)] ?? null,
        roads: readRoads(text(r.location)),
      }),
    ];
  });
}

/** From texts such as "Bank Street & Hunt Club Road" and "Heron Road 155m west of Bank Street". */
function readRoads(location: string): string[] {
  return location
    .replace(/\s\d+\s*m(?:etres)?\s+(?:north|south|east|west) of /gi, " & ")
    // The city misspells one of its main roads.
    .replace(/\bCarline\b/g, "Carling")
    .split(/\s*[&/]\s*|\s+(?:and|at)\s+/)
    .filter(Boolean);
}
