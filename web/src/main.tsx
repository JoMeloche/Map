import '@fontsource-variable/overpass'
import 'maplibre-gl/dist/maplibre-gl.css'
import './style.css'
import { effect } from '@preact/signals'
import { render } from 'preact'
import { useEffect, useRef } from 'preact/hooks'
import { lang, t } from './i18n'
import { afterRender, bearing, mapStatus, northUp, showPoint, startMap, zoomBy } from './map'
import {
  aboutOpen,
  closuresFailed,
  colors,
  dark,
  openDirections,
  placesFailed,
  selectPlace,
  selected,
  selectedClosureId,
  startClosures,
  startRouting,
  themeId,
  themesOpen,
  view,
} from './state'
import { cssVariables, themeById } from './themes'
import { About, ClosureCard, ClosureFilter, PlaceCard } from './ui/Cards'
import { TripForm, TripResult } from './ui/Directions'
import { Icon } from './ui/icons'
import { PlaceField } from './ui/PlaceField'
import { Themes } from './ui/Themes'

function MapView() {
  const container = useRef<HTMLDivElement>(null)
  useEffect(() => startMap(container.current!), [])
  return <div class="map" ref={container} />
}

function SearchBar() {
  return (
    <div class="searchbar">
      <PlaceField
        label={t().search}
        place={selected.value}
        onPick={(place) => {
          selectPlace(place)
          afterRender(() => showPoint(place.lon, place.lat))
        }}
        onClear={() => selectPlace(null)}
      />
      <button type="button" class="primary square" aria-label={t().directions} onClick={() => openDirections(null, selected.value)}>
        <Icon name="directions" />
      </button>
    </div>
  )
}

function App() {
  const problem =
    mapStatus.value === 'failed'
      ? t().mapFailed
      : mapStatus.value === 'no-basemap'
        ? t().basemapFailed
        : closuresFailed.value
          ? t().closuresOff
          : placesFailed.value
            ? t().placesOff
            : null
  const directions = view.value === 'directions'
  return (
    <>
      <MapView />
      <main>
        <div class="top">{directions ? <TripForm /> : <SearchBar />}</div>
        {problem && <p class="problem" role="status">{problem}</p>}
        <div class="sheet">
          {selectedClosureId.value ? <ClosureCard /> : directions ? <TripResult /> : <PlaceCard />}
        </div>
        {!directions && !selected.value && !selectedClosureId.value && <ClosureFilter />}
      </main>
      <nav class="controls" aria-label={t().map}>
        <button type="button" class="wide" lang={lang.value === 'fr' ? 'en' : 'fr'} onClick={() => (lang.value = lang.value === 'fr' ? 'en' : 'fr')}>
          {t().language}
        </button>
        <button type="button" aria-label={t().themesTitle} title={t().themesTitle} onClick={() => (themesOpen.value = true)}>
          <Icon name="palette" />
        </button>
        <button type="button" aria-label={t().about} title={t().about} onClick={() => (aboutOpen.value = true)}>
          <Icon name="info" />
        </button>
        <button type="button" aria-label={t().zoomIn} title={t().zoomIn} onClick={() => zoomBy(1)}>
          <Icon name="plus" />
        </button>
        <button type="button" aria-label={t().zoomOut} title={t().zoomOut} onClick={() => zoomBy(-1)}>
          <Icon name="minus" />
        </button>
        {Math.abs(bearing.value) > 1 && (
          <button type="button" aria-label={t().north} title={t().north} onClick={northUp}>
            <span style={{ transform: `rotate(${-bearing.value}deg)` }}><Icon name="north" /></span>
          </button>
        )}
      </nav>
      <a class="credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
        {t().osm}
      </a>
      <Themes />
      <About />
    </>
  )
}

effect(() => {
  document.documentElement.lang = lang.value
  document.title = t().map
})
effect(() => {
  const root = document.documentElement
  const theme = themeById(themeId.value)
  root.dataset.theme = theme.id
  root.dataset.mode = dark.value ? 'dark' : 'light'
  root.style.colorScheme = root.dataset.mode
  for (const [name, value] of Object.entries(cssVariables(theme, colors.value))) root.style.setProperty(name, value)
})

startRouting()
startClosures()
render(<App />, document.getElementById('app')!)
