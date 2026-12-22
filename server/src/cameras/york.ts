import { fetchJson, records, text } from "../closures/fetch.ts";
import type { Position } from "../geo.ts";
import { type Camera, type CameraSource, makeCamera, notEmpty, splitRoads } from "./types.ts";

const URL =
  "https://ww8.yorkmaps.ca/arcgis/rest/services/OpenData/Traffic/MapServer/1" +
  "/query?where=1%3D1&outFields=*&outSR=4326&f=geojson";

/** Regional roads from Vaughan and Markham north to Georgina. */
export const york: CameraSource = {
  id: "york",
  name: "York Region",
  attribution:
    "Contains public sector information made available under The Regional Municipality of York's Open Data Licence",
  url: "https://insights-york.opendata.arcgis.com/datasets/red-light-camera",
  enabled: true,
  load: async () => notEmpty(parseYork(await fetchJson(URL))),
};

export function parseYork(feed: unknown): Camera[] {
  return records((feed as { features?: unknown } | null)?.features).flatMap((f) => {
    const p = (f.properties ?? {}) as Record<string, unknown>;
    const at = (f.geometry as { coordinates?: Position } | null)?.coordinates;
    if (!at || text(p.LIFECYCLESTATUS) !== "Active") return [];
    const name = text(p.LOCATIONDESC);
    return [
      makeCamera([at[0], at[1]], {
        id: `york:${text(p.AssetID)}`,
        source: "york",
        kind: "red_light",
        name,
        heading: null,
        roads: splitRoads(name),
      }),
    ];
  });
}
