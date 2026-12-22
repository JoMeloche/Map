import { fetchJson, records, text } from "../closures/fetch.ts";
import type { Position } from "../geo.ts";
import { type Camera, type CameraSource, makeCamera, notEmpty } from "./types.ts";

const URL =
  "https://services6.arcgis.com/ONZht79c8QWuX759/arcgis/rest/services/Red_Light_Cameras/FeatureServer/0" +
  "/query?where=1%3D1&outFields=*&outSR=4326&f=geojson";

/** Regional roads in Brampton, Caledon and Mississauga. */
export const peel: CameraSource = {
  id: "peel",
  name: "Region of Peel",
  attribution: "Region of Peel, Open Data Licence for The Regional Municipality of Peel (Version 1.0)",
  url: "https://data.peelregion.ca",
  enabled: true,
  load: async () => notEmpty(parsePeel(await fetchJson(URL))),
};

export function parsePeel(feed: unknown): Camera[] {
  return records((feed as { features?: unknown } | null)?.features).flatMap((f) => {
    const p = (f.properties ?? {}) as Record<string, unknown>;
    const at = (f.geometry as { coordinates?: Position } | null)?.coordinates;
    if (!at) return [];
    return [
      makeCamera([at[0], at[1]], {
        id: `peel:${text(p.CAMERA_NUM)}`,
        source: "peel",
        kind: "red_light",
        name: text(p.NAME),
        heading: null,
        roads: [p.Street, p.StrInt1, p.StrInt2].map(text).filter(Boolean),
      }),
    ];
  });
}
