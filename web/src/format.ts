import type { RouteStep } from './types'

type Locale = string

export function formatDistance(meters: number, locale: Locale): string {
  const unit = (value: number, unit: string, digits = 0) =>
    new Intl.NumberFormat(locale, { style: 'unit', unit, maximumFractionDigits: digits }).format(value)
  if (meters < 950) return unit(Math.max(10, Math.round(meters / 10) * 10), 'meter')
  return unit(meters / 1000, 'kilometer', meters < 9950 ? 1 : 0)
}

export function formatDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60))
  if (minutes < 60) return `${minutes} min`
  const rest = minutes % 60
  return `${Math.floor(minutes / 60)} h${rest ? ` ${String(rest).padStart(2, '0')}` : ''}`
}

export function formatTime(date: Date, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(date)
}

export function formatDate(iso: string, locale: Locale, now = new Date()): string {
  const date = new Date(iso)
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    ...(date.getFullYear() !== now.getFullYear() && { year: 'numeric' }),
  }).format(date)
}

export function formatAge(iso: string, locale: Locale, now = new Date()): string {
  const minutes = Math.round((new Date(iso).getTime() - now.getTime()) / 60_000)
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  if (Math.abs(minutes) < 60) return relative.format(Math.min(0, minutes), 'minute')
  if (Math.abs(minutes) < 60 * 24) return relative.format(Math.round(minutes / 60), 'hour')
  return relative.format(Math.round(minutes / 60 / 24), 'day')
}

interface TurnText {
  turn: Record<'depart' | 'arrive' | 'left' | 'right' | 'straight' | 'uturn' | 'roundabout', string>
  onto: (instruction: string, road: string) => string
}

export type Turn =
  | 'depart' | 'arrive' | 'roundabout' | 'uturn' | 'straight'
  | 'left' | 'slight-left' | 'sharp-left'
  | 'right' | 'slight-right' | 'sharp-right'

export function turnOf({ maneuver: { type, modifier = '' } }: RouteStep): Turn {
  if (type === 'depart' || type === 'arrive') return type
  if (/roundabout|rotary/.test(type)) return 'roundabout'
  if (modifier === 'uturn') return 'uturn'
  return /^((slight|sharp) )?(left|right)$/.test(modifier) ? (modifier.replace(' ', '-') as Turn) : 'straight'
}

export function instructionOf(step: RouteStep, text: TurnText): string {
  if (step.maneuver.instruction) return step.maneuver.instruction
  const turn = turnOf(step).replace(/^(slight|sharp)-/, '') as keyof TurnText['turn']
  const road = step.name || step.ref
  return road && turn !== 'arrive' ? text.onto(text.turn[turn], road) : text.turn[turn]
}
