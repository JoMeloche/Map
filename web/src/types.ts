import type { Feature, FeatureCollection, LineString, MultiLineString, Point } from 'geojson'

// These mirror docs/api.md.

export type ErrorCode =
  | 'bad_request'
  | 'outside_region'
  | 'no_route'
  | 'rate_limited'
  | 'upstream_unavailable'
  | 'not_found'
  | 'offline'

export interface Place {
  name: string
  label: string
  /** Something worth knowing before driving there, such as a charging station's plugs. */
  note?: string
  lat: number
  lon: number
}

export type SearchResponse = FeatureCollection<Point, { id: string; name: string; label?: string; kind?: string }>

export type Costing = 'auto' | 'bicycle' | 'pedestrian'

export interface Avoid {
  tolls: boolean
  highways: boolean
  ferries: boolean
}

export interface RouteStep {
  distance: number
  duration: number
  name?: string
  ref?: string
  geometry?: string
  maneuver: {
    type: string
    modifier?: string
    instruction?: string
    location: [number, number]
  }
}

export interface Route {
  distance: number
  duration: number
  geometry: string
  legs: { distance: number; duration: number; summary?: string; steps: RouteStep[] }[]
}

export interface RouteResponse {
  code: string
  routes: Route[]
  closures?: { avoided: string[]; remaining: string[]; updated_at: string | null }
}

export type Severity = 'closed' | 'partial' | 'info'
export type Cause = 'construction' | 'incident' | 'event' | 'weather' | 'other'

export interface ClosureProperties {
  id: string
  source: string
  severity: Severity
  cause: Cause
  road: string | null
  direction: 'N' | 'S' | 'E' | 'W' | 'both' | 'unknown'
  title: string
  description: string
  starts_at: string | null
  ends_at: string | null
  updated_at: string | null
}

export type Closure = Feature<Point | LineString | MultiLineString, ClosureProperties>

export interface ClosureSource {
  id: string
  name: string
  attribution: string
  url: string
  updated_at: string | null
  status: 'ok' | 'stale' | 'disabled'
}

export interface ClosureFile extends FeatureCollection<Point | LineString | MultiLineString, ClosureProperties> {
  updated_at: string | null
  sources: ClosureSource[]
}
