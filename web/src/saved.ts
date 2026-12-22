import { effect, signal, type Signal } from '@preact/signals'

/**
 * A setting that this browser remembers. Use it for appearance only: places and trips are never saved.
 */
export function saved<T>(key: string, fallback: T): Signal<T> {
  let value = fallback
  try {
    const text = localStorage.getItem(key)
    if (text) value = JSON.parse(text) as T
  } catch {
    // Storage can be blocked or hold something old. The default is fine.
  }
  const result = signal(value)
  effect(() => {
    const text = JSON.stringify(result.value)
    try {
      localStorage.setItem(key, text)
    } catch {
      // Not being able to remember a setting is no reason to stop.
    }
  })
  return result
}
