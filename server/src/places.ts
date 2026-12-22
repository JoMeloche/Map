import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { fromGeojsonVt } from "@maplibre/vt-pbf";
import { PLACES_ZOOM } from "./themes.ts";

const EXTENT = 4096;
/** Below the deepest zoom, each tile keeps one place of each kind in every cell of this grid. */
const CELLS = 8;

type Kind = "grocery" | "gas" | "fast_food" | "restaurant";

export interface MarkedPlace {
  id: string;
  kind: Kind;
  name?: string;
  address?: string;
  /** Position on the world map, 0 to 1 from the north-west corner. */
  x: number;
  y: number;
}

const KINDS: Record<string, Kind> = {
  "shop=supermarket": "grocery",
  "shop=grocery": "grocery",
  "shop=greengrocer": "grocery",
  "amenity=fuel": "gas",
  "amenity=fast_food": "fast_food",
  "amenity=restaurant": "restaurant",
};

/** Reads one line that osmium wrote. A place drawn as a building becomes the middle of its outline. */
export function readPlace(line: string): MarkedPlace | null {
  const { id, geometry, properties: tags } = JSON.parse(line);
  // A supermarket with its own pumps is a supermarket.
  const kind = KINDS[`shop=${tags.shop}`] ?? KINDS[`amenity=${tags.amenity}`];
  // Company pumps and staff canteens are of no use to a driver.
  if (!kind || tags.access === "private" || tags.access === "no") return null;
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

/** The stores, gas stations and restaurants of the region, as map tiles made in memory. */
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
    const features = found.map(({ place: { id, kind, name, address, ...at }, rank }) => ({
      type: 1 as const,
      tags: { id, kind, rank, ...(name && { name }), ...(address && { address }) },
      geometry: [[Math.floor((at.x * 2 ** z - x) * EXTENT), Math.floor((at.y * 2 ** z - y) * EXTENT)]] as [number, number][],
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
