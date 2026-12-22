import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { PNG } from "pngjs";
import { iconSet } from "./themes.ts";

interface Sheet {
  json: string;
  png: Buffer;
}

const MARKERS = join(import.meta.dirname, "../markers");

/** The downloaded map icons with our own markers added below them, one picture per style. */
export class Icons {
  private readonly sheets = new Map<string, Promise<Sheet>>();
  private readonly dir: string;

  constructor(dir: string) {
    this.dir = dir;
  }

  load(style: string, double: boolean): Promise<Sheet> {
    const scale = double ? "@2x" : "";
    const key = style + scale;
    let sheet = this.sheets.get(key);
    if (!sheet) {
      sheet = combine(join(this.dir, iconSet(style) + scale), join(MARKERS, key));
      this.sheets.set(key, sheet);
      sheet.catch(() => this.sheets.delete(key));
    }
    return sheet;
  }
}

async function combine(...paths: string[]): Promise<Sheet> {
  const parts = await Promise.all(
    paths.map(async (path) => ({
      json: JSON.parse(await readFile(`${path}.json`, "utf8")) as Record<string, { y: number }>,
      png: PNG.sync.read(await readFile(`${path}.png`)),
    })),
  );
  const sheet = new PNG({
    width: Math.max(...parts.map((part) => part.png.width)),
    height: parts.reduce((sum, part) => sum + part.png.height, 0),
  });
  sheet.data.fill(0);
  const json: Record<string, unknown> = {};
  let top = 0;
  for (const part of parts) {
    PNG.bitblt(part.png, sheet, 0, 0, part.png.width, part.png.height, 0, top);
    for (const [name, icon] of Object.entries(part.json)) json[name] = { ...icon, y: icon.y + top };
    top += part.png.height;
  }
  return { json: JSON.stringify(json), png: PNG.sync.write(sheet) };
}
