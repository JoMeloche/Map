import { useEffect, useRef } from 'preact/hooks'
import { lang, t } from '../i18n'
import { appearance, colors, dark, shownMarkers, themeId, themesOpen } from '../state'
import { markers, themeById, themes, type MarkerKind, type Theme } from '../themes'
import { Icon } from './icons'

const signs: Record<MarkerKind, string> = {
  grocery: 'M3 5h2.500l2 10h10L19.500 8H6.200M9 19v.1M16 19v.1',
  gas: 'M5 20V6a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2v14M3.500 20h12M7.500 7.500h4v3h-4zM14 12h1.500a1.500 1.500 0 0 1 1.500 1.500V16a1.600 1.600 0 0 0 3.200 0V9L17 6',
  fast_food: 'M4 10a8 5.500 0 0 1 16 0zM4 14h16M5 17.500h14a3 3 0 0 1-3 2.500H8a3 3 0 0 1-3-2.500z',
  restaurant: 'M8 3.500V20.500M5 3.500V8a3 3 0 0 0 6 0V3.500M16 20.500V3.500c2.500 1.500 3.500 5 3 9h-3',
}

function MarkerSign({ kind }: { kind: MarkerKind }) {
  const { markers: fill, markerSign } = colors.value
  return (
    <svg class="marker-sign" viewBox="-5 -5 34 34" aria-hidden="true">
      <rect x="-5" y="-5" width="34" height="34" rx={Math.min(9, themeById(themeId.value).cornerRadius)} fill={fill[kind]} />
      <path d={signs[kind]} stroke={markerSign} />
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
        <fieldset class="markers">
          <legend>{t().alwaysShow}</legend>
          {markers.map(({ id, name }) => (
            <label key={id}>
              <input
                type="checkbox"
                checked={shownMarkers.value[id] ?? false}
                onChange={(e) => (shownMarkers.value = { ...shownMarkers.value, [id]: e.currentTarget.checked })}
              />
              <MarkerSign kind={id} />
              {name[lang.value]}
            </label>
          ))}
        </fieldset>
        <p class="missing">{t().alwaysShowHint}</p>
      </div>
    </dialog>
  )
}
