// A stand-in for the real server, so the web map can be worked on alone: node mock/server.mjs
// It answers with made-up data in the shapes that docs/api.md describes, and draws no background map.
import { createServer } from 'node:http'
import list from '../../themes/themes.json' with { type: 'json' }

const PORT = Number(process.env.PORT ?? 8080)
const ago = (hours) => new Date(Date.now() - hours * 3_600_000).toISOString()

function encode(points) {
  let out = ''
  let last = [0, 0]
  const put = (value) => {
    let v = value < 0 ? ~(value << 1) : value << 1
    while (v >= 0x20) {
      out += String.fromCharCode((0x20 | (v & 0x1f)) + 63)
      v >>= 5
    }
    out += String.fromCharCode(v + 63)
  }
  for (const [lon, lat] of points) {
    const now = [Math.round(lat * 1e6), Math.round(lon * 1e6)]
    put(now[0] - last[0])
    put(now[1] - last[1])
    last = now
  }
  return out
}

const places = [
  ['Union Station', '65 Front Street West, Toronto, Ontario', -79.3806, 43.6453],
  ['Gare Centrale', '895 Rue De La Gauchetière Ouest, Montréal, Québec', -73.5665, 45.5001],
  ['Parliament Hill', 'Wellington Street, Ottawa, Ontario', -75.6998, 45.4236],
  ['Château Frontenac', '1 Rue des Carrières, Québec, Québec', -71.2049, 46.812],
  ['Kingston City Hall', '216 Ontario Street, Kingston, Ontario', -76.4806, 44.2298],
]
const feature = ([name, label, lon, lat], id) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [lon, lat] },
  properties: { id: `N${id}`, name, label, kind: 'place' },
})
const collection = (features) => ({ type: 'FeatureCollection', features })

const closure = (id, severity, cause, road, geometry, title, description, more = {}) => ({
  type: 'Feature',
  id,
  geometry,
  properties: {
    id, source: id.split(':')[0], severity, cause, road, direction: 'both', title, description,
    starts_at: ago(200), ends_at: ago(-900), updated_at: ago(3), ...more,
  },
})
const line = (...coordinates) => ({ type: 'LineString', coordinates })
const point = (...coordinates) => ({ type: 'Point', coordinates })
const closures = {
  ...collection([
    closure('ontario511:1', 'closed', 'incident', 'Highway 401', line([-76.62, 44.29], [-76.55, 44.295], [-76.47, 44.3]), 'Sample: all lanes closed after a collision', 'Eastbound traffic leaves at exit 611.', { direction: 'E', ends_at: null }),
    closure('quebec511:2', 'partial', 'construction', 'A-25', line([-73.52, 45.59], [-73.51, 45.58]), 'Exemple : réfection de structures', '1 voie sur 3 fermée en tout temps'),
    closure('montreal:3', 'closed', 'construction', 'Rue Sainte-Catherine', line([-73.572, 45.501], [-73.566, 45.505]), 'Exemple : rue fermée', 'Accès local seulement'),
    closure('toronto:4', 'info', 'event', 'Queens Quay', point(-79.378, 43.641), 'Sample: event nearby', 'Expect crowds.', { road: null, direction: 'unknown', updated_at: null }),
  ]),
  updated_at: ago(0.05),
  sources: [
    ['ontario511', 'Ontario 511', 'Ontario Ministry of Transportation', 'https://511on.ca', 'ok'],
    ['quebec511', 'Québec 511', 'Ministère des Transports et de la Mobilité durable, CC-BY 4.0', 'https://www.quebec511.info', 'ok'],
    ['montreal', 'Ville de Montréal', 'Ville de Montréal, CC-BY 4.0', 'https://donnees.montreal.ca', 'stale'],
    ['toronto', 'City of Toronto', 'Open Government Licence – Toronto', 'https://open.toronto.ca', 'disabled'],
  ].map(([id, name, attribution, url, status]) => ({ id, name, attribution, url, status, updated_at: status === 'disabled' ? null : ago(status === 'stale' ? 30 : 0.05) })),
}

