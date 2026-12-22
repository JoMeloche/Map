import type { Lang } from './i18n'
import type { Avoid, ClosureFile, Costing, ErrorCode, Place, RouteResponse, SearchResponse } from './types'

export class ApiError extends Error {
  constructor(readonly code: ErrorCode, message: string = code) {
    super(message)
  }
}

export function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

async function request<T>(path: string, init: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, { credentials: 'omit', referrerPolicy: 'no-referrer', ...init })
  } catch (error) {
    if (isAbort(error)) throw error
    throw new ApiError('offline')
  }
  if (response.ok) return (await response.json()) as T
  const body = (await response.json().catch(() => null)) as { error?: { code?: ErrorCode; message?: string } } | null
  throw new ApiError(body?.error?.code ?? 'upstream_unavailable', body?.error?.message)
}

// Positions and search text go in the body, never in the URL, so they can't reach an access log.
function post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  return request<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
    cache: 'no-store',
  })
}

function toPlaces(response: SearchResponse): Place[] {
  return response.features.map(({ geometry, properties }) => ({
    name: properties.name,
    label: properties.label ?? '',
    lon: geometry.coordinates[0]!,
    lat: geometry.coordinates[1]!,
  }))
}

const twoDecimals = (value: number) => Math.round(value * 100) / 100

export async function search(
  q: string,
  near: { lat: number; lon: number } | null,
  lang: Lang,
  signal: AbortSignal,
): Promise<Place[]> {
  const bias = near ? { lat: twoDecimals(near.lat), lon: twoDecimals(near.lon) } : {}
  return toPlaces(await post<SearchResponse>('/api/search', { q: q.slice(0, 200), ...bias, limit: 8, lang }, signal))
}

export async function reverse(lat: number, lon: number, lang: Lang, signal?: AbortSignal): Promise<Place | null> {
  return toPlaces(await post<SearchResponse>('/api/reverse', { lat, lon, lang }, signal))[0] ?? null
}

export function routeRequest(
  stops: { lat: number; lon: number }[],
  costing: Costing,
  avoid: Avoid,
  lang: Lang,
): Record<string, unknown> {
  return {
    locations: stops.map(({ lat, lon }) => ({ lat, lon })),
    costing,
    ...(costing === 'auto' && {
      costing_options: {
        auto: {
          use_tolls: avoid.tolls ? 0 : 0.5,
          use_highways: avoid.highways ? 0 : 1,
          use_ferry: avoid.ferries ? 0 : 0.5,
        },
      },
    }),
    language: lang === 'fr' ? 'fr-FR' : 'en-CA',
    units: 'kilometers',
    alternates: stops.length === 2 ? 2 : 0,
  }
}

export function route(...args: [...Parameters<typeof routeRequest>, AbortSignal]): Promise<RouteResponse> {
  const [stops, costing, avoid, lang, signal] = args
  return post<RouteResponse>('/api/route', routeRequest(stops, costing, avoid, lang), signal)
}

// "no-cache" makes the browser send the ETag it holds and reuse its copy on a 304.
export function closures(): Promise<ClosureFile> {
  return request<ClosureFile>('/api/closures', { cache: 'no-cache' })
}
