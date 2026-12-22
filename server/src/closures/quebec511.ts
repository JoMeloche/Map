import { fetchJson, records, text } from "./fetch.ts";
import { localToIso } from "./time.ts";
import {
  type Cause,
  type Closure,
  type ClosureGeometry,
  type ClosureSource,
  type Direction,
  makeClosure,
  type Severity,
  severityNow,
} from "./types.ts";

const wfs = (layer: string) =>
  "https://ws.mapserver.transports.gouv.qc.ca/swtq?service=wfs&version=2.0.0&request=getfeature" +
  `&typename=ms:${layer}&srsname=EPSG:4326&outputformat=geojson`;

export const quebec511: ClosureSource = {
  id: "quebec511",
  name: "Québec 511",
  attribution: "Ministère des Transports et de la Mobilité durable, CC-BY 4.0",
  url: "https://www.quebec511.info",
  enabled: true,
  load: async (now) => {
    const [works, warnings] = await Promise.all([
      fetchJson(wfs("chantiers_mtmdet")),
      fetchJson(wfs("evenements")),
    ]);
    return [...parseWorks(works, now), ...parseWarnings(warnings, now)];
  },
};

interface Feature {
  geometry: ClosureGeometry;
  p: Record<string, unknown>;
}

function features(feed: unknown): Feature[] {
  return records((feed as { features?: unknown } | null)?.features).flatMap((f) => {
    const geometry = f.geometry as ClosureGeometry | null;
    if (!geometry || !["Point", "LineString", "MultiLineString"].includes(geometry.type)) return [];
    return [{ geometry, p: (f.properties ?? {}) as Record<string, unknown> }];
  });
}

/** Planned road works. */
export function parseWorks(feed: unknown, now: Date): Closure[] {
  return features(feed).map(({ geometry, p }) => {
    const startsAt = localToIso(p.debut);
    return makeClosure(geometry, {
      id: `quebec511:${text(p.identifiant)}`,
      source: "quebec511",
      severity: severityNow(severity(text(p.entrave)), startsAt, now),
      cause: "construction",
      road: roadName(text(p.routeAutoroute)),
      direction: direction(text(p.direction)),
      title: text(p.identificationDesTravaux) || text(p.localisation) || "Travaux routiers",
      description: [text(p.entrave), text(p.localisation)].filter(Boolean).join(". "),
      starts_at: startsAt,
      ends_at: localToIso(p.fin),
      updated_at: localToIso(p.miseAJour),
    });
  });
}

/** Unplanned events such as a closed bridge or a flooded road. */
export function parseWarnings(feed: unknown, now: Date): Closure[] {
  return features(feed).map(({ geometry, p }) => {
    const startsAt = localToIso(p.enVigueurDepuis);
    // Some warnings say everything, "pont fermé" included, in the place description.
    const state = text(p.entrave) || text(p.localisation);
    return makeClosure(geometry, {
      id: `quebec511:e${text(p.identifiant)}`,
      source: "quebec511",
      severity: severityNow(severity(state), startsAt, now),
      cause: warningCause(text(p.cause) || state),
      road: roadName(text(p.numeroRoute)),
      direction: direction(text(p.direction)),
      title: text(p.localisation) || "Avertissement routier",
      description: [text(p.entrave), text(p.cause), text(p.consequence), text(p.detour)]
        .filter(Boolean)
        .join(". "),
      starts_at: startsAt,
      ends_at: null,
      updated_at: startsAt,
    });
  });
}

/**
 * Reads how bad a disruption is from its French wording. Only an unconditional closure of the road
 * itself counts as closed: a closed lane, ramp or shoulder doesn't stop through traffic, and hours
 * such as "la nuit" are free text that can't be checked against the clock.
 */
export function severity(value: string): Severity {
  const t = value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  if (!t) return "info";
  const closes = /\bferme(?:e|s|es|ture)?\b/.test(t);
  const partOnly = /\b(?:voies?|acces|bretelles?|sorties?|entrees?|accotements?|trottoirs?|piste)\b/.test(t);
  // One carriageway or lane is closed, but traffic is let through on the other or beside the road.
  const letThrough = /\b(?:contresens|alternance|deviees?|deviation)\b/.test(t);
  const sometimes = /\b(?:nuits?|soirs?|jours?|semaine|fin de semaine|heures?|intermittence|occasionnel\w*|entre \d|de \d+ ?h)\b/.test(t);
  if (closes && !partOnly && !letThrough && (!sometimes || /en tout temps/.test(t))) return "closed";
  return "partial";
}

function warningCause(value: string): Cause {
  if (/accident|incident|véhicule|incendie|déversement/i.test(value)) return "incident";
  if (/inondation|neige|pluie|vent|glace|verglas|météo|crue/i.test(value)) return "weather";
  if (/événement|festival|défilé/i.test(value)) return "event";
  if (/travaux|chantier/i.test(value)) return "construction";
  return "other";
}

function roadName(value: string): string | null {
  const number = /^\d+$/.test(value) ? Number(value) : NaN;
  if (Number.isNaN(number)) return value || null;
  // Autoroutes are numbered below 100 or from 400 to 999.
  return number < 100 || number >= 400 ? `A-${number}` : `Route ${number}`;
}

function direction(value: string): Direction {
  const found = (["nord", "sud", "est", "ouest"] as const).filter((d) =>
    new RegExp(`\\b${d}\\b`, "i").test(value),
  );
  if (found.length === 2) return "both";
  if (found.length !== 1) return "unknown";
  return ({ nord: "N", sud: "S", est: "E", ouest: "W" } as const)[found[0]!];
}
