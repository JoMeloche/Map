import { afterEach, describe, expect, it, vi } from 'vitest'
import { closures, reverse, routeRequest, search } from '../src/api'

const calls = () => vi.mocked(fetch).mock.calls as [string, RequestInit][]
const answer = (status: number, body: unknown) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })))

afterEach(() => vi.unstubAllGlobals())

describe('requests', () => {
  it('keeps positions and search text out of the URL', async () => {
    answer(200, { type: 'FeatureCollection', features: [] })
    await search('gare centrale', { lat: 45.50123, lon: -73.56789 }, 'fr', new AbortController().signal)
    await reverse(45.50123, -73.56789, 'fr')
    expect(calls().map(([url]) => url)).toEqual(['/api/search', '/api/reverse'])
  })

  it('rounds the position used to favour nearby results', async () => {
    answer(200, { type: 'FeatureCollection', features: [] })
    await search('gare', { lat: 45.50723, lon: -73.56789 }, 'fr', new AbortController().signal)
    expect(JSON.parse(calls()[0]![1].body as string)).toMatchObject({ lat: 45.51, lon: -73.57 })
  })

  it('passes on the server’s error code', async () => {
    answer(400, { error: { code: 'outside_region', message: 'No' } })
    await expect(closures()).rejects.toMatchObject({ code: 'outside_region' })
  })

  it('reports an unreadable error as a server problem', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>', { status: 502 })))
    await expect(closures()).rejects.toMatchObject({ code: 'upstream_unavailable' })
  })
})

describe('routeRequest', () => {
  const none = { tolls: false, highways: false, ferries: false }
  const [a, b, c] = [{ lat: 1, lon: 2 }, { lat: 3, lon: 4 }, { lat: 5, lon: 6 }]

  it('asks for alternatives only between two points', () => {
    expect(routeRequest([a!, b!], 'auto', none, 'en').alternates).toBe(2)
    expect(routeRequest([a!, b!, c!], 'auto', none, 'en').alternates).toBe(0)
  })

  it('sends only coordinates, not place names', () => {
    const named = { ...a!, name: 'Home', label: '1 Main Street' }
    expect(JSON.stringify(routeRequest([named, b!], 'auto', none, 'en'))).not.toContain('Home')
  })
})
