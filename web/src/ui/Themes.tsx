import { useEffect, useRef } from 'preact/hooks'
import { lang, t } from '../i18n'
import { appearance, colors, dark, shownMarkers, themeId, themesOpen } from '../state'
import { markerGroups, markers, themeById, themes, type Marker, type Theme } from '../themes'
import { Icon } from './icons'

function MarkerSign({ marker: { id, sign } }: { marker: Marker }) {
  const { markers: fill, markerSign } = colors.value
  return (
    <svg class="marker-sign" viewBox="-5 -5 34 34" aria-hidden="true">
      <rect x="-5" y="-5" width="34" height="34" rx={Math.min(9, themeById(themeId.value).cornerRadius)} fill={fill[id]} />
      <path d={sign} stroke={markerSign} />
    </svg>
  )
}

/** A tiny map in the theme's own colours. */
function Preview({ theme }: { theme: Theme }) {
  const c = theme[dark.value ? 'dark' : 'light'].colors
  return (
    <svg class="preview" viewBox="0 0 120 64" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="120" height="64" fill={c.land} />
      <path d="M-4 20 40 30 124 8M30-4 52 68M92-4 84 68" stroke={c.otherRoute} stroke-width="3" opacity=".55" />
      <path d="M12 68 40 30 88 34 104-4" stroke={c.routeEdge} stroke-width="9" />
      <path d="M12 68 40 30 88 34 104-4" stroke={c.route} stroke-width="5.500" />
      <rect x="6" y="6" width="42" height="13" rx={theme.cornerRadius / 3.5} fill={c.panel} />
      <rect x="35" y="8.500" width="10" height="8" rx={theme.cornerRadius / 6} fill={c.accent} />
      <circle cx="88" cy="34" r="6" fill={c.pin} stroke={c.panel} stroke-width="2.500" />
    </svg>
  )
}

/** One heading that opens to its switches, and says how many are on while closed. */
function MarkerGroup({ name, members }: { name: string; members: Marker[] }) {
  const on = members.filter(({ id }) => shownMarkers.value[id]).length
  return (
    <details class="marker-group">
      <summary>
        <span>{name}</span>
        {on > 0 && <small>{t().markersOn(on)}</small>}
      </summary>
      <div class="markers" role="group" aria-label={name}>
        {members.map((marker) => (
          <label key={marker.id}>
            <input
              type="checkbox"
              checked={shownMarkers.value[marker.id] ?? false}
              onChange={(e) => (shownMarkers.value = { ...shownMarkers.value, [marker.id]: e.currentTarget.checked })}
            />
            <MarkerSign marker={marker} />
            {marker.name[lang.value]}
          </label>
        ))}
      </div>
    </details>
  )
}

export function Themes() {
  const dialog = useRef<HTMLDialogElement>(null)
  const open = themesOpen.value
  useEffect(() => {
    if (open) dialog.current?.showModal()
    else dialog.current?.close()
  }, [open])
  return (
    <dialog
      ref={dialog}
      aria-labelledby="themes-title"
      onClose={() => (themesOpen.value = false)}
      onClick={(e) => e.target === e.currentTarget && (themesOpen.value = false)}
    >
      <div>
        <header>
          <h2 id="themes-title">{t().themesTitle}</h2>
          <button type="button" class="quiet" aria-label={t().close} onClick={() => (themesOpen.value = false)}>
            <Icon name="close" />
          </button>
        </header>
        <div class="looks" role="group" aria-labelledby="themes-title">
          {themes.map((theme) => (
            <button key={theme.id} type="button" aria-pressed={themeId.value === theme.id} onClick={() => (themeId.value = theme.id)}>
              <Preview theme={theme} />
              {theme.name[lang.value]}
            </button>
          ))}
        </div>
        <h3 id="appearance-title">{t().appearance}</h3>
        <div class="chips" role="group" aria-labelledby="appearance-title">
          {(['auto', 'light', 'dark'] as const).map((choice) => (
            <button key={choice} type="button" aria-pressed={appearance.value === choice} onClick={() => (appearance.value = choice)}>
              {t().appearances[choice]}
            </button>
          ))}
        </div>
        <h3>{t().alwaysShow}</h3>
        {markerGroups.map(({ id, name }) => <MarkerGroup key={id} name={name[lang.value]} members={markers.filter((m) => m.group === id)} />)}
        <p class="missing">{t().alwaysShowHint}</p>
      </div>
    </dialog>
  )
}
