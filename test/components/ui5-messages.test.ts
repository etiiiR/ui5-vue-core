import { describe, expect, it } from 'vitest'
import { formatUi5Message, normalizeUi5MessageLanguage, resolveUi5Messages } from '../../src/ui5Messages'

const bundles = {
  en: { save: 'Save', count: '{0} of {1} selected' },
  de: { save: 'Sichern', count: '{0} von {1} ausgewählt' },
  fr: { save: 'Enregistrer', count: '{0} sur {1} sélectionné(s)' },
  it: { save: 'Salva', count: '{0} di {1} selezionati' },
} as const

describe('ui5Messages', () => {
  it('normalizes locales to a shipped language and falls back to English', () => {
    expect(normalizeUi5MessageLanguage('de-CH')).toBe('de')
    expect(normalizeUi5MessageLanguage('fr_CH')).toBe('fr')
    expect(normalizeUi5MessageLanguage('IT')).toBe('it')
    expect(normalizeUi5MessageLanguage('en-US')).toBe('en')
    expect(normalizeUi5MessageLanguage('ja')).toBe('en')
    expect(normalizeUi5MessageLanguage('')).toBe('en')
    expect(normalizeUi5MessageLanguage(undefined)).toBe('en')
  })

  it('resolves the table of the requested language', () => {
    expect(resolveUi5Messages(bundles, 'de-CH').save).toBe('Sichern')
    expect(resolveUi5Messages(bundles, 'fr').save).toBe('Enregistrer')
    expect(resolveUi5Messages(bundles, 'it').save).toBe('Salva')
    expect(resolveUi5Messages(bundles, 'es').save).toBe('Save')
  })

  it('falls back to English per key', () => {
    const partial = { ...bundles, it: { save: 'Salva' } } as unknown as typeof bundles
    expect(resolveUi5Messages(partial, 'it').count).toBe('{0} of {1} selected')
  })

  it('formats placeholders and keeps unknown ones', () => {
    expect(formatUi5Message(bundles.de.count, 2, 5)).toBe('2 von 5 ausgewählt')
    expect(formatUi5Message('{0} and {2}', 'a')).toBe('a and {2}')
  })
})
