import { type Flavor, layers, namedFlavor } from "@protomaps/basemaps";
import list from "../../themes/themes.json" with { type: "json" };

type Layer = ReturnType<typeof layers>[number];
type Lang = "en" | "fr";

/** The few colours a map look is made of. Everything else in a Protomaps flavor follows from them. */
interface Look {
  base: "light" | "dark";
  land: string;
  built: string;
  water: string;
  park: string;
  wood: string;
  sand: string;
  building: string;
  minor: string;
  major: string;
  highway: string;
  casing: string;
  highwayCasing: string;
  tunnel: string;
  rail: string;
  border: string;
  label: string;
  softLabel: string;
  waterLabel: string;
  halo: string;
  pois: NonNullable<Flavor["pois"]>;
  /** Light that spills from highways at night. */
  glow?: string;
}

const LOOKS: Record<string, Look> = {
  "sunset-light": {
    base: "light",
    land: "#fbe6dc", built: "#f6dbd3", water: "#7fd8d8", park: "#cfe5c0", wood: "#b9dbb3", sand: "#ffe9b8",
    building: "#efcdc6", minor: "#fffaf7", major: "#ffffff", highway: "#ff9d7e", casing: "#ecc4bd",
    highwayCasing: "#e0705a", tunnel: "#f3d5cf", rail: "#c79ab0", border: "#b0719c",
    label: "#5a2a52", softLabel: "#86587a", waterLabel: "#14676f", halo: "#fff4ee",
    pois: {
      blue: "#0c6f92", green: "#1c7a5c", lapis: "#5b3fc0", pink: "#c2185b", red: "#c4354f", slategray: "#76507f",
      tangerine: "#b4560f", turquoise: "#0b7a80",
    },
  },
  "sunset-dark": {
    base: "dark",
    land: "#241238", built: "#2b1642", water: "#0b3350", park: "#1d2f45", wood: "#1a2c40", sand: "#4a2a48",
    building: "#351d50", minor: "#4a2c66", major: "#7a4290", highway: "#ff6fae", casing: "#1c0d2d",
    highwayCasing: "#5a1f58", tunnel: "#35204d", rail: "#6b4b86", border: "#b06ac0",
    label: "#fbdcee", softLabel: "#c79fce", waterLabel: "#63c7d8", halo: "#1c0c2e", glow: "#ff3f9a",
    pois: {
      blue: "#62cdf5", green: "#6fe3ae", lapis: "#a9a0ff", pink: "#ff9ac9", red: "#ff8a9c", slategray: "#c3a6d8",
      tangerine: "#ffb066", turquoise: "#4fe3dc",
    },
  },
  "circuit-light": {
    base: "light",
    land: "#d9dcdd", built: "#d0d4d6", water: "#a3bac7", park: "#c0ceb2", wood: "#b1c3a4", sand: "#dcd6c2",
    building: "#c2c7ca", minor: "#f7f8f8", major: "#7d868c", highway: "#2a3035", casing: "#b4babe",
    highwayCasing: "#ffd400", tunnel: "#c6cbce", rail: "#8f989e", border: "#6b757c",
    label: "#1c2226", softLabel: "#525b61", waterLabel: "#2d5468", halo: "#eef0f1",
    pois: {
      blue: "#14609f", green: "#23713a", lapis: "#2b4fb8", pink: "#a93a6c", red: "#b73434", slategray: "#555e65",
      tangerine: "#97500a", turquoise: "#0a6c78",
    },
  },
  "circuit-dark": {
    base: "dark",
    land: "#0c1013", built: "#10151a", water: "#0b2733", park: "#101f18", wood: "#0e1c16", sand: "#1d1e1a",
    building: "#1a2127", minor: "#28313a", major: "#4b5863", highway: "#b4d62c", casing: "#06090b",
    highwayCasing: "#2c360a", tunnel: "#1b2228", rail: "#3a454e", border: "#77858f",
    label: "#e4eaed", softLabel: "#93a0a9", waterLabel: "#5aa3bd", halo: "#080b0d", glow: "#a8d400",
    pois: {
      blue: "#6fb9ff", green: "#63e08e", lapis: "#93a8ff", pink: "#ff8fbf", red: "#ff8478", slategray: "#a3b0b9",
      tangerine: "#ffac5a", turquoise: "#4fd8e6",
    },
  },
};

