import { fetchJson, records, text } from "../closures/fetch.ts";
import type { Position } from "../geo.ts";
import { type Camera, type CameraSource, makeCamera, notEmpty } from "./types.ts";

const URL =
  "https://ckan0.cf.opendata.inter.prod-toronto.ca/dataset/9fcff3e1-3737-43cf-b410-05acd615e27b" +
  "/resource/7e4ac806-4e7a-49d3-81e1-7a14375c9025/download/red-light-cameras-data-4326.geojson";

export const toronto: CameraSource = {
  id: "toronto",
  name: "City of Toronto",
  attribution: "Contains information licensed under the Open Government Licence – Toronto",
  url: "https://open.toronto.ca/dataset/red-light-cameras/",
  enabled: true,
  load: async () => notEmpty(parseToronto(await fetchJson(URL))),
};

/** The city doesn't say which approach a camera watches, so either road can be the one. */
export function parseToronto(feed: unknown): Camera[] {
  return records((feed as { features?: unknown } | null)?.features).flatMap((f) => {
    const p = (f.properties ?? {}) as Record<string, unknown>;
    const at = (f.geometry as { coordinates?: Position[] } | null)?.coordinates?.[0];
    if (!at) return [];
    return [
      makeCamera([at[0], at[1]], {
        id: `toronto:${text(p.RLC)}`,
        source: "toronto",
        kind: "red_light",
        name: text(p.NAME),
        heading: null,
        // The file writes a missing value as "None".
        roads: [p.LINEAR_NAME_FULL_1, p.LINEAR_NAME_FULL_2, p.MAIN, p.SIDE1, p.SIDE2]
          .map(text)
          .filter((road) => road && road !== "None"),
      }),
    ];
  });
}