function route({ locations, language, alternates = 0, costing = 'auto' }) {
  const fr = language?.startsWith('fr')
  const speed = { auto: 25, bicycle: 5, pedestrian: 1.4 }[costing]
  const build = (bend) => {
    const points = []
    const legs = locations.slice(1).map((b, i) => {
      const a = locations[i]
      const steps = []
      for (let k = 0; k <= 40; k++) {
        const s = k / 40
        const wave = Math.sin(s * Math.PI) * bend + Math.sin(s * 19) * 0.02 * Math.hypot(b.lon - a.lon, b.lat - a.lat)
        points.push([a.lon + (b.lon - a.lon) * s, a.lat + (b.lat - a.lat) * s - wave])
      }
      const distance = Math.hypot((b.lon - a.lon) * 78_000, (b.lat - a.lat) * 111_000) * (1.12 + Math.abs(bend) / 8)
      const step = (type, modifier, instruction, share, at) =>
        steps.push({ distance: distance * share, duration: (distance * share) / speed, name: '', maneuver: { type, modifier, instruction, location: at } })
      step('depart', undefined, fr ? 'Partez vers l’est sur la rue Front Ouest.' : 'Drive east on Front Street West.', 0.01, [a.lon, a.lat])
      step('turn', 'right', fr ? 'Tournez à droite sur la rue Bay.' : 'Turn right onto Bay Street.', 0.02, points.at(-39))
      step('on ramp', 'slight right', fr ? 'Prenez la bretelle vers la 401 Est.' : 'Take the ramp onto 401 East.', 0.9, points.at(-36))
      step('turn', 'left', undefined, 0.07, points.at(-4))
      steps.at(-1).name = 'Rue Peel'
      step('arrive', undefined, fr ? 'Vous êtes arrivé à destination.' : 'You have arrived at your destination.', 0, [b.lon, b.lat])
      return { distance, duration: distance / speed, summary: bend > 0.3 ? 'Highway 7' : 'Highway 401', steps }
    })
    const sum = (key) => legs.reduce((total, leg) => total + leg[key], 0)
    return { distance: sum('distance'), duration: sum('duration'), geometry: encode(points), legs }
  }
  return {
    code: 'Ok',
    routes: [0.12, 0.45, -0.3].slice(0, 1 + alternates).map(build),
    waypoints: [],
    closures: { avoided: ['ontario511:1'], remaining: ['montreal:3'], updated_at: ago(0.05) },
  }
}

const shops = [['gas', 'Sample Gas', -79.3835, 43.6475], ['grocery', 'Sample Grocer', -79.379, 43.648], ['fast_food', 'Sample Burgers', -79.3775, 43.6462], ['restaurant', 'Sample Bistro', -79.3822, 43.6438], ['ev_charging', 'Sample Chargers', -79.384, 43.6445, { plugs: 'CCS, CHAdeMO', power_kw: 150 }], ['parking', 'Sample Parking', -79.3765, 43.6445, { park_ride: true }]]

const style = (colors) => ({
  version: 8,
  glyphs: '/map/fonts/{fontstack}/{range}.pbf',
  sources: {
    places: { type: 'geojson', data: collection(shops.map(([kind, name, lon, lat, more]) => ({ type: 'Feature', geometry: point(lon, lat), properties: { kind, name, address: '1 Sample Street', ...more } }))) },
  },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': colors.land } },
    ...list.markers.map(({ id, layer }) => ({
      id: layer, type: 'circle', source: 'places', minzoom: 10, filter: ['==', ['get', 'kind'], id], layout: { visibility: 'none' },
      paint: { 'circle-radius': 9, 'circle-color': colors.markers[id], 'circle-stroke-color': colors.markerSign, 'circle-stroke-width': 2 },
    })),
  ],
})

const fold = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

createServer(async (req, res) => {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}
  const send = (status, value) => {
    res.writeHead(status, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(value))
  }
  const path = `${req.method} ${req.url.split('?')[0]}`
  if (path === 'GET /api/health') return send(200, { status: 'ok', parts: { routing: 'ok', search: 'ok', basemap: 'ok', places: 'ok', closures: 'ok' } })
  if (path === 'GET /api/closures') return send(200, closures)
  if (path === 'POST /api/search') return send(200, collection(places.map(feature).filter((f) => fold(`${f.properties.name} ${f.properties.label}`).includes(fold(body.q)))))
  if (path === 'POST /api/reverse') return send(200, collection([feature(['Sample address', '123 Sample Street, Ontario', body.lon, body.lat], 0)]))
  if (path === 'POST /api/route') {
    if (body.locations.some((l) => l.lat < 41 || l.lon < -96)) return send(400, { error: { code: 'outside_region', message: 'Outside the region' } })
    return send(200, route(body))
  }
  const wanted = list.themes.flatMap((theme) => [theme.light, theme.dark]).find((s) => path === `GET /map/style/${s.style}.json`)
  if (wanted) return send(200, style(wanted.colors))
  send(404, { error: { code: 'not_found', message: 'Not found' } })
}).listen(PORT, () => console.log(`Mock server on http://localhost:${PORT}`))
