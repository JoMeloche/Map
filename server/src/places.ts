import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { fromGeojsonVt } from "@maplibre/vt-pbf";
import { type MarkerKind, PLACES_ZOOM } from "./themes.ts";

const EXTENT = 4096;
/** Below the deepest zoom, each tile keeps one place of each kind in every cell of this grid. */
const CELLS = 8;

export interface MarkedPlace {
  id: string;
  kind: MarkerKind;
  name?: string;
  address?: string;
  /** What a charging station offers, and the power of its fastest plug. */
  plugs?: string;
  power_kw?: number;
  park_ride?: true;
  /** Position on the world map, 0 to 1 from the north-west corner. */
  x: number;
  y: number;
}

type Tags = Record<string, string>;

/** Keep the tags in step with the places step of setup/setup.sh. The first kind that fits wins. */
const KINDS: Record<string, MarkerKind> = {
  "shop=supermarket": "grocery",
  "shop=grocery": "grocery",
  "shop=greengrocer": "grocery",
  "shop=coffee": "coffee",
  "shop=car_repair": "car_repair",
  "shop=tyres": "car_repair",
  "amenity=fuel": "gas",
  "amenity=restaurant": "restaurant",
  "amenity=fast_food": "fast_food",
  "amenity=cafe": "coffee",
  "amenity=charging_station": "ev_charging",
  "amenity=parking": "parking",
  "amenity=car_wash": "car_wash",
  "amenity=hospital": "hospital",
  "amenity=pharmacy": "pharmacy",
  "amenity=toilets": "washroom",
  "amenity=atm": "atm",
  "amenity=bank": "atm",
  "highway=rest_area": "rest_area",
  "highway=services": "rest_area",
  "tourism=hotel": "hotel",
  "tourism=motel": "hotel",
  "tourism=camp_site": "campground",
  "tourism=caravan_site": "campground",
  "tourism=attraction": "sight",
  "tourism=museum": "sight",
  "tourism=viewpoint": "sight",
  "tourism=zoo": "sight",
  "tourism=aquarium": "sight",
  "tourism=theme_park": "sight",
};
const CLOSED_TO_PUBLIC = new Set(["private", "no", "employees", "residents", "permit"]);

const yes = (value?: string) => value !== undefined && value !== "no";
const isParkRide = (tags: Tags) => yes(tags.park_ride);

function kindOf(tags: Tags): MarkerKind | null {
  // Company pumps and staff canteens are of no use to a driver.
  if (CLOSED_TO_PUBLIC.has(tags.access!)) return null;
  const kind = ["shop", "amenity", "highway", "tourism"].map((key) => KINDS[`${key}=${tags[key]}`]).find(Boolean);
  switch (kind) {
    case "fast_food":
      return tags.cuisine?.split(";").some((c) => c.trim() === "coffee_shop") ? "coffee" : kind;
    case "atm":
      return tags.amenity === "atm" || yes(tags.atm) ? kind : null;
    case "washroom":
      return tags.access === "customers" ? null : kind;
    case "parking":
      // The map holds tens of thousands of unmarked lots, mostly behind homes and offices.
      if (isParkRide(tags)) return kind;
      if (tags.access === "customers") return null;
      return tags.name || yes(tags.fee) || ["yes", "public", "permissive"].includes(tags.access!) ? kind : null;
    case "sight":
      return tags.name ? kind : null;
    default:
      return kind ?? null;
  }
}

const PLUGS: Record<string, string> = {
  type1_combo: "CCS",
  type2_combo: "CCS",
  nacs: "NACS",
  tesla_supercharger: "NACS",
  tesla_destination: "NACS",
  chademo: "CHAdeMO",
  type1: "J1772",
  type1_cable: "J1772",
  type2: "Type 2",
  type2_cable: "Type 2",
};

/** Volunteers write power as "50 kW", "7.2kW", "50000 W" or "50 kW;150 kW". A bare number is watts if it is large. */
function kilowatts(text = ""): number[] {
  return [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*(kw|w)?(?![a-z\d.,]|\s*[va]\b)/gi)]
    .map(([, number, unit]) => {
      const value = Number(number!.replace(",", "."));
      return unit?.toLowerCase() === "w" || (!unit && value >= 1000) ? value / 1000 : value;
    })
    .filter((power) => power >= 1 && power <= 1000);
}

function charging(tags: Tags): Pick<MarkedPlace, "plugs" | "power_kw"> {
  const plugs = Object.keys(PLUGS).filter((plug) => yes(tags[`socket:${plug}`]) && tags[`socket:${plug}`] !== "0");
  const power = Math.max(
    0,
    ...kilowatts(tags["charging_station:output"]),
    ...plugs.flatMap((plug) => kilowatts(tags[`socket:${plug}:output`])),
  );
  return {
    ...(plugs.length && { plugs: [...new Set(plugs.map((plug) => PLUGS[plug]))].join(", ") }),
    ...(power && { power_kw: Math.round(power * 10) / 10 }),
  };
}

