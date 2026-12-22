import { describe, expect, it } from 'vitest'
import { formatAge, formatDistance, formatDuration, instructionOf, turnOf } from '../src/format'
import type { RouteStep } from '../src/types'

const step = (type: string, modifier?: string, more: Partial<RouteStep> = {}): RouteStep => ({
  distance: 1,
  duration: 1,
  maneuver: { type, modifier, location: [0, 0] },
  ...more,
})
const text = {
  turn: { depart: 'Start', arrive: 'Arrive', left: 'Left', right: 'Right', straight: 'Continue', uturn: 'U-turn', roundabout: 'Roundabout' },
  onto: (a: string, b: string) => `${a} onto ${b}`,
}

describe('distances and durations', () => {
  it('moves from metres to kilometres', () => {
    expect(formatDistance(3, 'en-CA')).toBe('10 m')
    expect(formatDistance(948, 'en-CA')).toBe('950 m')
    expect(formatDistance(1540, 'en-CA')).toBe('1.5 km')
    expect(formatDistance(541_000, 'en-CA')).toBe('541 km')
  })

  it('carries minutes into hours', () => {
    expect(formatDuration(10)).toBe('1 min')
    expect(formatDuration(3599)).toBe('1 h')
    expect(formatDuration(19_800)).toBe('5 h 30')
    expect(formatDuration(3900)).toBe('1 h 05')
  })

  it('never says a closure was updated in the future', () => {
    const now = new Date('2026-12-22T12:00:00Z')
    expect(formatAge('2026-12-22T12:05:00Z', 'en-CA', now)).toBe('this minute')
    expect(formatAge('2026-12-22T09:00:00Z', 'en-CA', now)).toBe('3 hours ago')
  })
})

describe('turns', () => {
  it('picks an arrow', () => {
    expect(turnOf(step('turn', 'sharp left'))).toBe('sharp-left')
    expect(turnOf(step('exit roundabout', 'right'))).toBe('roundabout')
    expect(turnOf(step('continue', 'uturn'))).toBe('uturn')
    expect(turnOf(step('new name'))).toBe('straight')
  })

  it('writes an instruction only when the server gave none', () => {
    expect(instructionOf(step('turn', 'slight left', { name: 'Rue Peel' }), text)).toBe('Left onto Rue Peel')
    const given = step('turn', 'left')
    given.maneuver.instruction = 'Bear left.'
    expect(instructionOf(given, text)).toBe('Bear left.')
  })
})
