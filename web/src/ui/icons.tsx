import type { Turn } from '../format'

const paths = {
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14m5 12 4 4',
  close: 'M6 6l12 12M18 6 6 18',
  back: 'M19 12H5m6-6-6 6 6 6',
  swap: 'M8 20V5M4 9l4-4 4 4M16 4v15m-4-4 4 4 4-4',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18m0 8v5m0-8.5v.1',
  directions: 'M7 20v-8a4 4 0 0 1 4-4h8m-4-4 4 4-4 4',
  palette: 'M12 3a9 9 0 1 0 0 18c1.500 0 2-1 1.600-2.200-.6-1.800.4-3.300 2.400-3.300H18a3 3 0 0 0 3-3C21 7 17 3 12 3M7.500 11.500v.1M10.500 7.500v.1M15 7.700v.1',
  north: 'M12 3l5 17-5-4-5 4z',
  auto: 'M5 17v2m14-2v2M4 12l2-6h12l2 6v5H4zm0 0h16M7.5 14.5v.1m9-.1v.1',
  bicycle: 'M6 12a4 4 0 1 0 0 8 4 4 0 0 0 0-8m12 0a4 4 0 1 0 0 8 4 4 0 0 0 0-8M6 16l4-7h6l2 7m-8-7 3 7 3-7m-7-3h3m4 0h-2l1 3',
  pedestrian: 'M13 3.5v.1M9 21l2.5-6L10 12l1-5 3 3 3 1m-7-4-3 2-1 3m5.500 0 2.500 3 1 5',
} as const

const turns: Record<Turn, string> = {
  depart: 'M12 20V6m-6 6 6-6 6 6',
  arrive: 'M12 21s-6-6-6-11a6 6 0 0 1 12 0c0 5-6 11-6 11m0-13v.1',
  straight: 'M12 20V5m-5 5 5-5 5 5',
  left: 'M17 20v-7a4 4 0 0 0-4-4H5m4-4L5 9l4 4',
  right: 'M7 20v-7a4 4 0 0 1 4-4h8m-4-4 4 4-4 4',
  'slight-left': 'M15 20v-7L7 5m0 6V5h6',
  'slight-right': 'M9 20v-7l8-8m0 6V5h-6',
  'sharp-left': 'M17 20V5L7 15m0-6v6h6',
  'sharp-right': 'M7 20V5l10 10m0-6v6h-6',
  uturn: 'M17 20V9a5 5 0 0 0-10 0v7m-4-4 4 4 4-4',
  roundabout: 'M12 21v-5m0 0a4.500 4.500 0 1 1 3.200-1.300M16 11l4-4m-4.500 0H20v4.500',
}

function Svg({ d }: { d: string }) {
  return (
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}

export const Icon = ({ name }: { name: keyof typeof paths }) => <Svg d={paths[name]} />
export const TurnIcon = ({ turn }: { turn: Turn }) => <Svg d={turns[turn]} />

export function SeverityMark({ severity }: { severity: 'closed' | 'partial' | 'info' }) {
  return (
    <svg class={`mark ${severity}`} viewBox="0 0 24 24" aria-hidden="true">
      {severity === 'partial' ? <path d="M12 2 22 12 12 22 2 12z" /> : <circle cx="12" cy="12" r={severity === 'closed' ? 10 : 8} />}
      <path class="sign" d={{ closed: 'M7 12h10', partial: 'M12 7v6m0 3.500v.1', info: 'M12 8v.1m0 3v5' }[severity]} />
    </svg>
  )
}
