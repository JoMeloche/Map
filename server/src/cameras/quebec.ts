import { fetchJson, records, text } from "../closures/fetch.ts";
import { localToIso } from "../closures/time.ts";
import type { Position } from "../geo.ts";
import { type Camera, type CameraKind, type CameraSource, makeCamera, notEmpty } from "./types.ts";

const URL =
  "https://ws.mapserver.transports.gouv.qc.ca/swtq?service=wfs&version=2.0.0&request=getfeature" +
  "&typename=ms:radars_photos&srsname=EPSG:4326&outputformat=geojson";

export const quebec: CameraSource = {
  id: "quebec",
  name: "Gouvernement du Québec",
  attribution: "Ministère des Transports et de la Mobilité durable, CC-BY 4.0",
  url: "https://www.donneesquebec.ca/recherche/dataset/radar-photo",
  enabled: true,
  load: async (now) => notEmpty(parseQuebec(await fetchJson(URL), now)),
};

export function parseQuebec(feed: unknown, now: Date): Camera[] {
  return records((feed as { features?: unknown } | null)?.features).flatMap((f) => {
    const p = (f.properties ?? {}) as Record<string, unknown>;
    const at = (f.geometry as { coordinates?: Position } | null)?.coordinates;
    const kind = readKind(text(p.typeAppareil));
    const ended = localToIso(p.dateFinService);
    if (!at || !kind || (ended && Date.parse(ended) <= now.getTime())) return [];
    const name = text(p.description);
    return [
      makeCamera([at[0], at[1]], {
        // The site number is only in the link to the site's page.
        id: `quebec:${/idSite=(\d+)/.exec(text(p.urlImage))?.[1] ?? at.join(",")}`,
        source: "quebec",
        kind,
        name,
        heading: readHeading(name),
        roads: readRoads(name),
      }),
    ];
  });
}

function readKind(type: string): CameraKind | null {
  if (/mobile/i.test(type)) return "mobile_speed";
  const speed = /radar/i.test(type);
  const light = /feu rouge/i.test(type);
  return speed && light ? "speed_and_red_light" : light ? "red_light" : speed ? "speed" : null;
}

const HEADINGS: Record<string, number> = {
  nord: 0, "nord-est": 45, est: 90, "sud-est": 135, sud: 180, "sud-ouest": 225, ouest: 270, "nord-ouest": 315,
};

function readHeading(description: string): number | null {
  // After "entre" come the ends of the stretch, and a direction there is that of a ramp.
  const start = description.split(/\bentre\b/i)[0]!;
  const m = /en direction ((?:nord|sud)-(?:est|ouest)|nord|sud|est|ouest)\b/i.exec(start);
  return m ? HEADINGS[m[1]!.toLowerCase()]! : null;
}

/**
 * The roads being watched, from texts such as "Boulevard Lacroix (route 173) en direction sud, à
 * l'intersection de la 114e Rue" and "Rue A, entre B et C; ainsi que rue D". A whole district names
 * no single road, so it gives none.
 */
export function readRoads(description: string): string[] {
  if (/^chemins publics/i.test(description)) return [];
  return description.split(/;|\bainsi que\b/).flatMap((part) =>
    part
      .replace(/\ben direction [\p{L}-]+/giu, "")
      .split(/,?\s*(?:\bentre\b|à l['’]intersection|\benviron\b|\bjusqu|,\s*(?:de|du|des|à|limite)\b|à partir)/i)[0]!
      .split(/[,()]|\bdénommée?\b|\bet\b/i)
      .map((road) => road.trim())
      .filter(Boolean),
  );
}
