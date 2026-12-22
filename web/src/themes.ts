import list from '../../themes/themes.json'

export type Theme = (typeof list.themes)[number]
export type Colors = Theme['light']['colors']
export type MarkerKind = keyof Colors['markers']

export const themes = list.themes
export type Marker = Omit<(typeof list.markers)[number], 'id'> & { id: MarkerKind }

export const markerGroups = list.markerGroups
export const markers = list.markers as Marker[]

/** An id this version doesn't know, saved by another version, falls back to the classic look. */
export const themeById = (id: string): Theme => themes.find((theme) => theme.id === id) ?? themes[0]!

/** Gives the style sheet the theme's colours: `onAccent` becomes `--on-accent`. */
export function cssVariables(theme: Theme, colors: Colors): Record<string, string> {
  const variables: Record<string, string> = { '--radius': `${theme.cornerRadius}px` }
  for (const [name, value] of Object.entries(colors)) {
    if (typeof value === 'string') variables[`--${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`] = value
  }
  return variables
}
