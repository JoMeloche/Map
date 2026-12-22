import type { ExpressionSpecification } from "@maplibre/maplibre-gl-style-spec";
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
  /** Raises buildings in 3D: one colour up to about six floors, and a mix of colours above that. */
  towers?: { low: string; tall: string[] };
}

const LOOKS: Record<string, Look> = {
  "sunset-light": {
    base: "light",
    land: "#d6d0c8", built: "#cec8c0", water: "#6f9fad", park: "#9cb896", wood: "#8bab88", sand: "#e8dcbc",
    building: "#c3bbb2", minor: "#f3f0ea", major: "#fbf9f5", highway: "#ffffff", casing: "#bab2a9",
    highwayCasing: "#a39a92", tunnel: "#cbc4bc", rail: "#9a919a", border: "#85798a",
    label: "#2c2731", softLabel: "#5c545f", waterLabel: "#17404d", halo: "#f3f0ea",
    towers: { low: "#beb6ad", tall: ["#7ea3c4", "#8a8791", "#96a4b5", "#cdb67e", "#77747f", "#8fb0cb", "#ad6a55"] },
    pois: {
      blue: "#24608a", green: "#2f6440", lapis: "#4a4a9c", pink: "#a82768", red: "#a83a34", slategray: "#5a5363",
      tangerine: "#8c4c0c", turquoise: "#1a6470",
    },
  },
  "sunset-dark": {
    base: "dark",
    land: "#2d2b35", built: "#32303a", water: "#1d4351", park: "#2f4539", wood: "#2a3f34", sand: "#544c42",
    building: "#393643", minor: "#4a4754", major: "#666170", highway: "#8b8393", casing: "#211f28",
    highwayCasing: "#211f28", tunnel: "#383540", rail: "#5c5666", border: "#9a8aa6",
    label: "#f6eff4", softLabel: "#b5abb8", waterLabel: "#86bfd0", halo: "#211e28",
    towers: { low: "#403c4a", tall: ["#44688c", "#57525f", "#5c6b80", "#7d6c45", "#4b4754", "#4f7594", "#744539"] },
    pois: {
      blue: "#8ac2ec", green: "#8fcf9f", lapis: "#aeb0f5", pink: "#ff9ccb", red: "#ff9a8c", slategray: "#b9afc2",
      tangerine: "#f0b070", turquoise: "#7fd2de",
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
  if (look.towers) raiseBuildings(all, look.towers);
  return all;
}

/** From this zoom, buildings stand up. They stay under the roads, so a tower never hides a turn. */
const TOWERS_ZOOM = 14;
/** Houses stay flat, which keeps streets clear and spares phones the work. */
const LOWEST_TOWER_M = 12;

function raiseBuildings(all: Layer[], { low, tall }: NonNullable<Look["towers"]>) {
  const flat = all.findIndex((layer) => layer.id === "buildings");
  if (flat < 0) return;
  const height: ExpressionSpecification = ["coalesce", ["get", "height"], 0];
  const grow = (to: ExpressionSpecification): ExpressionSpecification => [
    "interpolate", ["linear"], ["zoom"], TOWERS_ZOOM, 0, TOWERS_ZOOM + 0.6, to,
  ];
  all.splice(flat + 1, 0, {
    id: "buildings_3d",
    type: "fill-extrusion",
    source: "basemap",
    "source-layer": "buildings",
    minzoom: TOWERS_ZOOM,
    filter: ["all", ["in", ["get", "kind"], ["literal", ["building", "building_part"]]], [">=", height, LOWEST_TOWER_M]],
    paint: {
      // The height also picks the colour, so neighbours differ. Tiles below zoom 15 round heights to 5 m,
      // so this does too, or colours would change on the way in.
      "fill-extrusion-color": [
        "case", ["<", height, 20], low,
        ["to-color", ["at", ["%", ["round", ["/", height, 5]], tall.length], ["literal", tall]]],
      ],
      "fill-extrusion-height": grow(height),
      "fill-extrusion-base": grow(["coalesce", ["get", "min_height"], 0]),
      "fill-extrusion-opacity": 0.9,
    },
  });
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
    // The low sun of late afternoon, from the south-west.
    ...(LOOKS[style]?.towers && { light: { anchor: "map", color: "#ffffff", intensity: 0.3, position: [1.2, 225, 50] } }),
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
