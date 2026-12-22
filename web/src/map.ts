import { effect, signal, untracked } from '@preact/signals'
import type { FeatureCollection } from 'geojson'
import {
  Map as GlMap,
  Marker,
  setWorkerUrl,
  type ExpressionSpecification,
  type GeoJSONSource,
  type LayerSpecification,
  type StyleSpecification,
} from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { anchorOf, boundsOf, positionsOf, type Bounds } from './geo'
import { lang, t } from './i18n'
import {
  activeStop,
  closureFile,
  colors,
  pickPlace,
  pickPoint,
  placesFailed,
  routeIndex,
  routeLines,
  selected,
  selectedClosureId,
  shown,
  shownMarkers,
  stops,
  styleName,
  view,
} from './state'
import { markers } from './themes'
import type { Severity } from './types'

setWorkerUrl(workerUrl)

// Toronto to Quebec City, where most people in the two provinces live.
const START: Bounds = [-80.0, 43.4, -70.8, 47.1]
// Wider than the two provinces, so that a long route still fits between the panels of a phone.
const LIMITS: Bounds = [-130, 20, -30, 75]

export const mapStatus = signal<'loading' | 'ready' | 'no-basemap' | 'failed'>('loading')
export const bearing = signal(0)

let map: GlMap | null = null

const blankStyle = (): StyleSpecification => ({
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': colors.value.land } }],
})

const empty: FeatureCollection = { type: 'FeatureCollection', features: [] }

export function mapCenter(): { lat: number; lon: number } | null {
  const center = map?.getCenter()
  return center ? { lat: center.lat, lon: center.lng } : null
}

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Keeps what is shown clear of the panel, which is on the left on a wide screen and on top or below on a phone. */
function padding() {
  if (innerWidth > 720) return { top: 60, bottom: 60, left: 440, right: 80 }
  const top = document.querySelector('.top')?.getBoundingClientRect().bottom ?? 0
  const sheet = document.querySelector('.sheet')?.getBoundingClientRect()
  const bottom = sheet?.height ? innerHeight - sheet.top : 0
  // A small phone can have less free map than the padding asks for, so leave at least 120 px.
  const spare = Math.max(0, innerHeight - 120 - top - bottom)
  const margin = Math.min(40, spare / 2)
  return spare > 0
    ? { top: top + margin, bottom: bottom + margin, left: 36, right: 36 }
    : { top: 20, bottom: 20, left: 36, right: 36 }
}

export function showBounds(bounds: Bounds | null, maxZoom = 15) {
  if (bounds) map?.fitBounds(bounds, { padding: padding(), maxZoom, animate: !calm(), duration: 700 })
}

/** Waits until the panel has its new content, because its size decides where the map can show something. */
export function afterRender(action: () => void) {
  requestAnimationFrame(() => requestAnimationFrame(action))
}

export function showPoint(lon: number, lat: number, zoom = 15) {
  showBounds([lon, lat, lon, lat], zoom)
}

export function zoomBy(step: 1 | -1) {
  if (step > 0) map?.zoomIn()
  else map?.zoomOut()
}

export function northUp() {
  map?.resetNorthPitch()
}

// Each severity has its own shape, so colour isn't the only difference.
function icon(severity: Severity, color: string, edge: string): ImageData {
  const size = 48
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const c = canvas.getContext('2d')!
  c.translate(size / 2, size / 2)
  c.lineJoin = c.lineCap = 'round'
  c.fillStyle = color
  c.strokeStyle = edge
  c.lineWidth = 4
  c.beginPath()
  if (severity === 'partial') {
    c.moveTo(0, -20)
    c.lineTo(20, 0)
    c.lineTo(0, 20)
    c.lineTo(-20, 0)
    c.closePath()
  } else {
    c.arc(0, 0, severity === 'closed' ? 19 : 14, 0, Math.PI * 2)
  }
  c.stroke()
  c.fill()
  c.lineWidth = 5
  c.beginPath()
  if (severity === 'closed') {
    c.moveTo(-9, 0)
    c.lineTo(9, 0)
  } else if (severity === 'partial') {
    c.moveTo(0, -8)
    c.lineTo(0, 1)
    c.moveTo(0, 9)
    c.lineTo(0, 9)
  } else {
    c.moveTo(0, -6)
    c.lineTo(0, -6)
    c.moveTo(0, 0)
    c.lineTo(0, 6)
  }
  c.stroke()
  return c.getImageData(0, 0, size, size)
}

function resolve(url: string): string {
  return url.startsWith('/') ? location.origin + url : url
}

async function loadStyle(name: string, language: string): Promise<StyleSpecification> {
  const response = await fetch(`/map/style/${name}.json?lang=${language}`)
  if (!response.ok) throw new Error(`Style: ${response.status}`)
  const style = (await response.json()) as StyleSpecification
  // MapLibre loads tiles in a worker, where a path without a host has no meaning.
  if (style.glyphs) style.glyphs = resolve(style.glyphs)
  if (typeof style.sprite === 'string') style.sprite = resolve(style.sprite)
  for (const source of Object.values(style.sources)) {
    if ('tiles' in source && source.tiles) source.tiles = source.tiles.map(resolve)
    if ('url' in source && source.url) source.url = resolve(source.url)
  }
  return style
}

