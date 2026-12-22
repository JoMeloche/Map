export type Position = [lon: number, lat: number];

const RAD = Math.PI / 180;
const METRES_PER_DEGREE = 111_195;

/** Metres between two nearby points. Accurate enough below a few hundred kilometres. */
export function distance(a: Position, b: Position): number {
  const x = (b[0] - a[0]) * Math.cos(((a[1] + b[1]) / 2) * RAD);
  return Math.hypot(x, b[1] - a[1]) * METRES_PER_DEGREE;
}

/** Degrees clockwise from north. */
export function bearing(a: Position, b: Position): number {
  const x = (b[0] - a[0]) * Math.cos(((a[1] + b[1]) / 2) * RAD);
  return (Math.atan2(x, b[1] - a[1]) / RAD + 360) % 360;
}

/** Smallest angle between two bearings, 0 to 180. */
export function angleBetween(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

export function decodePolyline(text: string, precision: number): Position[] {
  const factor = 10 ** precision;
  const points: Position[] = [];
  let index = 0;
  let lat = 0;
  let lon = 0;
  const next = () => {
    let result = 0;
    let shift = 0;
    let byte: number;
    do {
      byte = text.charCodeAt(index++) - 63;
      if (Number.isNaN(byte)) throw new Error("truncated polyline");
      result |= (byte & 31) << shift;
      shift += 5;
    } while (byte >= 32);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (index < text.length) {
    lat += next();
    lon += next();
    points.push([lon / factor, lat / factor]);
  }
  return points;
}

export interface Sample {
  at: Position;
  /** Direction the line runs here, or null for a lone point. */
  bearing: number | null;
}

/**
 * Points every `step` metres along a line, leaving out the first and last `trim` metres.
 * The ends of a closed street touch the streets that cross it, which stay open.
 */
export function sampleLine(line: Position[], step: number, trim: number): Sample[] {
  let total = 0;
  for (let i = 1; i < line.length; i++) total += distance(line[i - 1]!, line[i]!);
  if (total === 0) return line[0] ? [{ at: line[0], bearing: null }] : [];

  const from = total > 4 * trim ? trim : total / 2;
  const to = total > 4 * trim ? total - trim : total / 2;
  const count = Math.max(1, Math.floor((to - from) / step) + 1);
  const gap = count > 1 ? (to - from) / (count - 1) : 0;

  const samples: Sample[] = [];
  let walked = 0;
  for (let i = 1; i < line.length && samples.length < count; i++) {
    const a = line[i - 1]!;
    const b = line[i]!;
    const length = distance(a, b);
    if (length === 0) continue;
    while (samples.length < count) {
      const target = from + samples.length * gap;
      const last = i === line.length - 1;
      if (target > walked + length && !last) break;
      const t = Math.min(1, (target - walked) / length);
      samples.push({
        at: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
        bearing: bearing(a, b),
      });
    }
    walked += length;
  }
  return samples;
}

export interface Nearest {
  distance: number;
  at: Position;
  bearing: number;
}

/** Finds the closest part of a long line quickly. */
export class LineIndex {
  private readonly cells = new Map<string, number[]>();
  private readonly line: Position[];
  private static readonly SIZE = 0.002;

  constructor(line: Position[]) {
    this.line = line;
    const size = LineIndex.SIZE;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!;
      const b = line[i]!;
      // Step along the segment so that a long one is filed under the cells it crosses only.
      const steps = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) / size) || 1;
      let previous = "";
      for (let s = 0; s <= steps; s++) {
        const x = Math.floor((a[0] + ((b[0] - a[0]) * s) / steps) / size);
        const y = Math.floor((a[1] + ((b[1] - a[1]) * s) / steps) / size);
        const key = `${x}:${y}`;
        if (key === previous) continue;
        previous = key;
        const cell = this.cells.get(key);
        if (cell) cell.push(i);
        else this.cells.set(key, [i]);
      }
    }
  }

  /** Every part of the line within `radius` metres (at most about 100) of the point. */
  near(point: Position, radius: number): Nearest[] {
    const size = LineIndex.SIZE;
    const cx = Math.floor(point[0] / size);
    const cy = Math.floor(point[1] / size);
    const segments = new Set<number>();
    for (let x = cx - 1; x <= cx + 1; x++) {
      for (let y = cy - 1; y <= cy + 1; y++) {
        for (const i of this.cells.get(`${x}:${y}`) ?? []) segments.add(i);
      }
    }
    const found: Nearest[] = [];
    const scale = Math.cos(point[1] * RAD);
    for (const i of segments) {
      const a = this.line[i - 1]!;
      const b = this.line[i]!;
      const dx = (b[0] - a[0]) * scale;
      const dy = b[1] - a[1];
      const square = dx * dx + dy * dy;
      if (square === 0) continue;
      const px = (point[0] - a[0]) * scale;
      const py = point[1] - a[1];
      const t = Math.max(0, Math.min(1, (px * dx + py * dy) / square));
      const at: Position = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const d = distance(point, at);
      if (d <= radius) found.push({ distance: d, at, bearing: bearing(a, b) });
    }
    return found.sort((p, q) => p.distance - q.distance);
  }
}
