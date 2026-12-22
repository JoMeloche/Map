import { type FileHandle, open } from "node:fs/promises";
import { layers, namedFlavor } from "@protomaps/basemaps";
import { PMTiles, type RangeResponse, type Source } from "pmtiles";

class LocalFile implements Source {
  private readonly file: FileHandle;
  private readonly path: string;

  constructor(file: FileHandle, path: string) {
    this.file = file;
    this.path = path;
  }

  getKey(): string {
    return this.path;
  }

  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    const buffer = new Uint8Array(length);
    const { bytesRead } = await this.file.read(buffer, 0, length, offset);
    return { data: buffer.buffer.slice(0, bytesRead) };
  }
}

/** The map tiles, read from one PMTiles file. */
export class Basemap {
  private archive: Promise<PMTiles> | undefined;
  private readonly path: string;

  constructor(path: string) {
    this.path = path;
  }

  /** Opened on first use, so the server can start before the file has been downloaded. */
  private load(): Promise<PMTiles> {
    this.archive ??= open(this.path).then((file) => new PMTiles(new LocalFile(file, this.path)));
    this.archive.catch(() => (this.archive = undefined));
    return this.archive;
  }

  async ready(): Promise<boolean> {
    try {
      await (await this.load()).getHeader();
      return true;
    } catch {
      return false;
    }
  }

  /** Deepest zoom in the file. Clients enlarge its tiles beyond that. */
  async maxZoom(): Promise<number> {
    return (await (await this.load()).getHeader()).maxZoom;
  }

  async tile(z: number, x: number, y: number): Promise<Buffer | null> {
    const tile = await (await this.load()).getZxy(z, x, y);
    return tile ? Buffer.from(tile.data) : null;
  }
}

export function mapStyle(base: string, flavor: "light" | "dark", lang: "en" | "fr", maxZoom: number): unknown {
  return {
    version: 8,
    glyphs: `${base}/map/fonts/{fontstack}/{range}.pbf`,
    sprite: `${base}/map/sprites/${flavor}`,
    sources: {
      basemap: {
        type: "vector",
        tiles: [`${base}/map/tiles/{z}/{x}/{y}.mvt`],
        minzoom: 0,
        maxzoom: maxZoom,
        attribution: '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>',
      },
    },
    layers: layers("basemap", namedFlavor(flavor), { lang }),
  };
}
