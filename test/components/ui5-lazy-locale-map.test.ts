import { describe, expect, it } from 'vitest'
import { computed, nextTick } from 'vue'
import { createUi5LazyLocaleMap, ui5LocaleChunkVersion, waitForUi5LocaleChunks } from '../../src/ui5LazyLocaleMap'
import { transformUi5LocaleModule } from '../../ui5LazyLocalesPlugin'

const languages = ['ar', 'bg', 'ca', 'cs', 'da', 'de', 'el', 'es', 'fi', 'fr', 'iw', 'zh_CN']

describe('createUi5LazyLocaleMap', () => {
  it('falls back to English, loads a language when it is read and updates what depends on it', async () => {
    let resolveGerman!: (value: { default: { CANCEL: string } }) => void
    const map = createUi5LazyLocaleMap({ en: { CANCEL: 'Cancel' } }, {
      de: () => new Promise((resolve) => {
        resolveGerman = resolve
      }),
      fr: async () => ({ default: { CANCEL: 'Annuler' } }),
    })
    const text = computed(() => map.de?.CANCEL ?? map.en!.CANCEL)
    expect(text.value).toBe('Cancel')
    expect('de' in map).toBe(false)
    expect(Object.keys(map).sort()).toEqual(['de', 'en', 'fr'])
    expect(Object.entries(map).find(([key]) => key === 'fr')).toEqual(['fr', undefined])

    resolveGerman({ default: { CANCEL: 'Abbrechen' } })
    await waitForUi5LocaleChunks()
    await nextTick()
    expect(text.value).toBe('Abbrechen')
    expect('de' in map).toBe(true)
  })

  it('lets caches drop a fallback that was computed before the language arrived', async () => {
    const map = createUi5LazyLocaleMap({ en: { pattern: 'h:mm a' } }, { de: async () => ({ default: { pattern: 'HH:mm' } }) })
    const cache = new Map<string, string>()
    // The shape of the TimePicker pattern cache: keyed by locale and the loaded-chunk version.
    const pattern = (language: string) => {
      const key = `${ui5LocaleChunkVersion()}:${language}`
      if (!cache.has(key))
        cache.set(key, (map[language] ?? map.en!).pattern)
      return cache.get(key)!
    }
    const shown = computed(() => pattern('de'))
    expect(shown.value).toBe('h:mm a')
    await waitForUi5LocaleChunks()
    await nextTick()
    expect(shown.value).toBe('HH:mm')
  })

  it('requests the document language and its variants as soon as the map is created', async () => {
    const previous = document.documentElement.lang
    document.documentElement.lang = 'he-IL'
    const requested: string[] = []
    const loader = (language: string) => async () => {
      requested.push(language)
      return { default: { language } }
    }
    try {
      createUi5LazyLocaleMap({ en: { language: 'en' } }, { de: loader('de'), iw: loader('iw'), he_il: loader('he_il'), zh_CN: loader('zh_CN') })
      await waitForUi5LocaleChunks()
      expect(requested.sort()).toEqual(['he_il', 'iw'])
    }
    finally {
      document.documentElement.lang = previous
    }
  })
})

describe('transformUi5LocaleModule', () => {
  const map = (value: (language: string) => string) => `{ ${['en', ...languages].map(language => `${language}: ${value(language)}`).join(', ')} }`

  it('keeps English in the module and moves every other language into its own chunk', () => {
    const code = `export const ui5DemoMessages = ${map(language => `{ CANCEL: "${language}", LIST: ["a", -1, \`b\`], NESTED: { OK: null } }`)}\nexport function getText(language) { return ui5DemoMessages[language] }\n`
    const result = transformUi5LocaleModule(code, '/repo/packages/ui5-vue/src/ui5DemoMessages.ts')!
    expect(result.code).toContain('import { createUi5LazyLocaleMap as __ui5LazyLocaleMap }')
    expect(result.code).toContain('__ui5LazyLocaleMap({ "en": { CANCEL: "en"')
    expect(result.code).toContain('"de": () => import("/repo/packages/ui5-vue/src/ui5DemoMessages.de.ts")')
    expect(result.code).toContain('export function getText(language)')
    expect(result.code).not.toContain('CANCEL: "de"')
    expect(result.chunks.size).toBe(languages.length)
    expect(result.chunks.get('/repo/packages/ui5-vue/src/ui5DemoMessages.zh_CN.ts')).toBe('export default { CANCEL: "zh_CN", LIST: ["a", -1, `b`], NESTED: { OK: null } }\n')
  })

  it('leaves maps alone that are too small, lack English or reference other values', () => {
    const id = '/repo/packages/ui5-vue/src/ui5DemoMessages.ts'
    expect(transformUi5LocaleModule(`const shared = 'x'\nexport const m = ${map(() => '{ A: shared }')}`, id)).toBeUndefined()
    expect(transformUi5LocaleModule(`export const m = ${map(language => `{ A: \`\${"${language}"}\` }`)}`, id)).toBeUndefined()
    expect(transformUi5LocaleModule(`export const m = { en: { A: 'a' }, de: { A: 'b' } }`, id)).toBeUndefined()
    expect(transformUi5LocaleModule(`export const m = { ${languages.map(language => `${language}: { A: 'a' }`).join(', ')} }`, id)).toBeUndefined()
  })
})
