import { batch, computed, effect, signal } from '@preact/signals'
import * as api from './api'
import { decodePolyline } from './geo'
import { lang, t } from './i18n'
import { saved } from './saved'
import { themeById, type MarkerKind } from './themes'
import type { Avoid, Closure, ClosureFile, Costing, ErrorCode, Place, RouteResponse, Severity } from './types'

export interface Stop {
  key: number
  place: Place | null
}

export const MAX_STOPS = 10

let nextKey = 0
const newStop = (place: Place | null = null): Stop => ({ key: nextKey++, place })

export const view = signal<'explore' | 'directions'>('explore')
export const aboutOpen = signal(false)
export const themesOpen = signal(false)
export const selected = signal<Place | null>(null)
export const selectedClosureId = signal<string | null>(null)

export const stops = signal<Stop[]>([newStop(), newStop()])
/** The stop whose field was used last. A click on the map fills it. */
export const activeStop = signal<number | null>(null)
export const costing = signal<Costing>('auto')
export const avoid = signal<Avoid>({ tolls: false, highways: false, ferries: false })

export type RouteState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; code: ErrorCode }
  | { status: 'ready'; response: RouteResponse; at: Date }

export const routing = signal<RouteState>({ status: 'idle' })
export const routeIndex = signal(0)
/** Raised to calculate the same route again. */
const attempt = signal(0)

export const routeLines = computed(() =>
  routing.value.status === 'ready' ? routing.value.response.routes.map((r) => decodePolyline(r.geometry)) : [],
)

export const themeId = saved<string>('look', 'classic')
// Saved as "theme" since before there were several looks.
export const appearance = saved<'auto' | 'light' | 'dark'>('theme', 'auto')
export const shownMarkers = saved<Partial<Record<MarkerKind, boolean>>>('markers', {})
export const placesFailed = signal(false)
export const shown = saved<Record<Severity, boolean>>('closures', { closed: true, partial: true, info: false })

const darkQuery = matchMedia('(prefers-color-scheme: dark)')
const deviceDark = signal(darkQuery.matches)
darkQuery.addEventListener('change', (event) => (deviceDark.value = event.matches))
export const dark = computed(() => (appearance.value === 'auto' ? deviceDark.value : appearance.value === 'dark'))
const variant = computed(() => themeById(themeId.value)[dark.value ? 'dark' : 'light'])
/** The map style to load, and the colours for everything this page draws itself. */
export const styleName = computed(() => variant.value.style)
export const colors = computed(() => variant.value.colors)

export const closureFile = signal<ClosureFile | null>(null)
export const closuresFailed = signal(false)
/** Sources that have given nothing, so an empty road there may still be closed. */
export const missingSources = computed(() =>
  (closureFile.value?.sources ?? []).filter((s) => s.status === 'disabled' || !s.updated_at),
)
export const closureById = computed(
  () => new Map<string, Closure>(closureFile.value?.features.map((f) => [f.properties.id, f as Closure])),
)
export const selectedClosure = computed(() =>
  selectedClosureId.value ? (closureById.value.get(selectedClosureId.value) ?? null) : null,
)

export function selectPlace(place: Place | null) {
  batch(() => {
    selected.value = place
    selectedClosureId.value = null
  })
}

export function openDirections(from: Place | null, to: Place | null) {
  batch(() => {
    stops.value = [newStop(from), newStop(to)]
    activeStop.value = stops.value.find((s) => !s.place)?.key ?? null
    view.value = 'directions'
    selected.value = null
    selectedClosureId.value = null
  })
}

export function closeDirections() {
  batch(() => {
    view.value = 'explore'
    stops.value = [newStop(), newStop()]
    activeStop.value = null
  })
}

export function setStop(key: number, place: Place | null) {
  batch(() => {
    stops.value = stops.value.map((s) => (s.key === key ? { ...s, place } : s))
    if (place) activeStop.value = stops.value.find((s) => !s.place)?.key ?? null
  })
}

export function addStop() {
  const stop = newStop()
  batch(() => {
    stops.value = stops.value.toSpliced(-1, 0, stop)
    activeStop.value = stop.key
  })
}

export function removeStop(key: number) {
  stops.value = stops.value.filter((s) => s.key !== key)
}

export function reverseStops() {
  stops.value = stops.value.toReversed()
}

export function retryRoute() {
  attempt.value++
}

let naming: AbortController | null = null

/** Opens a place tapped on the map, or fills the stop being edited with it. */
export function pickPlace(place: Place) {
  if (view.value === 'explore') selectPlace(place)
  else if (activeStop.value !== null) setStop(activeStop.value, place)
}

/** Puts a pin where the map was clicked, then replaces its generic name once the address is known. */
export async function pickPoint(lat: number, lon: number, key?: number) {
  const pin: Place = { name: t().droppedPin, label: `${lat.toFixed(5)}, ${lon.toFixed(5)}`, lat, lon }
  const target = key ?? (view.value === 'directions' ? activeStop.value : null)
  if (view.value === 'directions' && target === null) return
  if (target === null) selectPlace(pin)
  else setStop(target, pin)

  // Two stops can be named at once, but only the latest place card matters.
  const controller = new AbortController()
  if (target === null) {
    naming?.abort()
    naming = controller
  }
  try {
    const found = await api.reverse(lat, lon, lang.value, controller.signal)
    if (!found) return
    const named = { ...found, lat, lon }
    if (target === null) {
      if (selected.value === pin) selected.value = named
    } else {
      // Same position, so naming the stop doesn't calculate the route again.
      stops.value = stops.value.map((s) => (s.place === pin ? { ...s, place: named } : s))
    }
  } catch {
    // The pin keeps its coordinates as a name.
  }
}

// The route depends on positions, not on names, so compare positions only.
const routeInput = computed(() => {
  const places = stops.value.map((s) => s.place)
  if (view.value !== 'directions' || places.some((p) => !p)) return null
  return JSON.stringify(places.map((p) => ({ lat: p!.lat, lon: p!.lon })))
})

export function startRouting() {
  effect(() => {
    attempt.value
    const input = routeInput.value
    const options = [costing.value, avoid.value, lang.value] as const
    if (!input) {
      routing.value = { status: 'idle' }
      return
    }
    const controller = new AbortController()
    routing.value = { status: 'loading' }
    api.route(JSON.parse(input), ...options, controller.signal).then(
      (response) => {
        if (controller.signal.aborted) return
        batch(() => {
          routeIndex.value = 0
          routing.value = response.routes.length
            ? { status: 'ready', response, at: new Date() }
            : { status: 'error', code: 'no_route' }
        })
      },
      (error) => {
        if (controller.signal.aborted) return
        routing.value = { status: 'error', code: error instanceof api.ApiError ? error.code : 'upstream_unavailable' }
      },
    )
    return () => controller.abort()
  })
}

const REFRESH = 2 * 60_000

export function startClosures() {
  let last = 0
  const refresh = async () => {
    if (document.hidden || Date.now() - last < REFRESH - 1000) return
    last = Date.now()
    try {
      closureFile.value = await api.closures()
      closuresFailed.value = false
    } catch {
      // Keep showing the last good file, and say that it may be out of date.
      closuresFailed.value = true
    }
  }
  void refresh()
  setInterval(refresh, REFRESH)
  document.addEventListener('visibilitychange', refresh)
}
