import { shallowReactive, shallowRef } from 'vue'

/**
 * Texts and CLDR data per language, loaded on demand. The production build (see `src/utils/ui5LazyLocalesPlugin.ts`)
 * turns each generated `{ ar: {...}, de: {...}, en: {...}, ... }` map into English plus one lazily imported chunk per
 * other language, so a page downloads only the languages it shows.
 *
 * The map keeps the shape the accessors already read:
 * - reading a language that is not loaded yet starts its import and returns undefined, so the accessors fall back to
 *   English; the map is reactive, so computed values and renders that read it update when the language arrives;
 * - `in` is true once a language is loaded; key listing (`Object.keys`, `Object.entries`) reports every language.
 * The language of `<html lang>` (or the browser) is requested as soon as the map is created, and
 * `waitForUi5LocaleChunks` lets a router wait for it before showing a route (no English flash).
 */

type LocaleLoader<T> = () => Promise<{ default: T }>

const pending = new Set<Promise<unknown>>()
const loadedCount = shallowRef(0)

/**
 * Counts the language chunks loaded so far. Caches of values derived from these maps put it in their key, so a
 * value computed with the English fallback is recomputed once the language arrives; reading it inside a computed
 * or render also re-runs that computed when a chunk lands.
 */
export function ui5LocaleChunkVersion(): number {
  return loadedCount.value
}

function documentLanguage() {
  return (typeof document !== 'undefined' ? document.documentElement.lang : '')
    || (typeof navigator !== 'undefined' ? navigator.language : '')
    || 'en'
}

/** The map keys worth loading for a language: the exact locale, its base language and the SAP aliases. */
function candidates(language: string, keys: readonly string[]) {
  const normalized = language.replace(/-/g, '_').toLowerCase()
  const base = normalized.split('_')[0] ?? ''
  const wanted = new Set([base, normalized, { he: 'iw', iw: 'he', nb: 'no', no: 'nb', zh: 'zh_cn' }[base] ?? base])
  return keys.filter(key => wanted.has(key.toLowerCase()))
}

export function createUi5LazyLocaleMap<T>(eager: Record<string, T>, loaders: Record<string, LocaleLoader<T>>): Record<string, T> {
  const loaded = shallowReactive<Record<string, T>>({ ...eager })
  const requested = new Set<string>()
  const keys = [...new Set([...Object.keys(eager), ...Object.keys(loaders)])]
  const load = (language: string) => {
    if (requested.has(language) || !Object.hasOwn(loaders, language) || Object.hasOwn(eager, language))
      return
    requested.add(language)
    const request = loaders[language]!().then((module) => {
      loaded[language] = module.default
      loadedCount.value++
    }, () => {
      // A failed chunk (offline) can be requested again on the next read.
      requested.delete(language)
    })
    pending.add(request)
    void request.finally(() => pending.delete(request))
  }
  candidates(documentLanguage(), Object.keys(loaders)).forEach(load)
  return new Proxy(loaded, {
    get(target, property, receiver) {
      if (typeof property === 'string' && !Reflect.has(target, property))
        load(property)
      return Reflect.get(target, property, receiver)
    },
    has(target, property) {
      if (typeof property === 'string')
        load(property)
      return Reflect.has(target, property)
    },
    ownKeys(target) {
      // Read through the reactive map so iterating code updates when a language arrives.
      Reflect.ownKeys(target)
      return keys
    },
    getOwnPropertyDescriptor(target, property) {
      const descriptor = Reflect.getOwnPropertyDescriptor(target, property)
      if (descriptor || typeof property !== 'string' || !keys.includes(property))
        return descriptor
      return { configurable: true, enumerable: true, writable: true, value: undefined }
    },
  })
}

/** Resolves when the language chunks requested so far have arrived (failed ones included). */
export async function waitForUi5LocaleChunks(): Promise<void> {
  while (pending.size)
    await Promise.allSettled([...pending])
}
