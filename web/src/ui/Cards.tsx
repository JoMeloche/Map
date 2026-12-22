import { useEffect, useRef } from 'preact/hooks'
import { formatAge, formatDate } from '../format'
import { locale, t } from '../i18n'
import { aboutOpen, closureFile, missingSources, openDirections, selected, selectPlace, selectedClosure, selectedClosureId, shown, theme } from '../state'
import type { Severity } from '../types'
import { Icon, SeverityMark } from './icons'

export function PlaceCard() {
  const place = selected.value
  if (!place) return null
  return (
    <section class="card" aria-label={place.name}>
      <header>
        <h2>{place.name}</h2>
        <button type="button" class="quiet" aria-label={t().close} onClick={() => selectPlace(null)}>
          <Icon name="close" />
        </button>
      </header>
      {place.label && <p>{place.label}</p>}
      <div class="actions">
        <button type="button" class="primary" onClick={() => openDirections(null, place)}>
          <Icon name="directions" />
          {t().directionsTo}
        </button>
        <button type="button" class="text" onClick={() => openDirections(place, null)}>{t().directionsFrom}</button>
      </div>
    </section>
  )
}

export function ClosureCard() {
  const closure = selectedClosure.value
  if (!closure) return null
  const p = closure.properties
  const source = closureFile.value?.sources.find((s) => s.id === p.source)
  const where = [p.road, t().direction[p.direction]].filter(Boolean).join(', ')
  const started = p.starts_at && new Date(p.starts_at) <= new Date()
  return (
    <section class="card closure" aria-label={p.title}>
      <header>
        <p class={`severity ${p.severity}`}>
          <SeverityMark severity={p.severity} />
          {`${t().severity[p.severity]} · ${t().cause[p.cause]}`}
        </p>
        <button type="button" class="quiet" aria-label={t().close} onClick={() => (selectedClosureId.value = null)}>
          <Icon name="close" />
        </button>
      </header>
      <h2>{p.title}</h2>
      {where && <p>{where}</p>}
      {p.description && p.description !== p.title && <p>{p.description}</p>}
      <p>
        {p.starts_at && `${(started ? t().fromDate : t().startsDate)(formatDate(p.starts_at, locale()))}. `}
        {p.ends_at ? t().untilDate(formatDate(p.ends_at, locale())) : t().noEnd}.
      </p>
      <p class="source">
        {p.updated_at
          ? t().sourceAge(source?.name ?? p.source, formatAge(p.updated_at, locale()))
          : t().sourceOnly(source?.name ?? p.source)}
        {source?.status === 'stale' && <strong> {t().stale}</strong>}
      </p>
    </section>
  )
}

/** Says which publishers are absent, so that no closures isn't read as open roads. */
export function MissingSources() {
  if (!missingSources.value.length) return null
  const names = new Intl.ListFormat(locale()).format(missingSources.value.map((s) => s.name))
  return <p class="missing">{t().missing(names)}</p>
}

export function ClosureFilter() {
  return (
    <fieldset class="filter">
      <legend>{t().closures}</legend>
      {(['closed', 'partial', 'info'] satisfies Severity[]).map((severity) => (
        <label key={severity}>
          <input
            type="checkbox"
            checked={shown.value[severity]}
            onChange={(e) => (shown.value = { ...shown.value, [severity]: e.currentTarget.checked })}
          />
          <SeverityMark severity={severity} />
          {t().severity[severity]}
        </label>
      ))}
      <MissingSources />
    </fieldset>
  )
}

const outside = { target: '_blank', rel: 'noopener noreferrer' }

export function About() {
  const dialog = useRef<HTMLDialogElement>(null)
  const open = aboutOpen.value
  useEffect(() => {
    if (open) dialog.current?.showModal()
    else dialog.current?.close()
  }, [open])
  return (
    <dialog
      ref={dialog}
      aria-labelledby="about-title"
      onClose={() => (aboutOpen.value = false)}
      onClick={(e) => e.target === e.currentTarget && (aboutOpen.value = false)}
    >
      <div>
        <header>
          <h2 id="about-title">{t().about}</h2>
          <button type="button" class="quiet" aria-label={t().close} onClick={() => (aboutOpen.value = false)}>
            <Icon name="close" />
          </button>
        </header>
        <h3>{t().privacyTitle}</h3>
        {t().privacy.map((text) => <p key={text}>{text}</p>)}
        <h3>{t().sources}</h3>
        <ul class="sources">
          {closureFile.value?.sources.map((s) => (
            <li key={s.id}>
              <a href={s.url} {...outside}>{s.name}</a>
              <span>{s.attribution}</span>
              <small>
                {t().sourceStatus[s.status === 'stale' && !s.updated_at ? 'missing' : s.status]}
                {s.updated_at && s.status !== 'disabled' && `, ${formatAge(s.updated_at, locale())}`}
              </small>
            </li>
          ))}
        </ul>
        <p>{t().accuracy}</p>
        <h3>{t().basemap}</h3>
        <p><a href="https://www.openstreetmap.org/copyright" {...outside}>{t().osm}</a></p>
        <h3 id="theme-title">{t().theme}</h3>
        <div class="chips" role="group" aria-labelledby="theme-title">
          {(['auto', 'light', 'dark'] as const).map((choice) => (
            <button key={choice} type="button" aria-pressed={theme.value === choice} onClick={() => (theme.value = choice)}>
              {t().themes[choice]}
            </button>
          ))}
        </div>
      </div>
    </dialog>
  )
}
