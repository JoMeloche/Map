import { expect, test } from 'vitest'
import { cssVariables, markerGroups, markers, themeById, themes } from '../src/themes'

const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y) as [number, number]
  return (high + 0.05) / (low + 0.05)
}

test.each(themes.flatMap((theme) => [theme.light, theme.dark]).map((v) => [v.style, v.colors] as const))(
  '%s is readable',
  (_, c) => {
    for (const [text, back] of [[c.ink, c.panel], [c.muted, c.panel], [c.accent, c.panel], [c.onAccent, c.accent], [c.ink, c.closedSoft]] as const) {
      expect(contrast(text, back)).toBeGreaterThanOrEqual(4.5)
    }
    for (const [mark, back] of [[c.route, c.land], [c.closed, c.panel], [c.partial, c.panel], [c.info, c.panel]] as const) {
      expect(contrast(mark, back)).toBeGreaterThanOrEqual(3)
    }
    for (const color of Object.values(c.markers)) expect(contrast(color, c.markerSign)).toBeGreaterThanOrEqual(4.5)
  },
)

test('an unknown theme falls back to the classic look', () => {
  expect(themeById('from-the-future').id).toBe('classic')
})

test('every marker has a group and a colour in every theme', () => {
  const groups = markerGroups.map(({ id }) => id)
  for (const { id, group } of markers) {
    expect(groups).toContain(group)
    for (const theme of themes) for (const mode of ['light', 'dark'] as const) expect(theme[mode].colors.markers[id]).toMatch(/^#[0-9a-f]{6}$/)
  }
})

test('names the style sheet variables', () => {
  const theme = themeById('circuit')
  expect(cssVariables(theme, theme.dark.colors)).toMatchObject({ '--on-accent': theme.dark.colors.onAccent, '--radius': '4px' })
})