function flavorOf(look: Look): Flavor {
  const { land, built, water, park, wood, sand, minor, major, highway, casing, highwayCasing, tunnel } = look;
  return {
    ...namedFlavor(look.base),
    background: land, earth: land,
    park_a: park, park_b: park, wood_a: wood, wood_b: wood, scrub_a: park, scrub_b: park, zoo: park,
    hospital: built, industrial: built, school: built, pedestrian: built, military: built, aerodrome: built, pier: built,
    glacier: look.base === "light" ? "#ffffff" : built,
    sand, beach: sand, runway: minor, water, buildings: look.building,
    tunnel_other_casing: casing, tunnel_minor_casing: casing, tunnel_link_casing: casing,
    tunnel_major_casing: casing, tunnel_highway_casing: casing,
    tunnel_other: tunnel, tunnel_minor: tunnel, tunnel_link: tunnel, tunnel_major: tunnel, tunnel_highway: tunnel,
    minor_service_casing: casing, minor_casing: casing, link_casing: casing,
    major_casing_early: casing, major_casing_late: casing,
    highway_casing_early: highwayCasing, highway_casing_late: highwayCasing,
    other: minor, minor_service: minor, minor_a: minor, minor_b: minor, link: major, major, highway,
    bridges_other_casing: casing, bridges_minor_casing: casing, bridges_link_casing: casing,
    bridges_major_casing: casing, bridges_highway_casing: highwayCasing,
    bridges_other: minor, bridges_minor: minor, bridges_link: major, bridges_major: major, bridges_highway: highway,
    railway: look.rail, boundaries: look.border,
    roads_label_minor: look.softLabel, roads_label_minor_halo: look.halo,
    roads_label_major: look.label, roads_label_major_halo: look.halo,
    ocean_label: look.waterLabel,
    subplace_label: look.softLabel, subplace_label_halo: look.halo,
    city_label: look.label, city_label_halo: look.halo,
    state_label: look.softLabel, state_label_halo: look.halo,
    country_label: look.softLabel, address_label: look.softLabel, address_label_halo: look.halo,
    pois: look.pois,
    landcover: {
      grassland: park, barren: sand, urban_area: built, farmland: land, glacier: look.base === "light" ? "#ffffff" : built,
      scrub: park, forest: wood,
    },
  };
}

/** Every style name, such as `dark` or `sunset-light`, with the colours its markers have. */
const STYLES = new Map(
  list.themes.flatMap((theme) =>
    (["light", "dark"] as const).map((mode) => [theme[mode].style, { mode, colors: theme[mode].colors }] as const),
  ),
);

export const styleNames = (): string[] => [...STYLES.keys()];
/** Which of the downloaded icon sets the style builds on. */
export const iconSet = (style: string): "light" | "dark" | undefined => STYLES.get(style)?.mode;

function mapLayers(style: string, lang: Lang): Layer[] {
  const look = LOOKS[style];
  if (!look) return layers("basemap", namedFlavor(style), { lang });
  const all = layers("basemap", flavorOf(look), { lang });
  const highway = all.find((layer) => layer.id === "roads_highway");
  const above = all.findIndex((layer) => layer.id === "roads_minor_service_casing");
  if (look.glow && highway?.type === "line" && above >= 0) {
    const glow: Layer = {
      ...highway,
      id: "roads_highway_glow",
      paint: {
        "line-color": look.glow,
        "line-opacity": 0.35,
        "line-width": ["interpolate", ["exponential", 1.6], ["zoom"], 5, 4, 12, 14, 18, 60],
        "line-blur": ["interpolate", ["exponential", 1.6], ["zoom"], 5, 4, 12, 12, 18, 40],
      },
    };
    all.splice(above, 0, glow);
  }
  return all;
}

export type MarkerKind = keyof (typeof list.themes)[number]["light"]["colors"]["markers"];

/** Which marker stays where two would overlap, first to last: what a driver can least do without. */
const PRIORITY: MarkerKind[] = [
  "hospital", "gas", "ev_charging", "rest_area", "washroom", "pharmacy", "car_repair", "campground", "grocery", "hotel",
  "parking", "car_wash", "sight", "coffee", "fast_food", "restaurant", "atm",
];

export const PLACES_ZOOM = { min: 10, max: 14 };

/** The always-shown markers. They come last, so they win over the map's own labels, and start hidden. */
function markerLayers(style: string, lang: Lang): Layer[] {
  const { colors } = STYLES.get(style)!;
  const halo = LOOKS[style]?.halo ?? (iconSet(style) === "dark" ? "#14181b" : "#ffffff");
  // The last layer is placed first.
  return PRIORITY.toReversed().map((kind) => {
    const { layer, single } = list.markers.find((m) => m.id === kind)!;
    return {
      id: layer,
      type: "symbol",
      source: "places",
      "source-layer": "places",
      minzoom: PLACES_ZOOM.min,
      filter: ["==", ["get", "kind"], kind],
      layout: {
        visibility: "none",
        "icon-image": layer,
        "icon-size": ["interpolate", ["linear"], ["zoom"], 10, 0.62, 14, 0.85, 17, 1.1],
        "icon-padding": 1,
        "symbol-sort-key": ["get", "rank"],
        "text-field": ["step", ["zoom"], "", 15, ["coalesce", ["get", "name"], single[lang]]],
        "text-font": ["Noto Sans Medium"],
        "text-size": 12,
        "text-anchor": "top",
        "text-offset": [0, 1.2],
        "text-max-width": 8,
        "text-optional": true,
      },
      paint: { "text-color": colors.markers[kind], "text-halo-color": halo, "text-halo-width": 1.5 },
    };
  });
}

export function mapStyle(base: string, style: string, lang: Lang, maxZoom: number): unknown {
  const attribution = '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>';
  return {
    version: 8,
    glyphs: `${base}/map/fonts/{fontstack}/{range}.pbf`,
    sprite: `${base}/map/icons/${style}`,
    sources: {
      basemap: { type: "vector", tiles: [`${base}/map/tiles/{z}/{x}/{y}.mvt`], minzoom: 0, maxzoom: maxZoom, attribution },
      places: {
        type: "vector",
        tiles: [`${base}/map/places/{z}/{x}/{y}.mvt`],
        minzoom: PLACES_ZOOM.min,
        maxzoom: PLACES_ZOOM.max,
        attribution,
      },
    },
    layers: [...mapLayers(style, lang), ...markerLayers(style, lang)],
  };
}