/** Reads one line that osmium wrote. A place drawn as a building becomes the middle of its outline. */
export function readPlace(line: string): MarkedPlace | null {
  const { id, geometry, properties: tags } = JSON.parse(line);
  const kind = kindOf(tags);
  if (!kind) return null;
  const points: number[][] = geometry.type === "Point" ? [geometry.coordinates] : geometry.coordinates.flat(geometry.type === "MultiPolygon" ? 2 : 1);
  const middle = (axis: 0 | 1) => {
    const [low, high] = points.reduce(
      ([min, max], p) => [Math.min(min!, p[axis]!), Math.max(max!, p[axis]!)],
      [Infinity, -Infinity],
    );
    return (low! + high!) / 2;
  };
  const sin = Math.sin((middle(1) * Math.PI) / 180);
  const name = tags.name || tags.brand || tags.operator;
  const street = [tags["addr:housenumber"], tags["addr:street"]].filter(Boolean).join(" ");
  const address = tags["addr:street"] ? [street, tags["addr:city"]].filter(Boolean).join(", ") : "";
  return {
    id: osmId(id),
    kind,
    ...(name && { name }),
    ...(address && { address }),
    ...(kind === "ev_charging" && charging(tags)),
    ...(kind === "parking" && isParkRide(tags) && { park_ride: true as const }),
    x: (middle(0) + 180) / 360,
    y: 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI),
  };
}

/** Osmium numbers areas itself: twice the way's number, or twice the relation's plus one. */
function osmId(id: string): string {
  const number = Number(id.slice(1));
  if (id[0] !== "a") return `${id[0]!.toUpperCase()}${number}`;
  return number % 2 ? `R${(number - 1) / 2}` : `W${number / 2}`;
}

type Tiles = Map<string, { place: MarkedPlace; rank: number }[]>;

/** The places that can be marked, for the whole region, as map tiles made in memory. */
export class Places {
  private tiles: Promise<Tiles> | undefined;
  private readonly path: string;

  constructor(path: string) {
    this.path = path;
  }

  /** Read on first use, so the server can start before the file has been made. */
  private load(): Promise<Tiles> {
    this.tiles ??= read(this.path).then(arrange);
    this.tiles.catch(() => (this.tiles = undefined));
    return this.tiles;
  }

  async ready(): Promise<boolean> {
    try {
      return (await this.load()).size > 0;
    } catch {
      return false;
    }
  }

  async tile(z: number, x: number, y: number): Promise<Buffer | null> {
    const found = (await this.load()).get(`${z}/${x}/${y}`);
    if (!found) return null;
    const features = found.map(({ place: { x: worldX, y: worldY, ...tags }, rank }) => ({
      type: 1 as const,
      tags: { ...tags, rank },
      geometry: [[Math.floor((worldX * 2 ** z - x) * EXTENT), Math.floor((worldY * 2 ** z - y) * EXTENT)]] as [number, number][],
    }));
    return Buffer.from(fromGeojsonVt({ places: { features } }, { version: 2, extent: EXTENT }));
  }
}

async function read(path: string): Promise<MarkedPlace[]> {
  const places: MarkedPlace[] = [];
  for await (const line of createInterface({ input: createReadStream(path), crlfDelay: Infinity })) {
    const place = line && readPlace(line);
    if (place) places.push(place);
  }
  return places;
}

/**
 * Sorts places into tiles. Named places go first, and the order is the same at every zoom, so a marker
 * that shows from far away never disappears on the way in.
 */
export function arrange(places: MarkedPlace[]): Tiles {
  const ordered = places.toSorted((a, b) => Number(!a.name) - Number(!b.name));
  const tiles: Tiles = new Map();
  for (let z = PLACES_ZOOM.min; z <= PLACES_ZOOM.max; z++) {
    const taken = new Set<string>();
    ordered.forEach((place, rank) => {
      const [x, y] = [place.x * 2 ** z, place.y * 2 ** z];
      if (z < PLACES_ZOOM.max) {
        const cell = `${place.kind}/${Math.floor(x * CELLS)}/${Math.floor(y * CELLS)}`;
        if (taken.has(cell)) return;
        taken.add(cell);
      }
      const key = `${z}/${Math.floor(x)}/${Math.floor(y)}`;
      const tile = tiles.get(key);
      if (tile) tile.push({ place, rank });
      else tiles.set(key, [{ place, rank }]);
    });
  }
  return tiles;
}
