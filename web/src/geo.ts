import type { LineString, MultiLineString, Point, Position } from 'geojson'

/** Decodes an encoded polyline into [longitude, latitude] pairs. The API uses precision 6. */
export function decodePolyline(encoded: string, precision = 6): Position[] {
  const factor = 10 ** precision
  const points: Position[] = []
  let index = 0
  let lat = 0
  let lon = 0
  const next = () => {
    let result = 0
    let shift = 0
    let byte: number
    do {
      byte = encoded.charCodeAt(index++) - 63
      result |= (byte & 0x1f) << shift
      shift += 5
    } while (byte >= 0x20)
    return result & 1 ? ~(result >> 1) : result >> 1
  }
  while (index < encoded.length) {
    lat += next()
    lon += next()
    points.push([lon / factor, lat / factor])
  }
  return points
}

export type Bounds = [west: number, south: number, east: number, north: number]

export function boundsOf(points: Position[]): Bounds | null {
  if (!points.length) return null
  const box: Bounds = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [lon, lat] of points as [number, number][]) {
    box[0] = Math.min(box[0], lon)
    box[1] = Math.min(box[1], lat)
    box[2] = Math.max(box[2], lon)
    box[3] = Math.max(box[3], lat)
  }
  return box
}

export function positionsOf(geometry: Point | LineString | MultiLineString): Position[] {
  if (geometry.type === 'Point') return [geometry.coordinates]
  return geometry.type === 'LineString' ? geometry.coordinates : geometry.coordinates.flat()
}

/** A point on the geometry, halfway along its longest line, where its icon goes. */
export function anchorOf(geometry: Point | LineString | MultiLineString): Position {
  if (geometry.type === 'Point') return geometry.coordinates
  const lines = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates
  const measured = lines.map((line) => ({ line, length: lengthOf(line) }))
  const { line, length } = measured.reduce((a, b) => (b.length > a.length ? b : a))
  let left = length / 2
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!
    const b = line[i]!
    const step = distance(a, b)
    if (step >= left && step > 0) {
      const t = left / step
      return [a[0]! + (b[0]! - a[0]!) * t, a[1]! + (b[1]! - a[1]!) * t]
    }
    left -= step
  }
  return line[0]!
}

// Flat-earth distance: only used to compare nearby pieces of one road.
function distance(a: Position, b: Position): number {
  const squeeze = Math.cos((((a[1]! + b[1]!) / 2) * Math.PI) / 180)
  return Math.hypot((b[0]! - a[0]!) * squeeze, b[1]! - a[1]!)
}

function lengthOf(line: Position[]): number {
  let total = 0
  for (let i = 1; i < line.length; i++) total += distance(line[i - 1]!, line[i]!)
  return total
}
