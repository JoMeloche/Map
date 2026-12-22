import { useState } from 'preact/hooks'
import { formatDistance, formatDuration, formatTime, instructionOf, turnOf } from '../format'
import { locale, t } from '../i18n'
import { showClosure, showPoint } from '../map'
import {
  MAX_STOPS,
  activeStop,
  addStop,
  avoid,
  closeDirections,
  closureById,
  costing,
  removeStop,
  retryRoute,
  reverseStops,
  routeIndex,
  routing,
  setStop,
  stops,
} from '../state'
import type { Costing, Route } from '../types'
import { MissingSources } from './Cards'
import { Icon, SeverityMark, TurnIcon } from './icons'
import { PlaceField } from './PlaceField'

export function TripForm() {
  const all = stops.value
  const empty = all.some((s) => !s.place)
  const [optionsOpen, setOptionsOpen] = useState(Object.values(avoid.value).some(Boolean))
  return (
    <section class="trip" aria-label={t().directions}>
      <header>
        <button type="button" class="quiet" aria-label={t().back} onClick={closeDirections}>
          <Icon name="back" />
        </button>
        <div class="modes" role="group">
          {(['auto', 'bicycle', 'pedestrian'] satisfies Costing[]).map((mode) => (
            <button
              key={mode}
              type="button"
              aria-pressed={costing.value === mode}
              onClick={() => (costing.value = mode)}
            >
              <Icon name={mode} />
              {t()[mode]}
            </button>
          ))}
        </div>
      </header>
      <ol class="stops">
        {all.map(({ key, place }, index) => {
          const kind = index === 0 ? 'start' : index === all.length - 1 ? 'end' : 'stop'
          return (
            <li key={key} class={kind}>
              <span class="dot" aria-hidden="true">{kind === 'stop' && index}</span>
              <PlaceField
                label={kind === 'start' ? t().from : kind === 'end' ? t().to : `${t().stop} ${index}`}
                place={place}
                autoFocus={activeStop.value === key}
                onFocus={() => (activeStop.value = key)}
                onPick={(p) => setStop(key, p)}
                onClear={() => setStop(key, null)}
              />
              {kind === 'stop' && (
                <button type="button" class="quiet" aria-label={`${t().removeStop} ${index}`} onClick={() => removeStop(key)}>
                  <Icon name="minus" />
                </button>
              )}
            </li>
          )
        })}
      </ol>
      <div class="tools">
        <button type="button" class="text" onClick={reverseStops}>
          <Icon name="swap" />
          {t().swap}
        </button>
        {all.length < MAX_STOPS && !empty && (
          <button type="button" class="text" onClick={addStop}>
            <Icon name="plus" />
            {t().addStop}
          </button>
        )}
        {costing.value === 'auto' && (
          <button type="button" class="text" aria-expanded={optionsOpen} onClick={() => setOptionsOpen(!optionsOpen)}>
            {t().options}
          </button>
        )}
      </div>
      {costing.value === 'auto' && optionsOpen && (
        <div class="chips" role="group" aria-label={t().avoid}>
          <span>{t().avoid}</span>
          {(['tolls', 'highways', 'ferries'] as const).map((what) => (
            <button
              key={what}
              type="button"
              aria-pressed={avoid.value[what]}
              onClick={() => (avoid.value = { ...avoid.value, [what]: !avoid.value[what] })}
            >
              {t()[what]}
            </button>
          ))}
        </div>
      )}
      {empty && <p class="hint">{t().pickHint}</p>}
    </section>
  )
}

function ClosureLinks({ ids }: { ids: string[] }) {
  const known = ids.map((id) => closureById.value.get(id)).filter((c) => c !== undefined)
  if (!known.length) return null
  return (
    <ul>
      {known.map(({ properties: p }) => (
        <li key={p.id}>
          <button type="button" class="link" onClick={() => showClosure(p.id)}>
            {[p.road, p.title].filter(Boolean).join(': ')}
          </button>
        </li>
      ))}
    </ul>
  )
}

function summaryOf(route: Route): string {
  return [...new Set(route.legs.map((leg) => leg.summary).filter(Boolean))].join(', ')
}

export function TripResult() {
  const state = routing.value
  if (state.status === 'idle') return null
  if (state.status === 'loading') return <p class="message" role="status">{t().finding}</p>
  if (state.status === 'error') {
    return (
      <div class="message" role="alert">
        <p>{t().errors[state.code]}</p>
        <button type="button" class="text" onClick={retryRoute}>{t().retry}</button>
      </div>
    )
  }

  const { routes, closures } = state.response
  const chosen = Math.min(routeIndex.value, routes.length - 1)
  const route = routes[chosen]!
  const arrival = new Date(state.at.getTime() + route.duration * 1000)
  return (
    <section class="result" aria-label={t().directions}>
      <div class="routes" role="group">
        {routes.map((r, index) => (
          <button key={index} type="button" aria-pressed={index === chosen} onClick={() => (routeIndex.value = index)}>
            <strong>{formatDuration(r.duration)}</strong>
            <span>{formatDistance(r.distance, locale())}</span>
            {routes.length > 1 && <small>{index === 0 ? t().recommended : t().alternative(index)}</small>}
          </button>
        ))}
      </div>
      <p class="arrival">
        {t().arrive(formatTime(arrival, locale()))}
        <small>{t().estimate}</small>
      </p>
      {summaryOf(route) && <p class="via">{t().via(summaryOf(route))}</p>}

      {costing.value === 'auto' && closures && chosen === 0 && closures.remaining.length > 0 && (
        <div class="notice closed" role="alert">
          <SeverityMark severity="closed" />
          <div>
            <strong>{t().remaining(closures.remaining.length)}</strong>
            <p>{t().remainingHelp}</p>
            <ClosureLinks ids={closures.remaining} />
          </div>
        </div>
      )}
      {costing.value === 'auto' && closures && chosen === 0 && closures.avoided.length > 0 && (
        <details class="notice">
          <summary>{t().avoided(closures.avoided.length)}</summary>
          <ClosureLinks ids={closures.avoided} />
        </details>
      )}
      {costing.value === 'auto' && chosen > 0 && <p class="notice">{t().alternativeUnchecked}</p>}
      {costing.value === 'auto' && <MissingSources />}

      <h2>{t().steps}</h2>
      <ol class="steps">
        {route.legs.flatMap((leg, legIndex) =>
          leg.steps.map((step, index) => (
            <li key={`${legIndex}-${index}`}>
              <button type="button" onClick={() => showPoint(...step.maneuver.location, 16)}>
                <TurnIcon turn={turnOf(step)} />
                <span>{instructionOf(step, t())}</span>
                {step.distance > 0 && <small>{formatDistance(step.distance, locale())}</small>}
              </button>
            </li>
          )),
        )}
      </ol>
    </section>
  )
}
