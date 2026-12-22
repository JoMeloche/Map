import { describe, expect, it } from 'vitest'
import { anchorOf, boundsOf, decodePolyline } from '../src/geo'

describe('decodePolyline', () => {
  it('reads the published example at precision 5', () => {
    expect(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@', 5)).toEqual([
      [-120.2, 38.5],
      [-120.95, 40.7],
      [-126.453, 43.252],
    ])
  })

  it('uses precision 6 by default, as the API does', () => {
    expect(decodePolyline('_p~iF~ps|U')[0]).toEqual([-12.02, 3.85])
  })

  it('gives no points for an empty line', () => {
    expect(decodePolyline('')).toEqual([])
    expect(boundsOf([])).toBeNull()
  })
})

describe('anchorOf', () => {
  it('finds the middle by length, not by number of points', () => {
    const [lon, lat] = anchorOf({ type: 'LineString', coordinates: [[0, 0], [1, 0], [10, 0]] })
    expect(lon).toBeCloseTo(5)
    expect(lat).toBeCloseTo(0)
  })

  it('uses the longest part of a split closure', () => {
    const at = anchorOf({ type: 'MultiLineString', coordinates: [[[0, 0], [1, 0]], [[20, 0], [30, 0]]] })
    expect(at[0]).toBeCloseTo(25)
  })

  it('copes with a line whose points are all the same', () => {
    expect(anchorOf({ type: 'LineString', coordinates: [[3, 4], [3, 4]] })).toEqual([3, 4])
  })
})