const wide = (low: number, high: number): ExpressionSpecification => [
  'interpolate', ['linear'], ['zoom'], 6, low, 16, high,
]

function addOwnLayers(gl: GlMap) {
  const c = colors.peek()
  for (const severity of ['closed', 'partial', 'info'] as const) {
    const id = `closure-${severity}`
    if (gl.hasImage(id)) gl.removeImage(id)
    gl.addImage(id, icon(severity, c[severity], c.signEdge), { pixelRatio: 2 })
  }
  for (const id of ['route', 'closure-lines', 'closure-points']) {
    gl.addSource(id, { type: 'geojson', data: empty })
  }

  const chosen: ExpressionSpecification = ['==', ['get', 'chosen'], true]
  const other: ExpressionSpecification = ['==', ['get', 'chosen'], false]
  const round = { 'line-cap': 'round', 'line-join': 'round' } as const
  const color: ExpressionSpecification = [
    'match', ['get', 'severity'], 'closed', c.closed, 'partial', c.partial, c.info,
  ]
  const lines: LayerSpecification[] = [
    { id: 'route-other-edge', type: 'line', source: 'route', filter: other, layout: round, paint: { 'line-color': c.otherRouteEdge, 'line-width': wide(5, 12) } },
    { id: 'route-other', type: 'line', source: 'route', filter: other, layout: round, paint: { 'line-color': c.otherRoute, 'line-width': wide(3, 8) } },
    { id: 'route-edge', type: 'line', source: 'route', filter: chosen, layout: round, paint: { 'line-color': c.routeEdge, 'line-width': wide(7, 15) } },
    { id: 'route', type: 'line', source: 'route', filter: chosen, layout: round, paint: { 'line-color': c.route, 'line-width': wide(4.5, 10) } },
    { id: 'closure-lines', type: 'line', source: 'closure-lines', minzoom: 8, layout: { 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': wide(2, 6), 'line-dasharray': [1.5, 0.8] } },
  ]
  const firstLabel = gl.getStyle().layers.find((layer) => layer.type === 'symbol')?.id
  for (const layer of lines) gl.addLayer(layer, firstLabel)
  gl.addLayer({
    id: 'closure-points',
    type: 'symbol',
    source: 'closure-points',
    layout: {
      'icon-image': ['concat', 'closure-', ['get', 'severity']],
      'icon-size': ['interpolate', ['linear'], ['zoom'], 5, 0.5, 11, 0.85, 15, 1.1],
      'icon-padding': 0,
      // Where icons collide, the closed road is the one that stays.
      'symbol-sort-key': ['match', ['get', 'severity'], 'closed', 0, 'partial', 1, 2],
    },
  })
}

function drawRoutes(gl: GlMap) {
  // Read the signals before looking for the source: before the style loads there is no source, and an
  // effect that reads nothing never runs again.
  const chosen = routeIndex.value
  const features = routeLines.value.map((coordinates, index) => ({
    type: 'Feature' as const,
    properties: { index, chosen: index === chosen },
    geometry: { type: 'LineString' as const, coordinates },
  }))
  gl.getSource<GeoJSONSource>('route')?.setData({ type: 'FeatureCollection', features })
}

function drawClosures(gl: GlMap) {
  const visible = shown.value
  const open = selectedClosureId.value
  const features = (closureFile.value?.features ?? []).filter(
    ({ properties: p }) => visible[p.severity] || p.id === open,
  )
  const slim = features.map((f) => ({
    ...f,
    id: undefined,
    properties: { id: f.properties.id, severity: f.properties.severity },
  }))
  gl.getSource<GeoJSONSource>('closure-lines')?.setData({
    type: 'FeatureCollection',
    features: slim.filter((f) => f.geometry.type !== 'Point'),
  })
  gl.getSource<GeoJSONSource>('closure-points')?.setData({
    type: 'FeatureCollection',
    features: slim.map((f) => ({ ...f, geometry: { type: 'Point', coordinates: anchorOf(f.geometry) } })),
  })
}

/** The server's style holds the marker layers, hidden until someone asks for them. */
function showMarkers(gl: GlMap) {
  const visible = shownMarkers.value
  for (const { id, layer } of markers) {
    if (gl.getLayer(layer)) gl.setLayoutProperty(layer, 'visibility', visible[id] ? 'visible' : 'none')
  }
  if (!markers.some(({ id }) => visible[id])) placesFailed.value = false
}

function pin(kind: string, text = ''): HTMLElement {
  const element = document.createElement('div')
  element.className = `pin ${kind}`
  element.textContent = text
  return element
}

function syncMarkers(gl: GlMap) {
  let markers: Marker[] = []
  effect(() => {
    for (const marker of markers) marker.remove()
    markers = []
    if (view.value === 'explore') {
      const place = selected.value
      if (place) {
        markers.push(new Marker({ element: pin('place'), anchor: 'bottom' }).setLngLat([place.lon, place.lat]).addTo(gl))
      }
      return
    }
    stops.value.forEach(({ key, place }, index, all) => {
      if (!place) return
      const kind = index === 0 ? 'start' : index === all.length - 1 ? 'end' : 'stop'
      const marker = new Marker({ element: pin(kind, kind === 'stop' ? String(index) : ''), draggable: true })
        .setLngLat([place.lon, place.lat])
        .addTo(gl)
      marker.on('dragend', () => {
        const { lat, lng } = marker.getLngLat()
        void pickPoint(lat, lng, key)
      })
      markers.push(marker)
    })
  })
}

const HIT = ['closure-points', ...markers.map(({ layer }) => layer), 'closure-lines', 'route-other']

function hit(gl: GlMap, { x, y }: { x: number; y: number }) {
  const layers = HIT.filter((id) => gl.getLayer(id))
  const found = gl.queryRenderedFeatures([[x - 7, y - 7], [x + 7, y + 7]], { layers })
  return layers.map((id) => found.find((f) => f.layer.id === id)).find(Boolean)
}

export function startMap(container: HTMLElement) {
  let gl: GlMap
  try {
    gl = new GlMap({
      container,
      style: blankStyle(),
      bounds: START,
      fitBoundsOptions: { padding: padding() },
      maxBounds: LIMITS,
      minZoom: 3,
      maxZoom: 19,
      attributionControl: false,
    })
  } catch {
    mapStatus.value = 'failed'
    return
  }
  map = gl
  gl.getCanvas().setAttribute('aria-label', t().map)

  gl.on('style.load', () => {
    addOwnLayers(gl)
    untracked(() => {
      drawRoutes(gl)
      drawClosures(gl)
      showMarkers(gl)
    })
  })
  // The style can load while its tiles don't, for example before the server has built its map.
  gl.on('error', (event) => {
    if ('sourceId' in event && event.sourceId === 'basemap') mapStatus.value = 'no-basemap'
    if ('sourceId' in event && event.sourceId === 'places') placesFailed.value = true
  })
  gl.on('sourcedata', (event) => {
    if (event.sourceId === 'basemap' && event.tile) mapStatus.value = 'ready'
    if (event.sourceId === 'places' && event.tile) placesFailed.value = false
  })
  gl.on('rotate', () => (bearing.value = gl.getBearing()))

  // A double click zooms. Wait to see whether a second click comes before placing a point.
  let pending: ReturnType<typeof setTimeout> | undefined
  gl.on('dblclick', () => clearTimeout(pending))
  gl.on('click', (event) => {
    clearTimeout(pending)
    const feature = hit(gl, event.point)
    if (feature?.layer.id === 'route-other') {
      routeIndex.value = Number(feature.properties.index)
    } else if (feature?.source === 'places' && feature.geometry.type === 'Point') {
      const { name, address = '', kind, plugs, power_kw, park_ride } = feature.properties
      const category = markers.find(({ id }) => id === kind)?.single[lang.peek()] ?? ''
      const note = [plugs, power_kw && t().upTo(power_kw), park_ride && t().parkRide].filter(Boolean).join(', ')
      const [lon, lat] = feature.geometry.coordinates as [number, number]
      pickPlace({ name: name ?? category, label: [name && category, address].filter(Boolean).join(', '), ...(note && { note }), lat, lon })
    } else if (feature) {
      selectedClosureId.value = String(feature.properties.id)
    } else {
      pending = setTimeout(() => {
        selectedClosureId.value = null
        void pickPoint(event.lngLat.lat, event.lngLat.lng)
      }, 260)
    }
  })
  gl.on('mousemove', (event) => {
    const placing = view.peek() === 'directions' && activeStop.peek() !== null
    gl.getCanvas().style.cursor = hit(gl, event.point) ? 'pointer' : placing ? 'crosshair' : ''
  })

  syncMarkers(gl)
  effect(() => drawRoutes(gl))
  effect(() => drawClosures(gl))
  effect(() => showMarkers(gl))

  // Frame the trip once its route arrives, but don't move the map when only the chosen route changes.
  effect(() => {
    const lines = routeLines.value
    if (lines.length) afterRender(() => showBounds(boundsOf(lines.flat())))
  })

  let latest = 0
  effect(() => {
    const request = ++latest
    loadStyle(styleName.value, lang.value).then(
      (style) => {
        if (request !== latest) return
        gl.setStyle(style, { diff: false })
        mapStatus.value = 'ready'
      },
      () => {
        if (request !== latest) return
        // Routes and closures are still useful on a plain background.
        gl.setStyle(untracked(blankStyle), { diff: false })
        mapStatus.value = 'no-basemap'
      },
    )
  })
}

export function showClosure(id: string) {
  const closure = closureFile.peek()?.features.find((f) => f.properties.id === id)
  if (!closure) return
  selectedClosureId.value = id
  afterRender(() => showBounds(boundsOf(positionsOf(closure.geometry)), 14))
}
