import { useEffect, useId, useRef, useState } from 'preact/hooks'
import { ApiError, isAbort, search } from '../api'
import { lang, t } from '../i18n'
import { mapCenter } from '../map'
import type { ErrorCode, Place } from '../types'
import { Icon } from './icons'

interface Props {
  label: string
  place: Place | null
  onPick: (place: Place) => void
  onClear: () => void
  onFocus?: () => void
  autoFocus?: boolean
}

type Results = { status: 'none' | 'loading' } | { status: 'error'; code: ErrorCode } | { status: 'ready'; places: Place[] }

/** A search box with suggestions, following the ARIA combobox pattern. */
export function PlaceField({ label, place, onPick, onClear, onFocus, autoFocus }: Props) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  // What is being typed, or null when the field shows the chosen place.
  const [typed, setTyped] = useState<string | null>(null)
  const [results, setResults] = useState<Results>({ status: 'none' })
  const [active, setActive] = useState(0)
  const [open, setOpen] = useState(false)

  const query = typed?.trim() ?? ''
  const language = lang.value

  useEffect(() => {
    if (query.length < 2) {
      setResults({ status: 'none' })
      return
    }
    const controller = new AbortController()
    const timer = setTimeout(() => {
      setResults((now) => (now.status === 'ready' ? now : { status: 'loading' }))
      search(query, mapCenter(), language, controller.signal).then(
        (places) => {
          if (controller.signal.aborted) return
          setActive(0)
          setResults({ status: 'ready', places })
        },
        (error) => {
          if (controller.signal.aborted || isAbort(error)) return
          setResults({ status: 'error', code: error instanceof ApiError ? error.code : 'upstream_unavailable' })
        },
      )
    }, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, language])

  // A place chosen elsewhere, such as on the map, replaces whatever was being typed.
  useEffect(() => setTyped(null), [place])

  useEffect(() => {
    if (autoFocus) input.current?.focus()
  }, [autoFocus])

  const places = results.status === 'ready' ? results.places : []
  const expanded = open && results.status !== 'none'

  const pick = (choice: Place) => {
    setTyped(null)
    setOpen(false)
    onPick(choice)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') setOpen(false)
    else if (event.key === 'Enter' && expanded && places[active]) {
      event.preventDefault()
      pick(places[active])
    } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && places.length) {
      event.preventDefault()
      setOpen(true)
      setActive((active + (event.key === 'ArrowDown' ? 1 : places.length - 1)) % places.length)
    }
  }

  return (
    <div class="field" onFocusOut={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOpen(false)}>
      <input
        ref={input}
        type="text"
        role="combobox"
        aria-label={label}
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={`${id}-list`}
        aria-activedescendant={expanded && places.length ? `${id}-${active}` : undefined}
        placeholder={label}
        value={typed ?? place?.name ?? ''}
        maxLength={200}
        enterkeyhint="search"
        // Autofill keeps a history of addresses, and some spell checkers send text to Google or Microsoft.
        autocomplete="off"
        autocorrect="off"
        autocapitalize="off"
        spellcheck={false}
        onInput={(e) => {
          setTyped(e.currentTarget.value)
          setOpen(true)
        }}
        onFocus={(e) => {
          e.currentTarget.select()
          setOpen(true)
          onFocus?.()
        }}
        onKeyDown={onKeyDown}
      />
      {(typed || (typed === null && place)) && (
        <button
          type="button"
          class="quiet"
          aria-label={t().clear}
          onClick={() => {
            setTyped(null)
            onClear()
            input.current?.focus()
          }}
        >
          <Icon name="close" />
        </button>
      )}
      <div class="results" id={`${id}-list`} role="listbox" aria-label={label} hidden={!expanded}>
        {places.map((p, index) => (
          <div
            key={`${p.lat},${p.lon},${p.name}`}
            id={`${id}-${index}`}
            role="option"
            aria-selected={index === active}
            // Keeps focus in the field, so the list doesn't close before the click lands.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => pick(p)}
          >
            <strong>{p.name}</strong>
            {p.label && <span>{p.label}</span>}
          </div>
        ))}
        {expanded && !places.length && (
          <p role="status">
            {results.status === 'error'
              ? t().errors[results.code]
              : results.status === 'loading'
                ? t().searching
                : t().noResults}
          </p>
        )}
      </div>
    </div>
  )
}
