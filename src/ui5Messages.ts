import type { ComputedRef } from 'vue'
import { computed } from 'vue'
import { useUi5LocaleLanguage } from './ui5Locale'

/** The baseline languages for component bundles. `en` is the fallback. */
export type Ui5MessageLanguage = 'en' | 'de' | 'fr' | 'it'

/** The remaining locales currently offered by the app, normalized to lowercase. */
export type Ui5AdditionalMessageLanguage = 'ar' | 'es' | 'id' | 'ja' | 'ka' | 'ko' | 'pl' | 'pt-br' | 'ru' | 'tr' | 'uk' | 'uz' | 'vi' | 'zh-cn'

export type Ui5MessageOverrides<Key extends string> = Readonly<Record<string, Partial<Record<Key, string>>>>

/** One message table per language; every language must provide every key. */
export type Ui5MessageBundles<Key extends string> = Readonly<Record<Ui5MessageLanguage, Readonly<Record<Key, string>>>>

const SUPPORTED: readonly Ui5MessageLanguage[] = ['en', 'de', 'fr', 'it']

/** Reduces a locale such as `de-CH`, `fr_CH` or `IT` to one of the shipped languages (default `en`). */
export function normalizeUi5MessageLanguage(language: string | undefined): Ui5MessageLanguage {
  const code = (language ?? '').trim().replaceAll('_', '-').toLowerCase().split('-')[0] ?? ''
  return (SUPPORTED as readonly string[]).includes(code) ? code as Ui5MessageLanguage : 'en'
}

/** The messages of one language; keys missing from that language fall back to English. */
export function resolveUi5Messages<Key extends string>(bundles: Ui5MessageBundles<Key>, language: string | undefined, overrides?: Ui5MessageOverrides<Key>): Readonly<Record<Key, string>> {
  const selected = normalizeUi5MessageLanguage(language)
  const messages = selected === 'en' ? bundles.en : { ...bundles.en, ...bundles[selected] }
  if (!overrides)
    return messages
  const locale = (language ?? '').trim().replaceAll('_', '-').toLowerCase()
  const base = locale.split('-')[0] ?? ''
  const baseMessages = Object.hasOwn(overrides, base) ? overrides[base] : undefined
  const exactMessages = base !== locale && Object.hasOwn(overrides, locale) ? overrides[locale] : undefined
  return baseMessages || exactMessages ? { ...messages, ...baseMessages, ...exactMessages } : messages
}

/** Replaces `{0}`, `{1}` … placeholders (the SAP message bundle convention). */
export function formatUi5Message(template: string, ...values: ReadonlyArray<string | number>): string {
  return template.replace(/\{(\d+)\}/g, (match, index: string) => String(values[Number(index)] ?? match))
}

/**
 * Reactive messages for the current UI5 language (the `lang` attribute of `<html>`, falling back to
 * the browser language). Define the bundles in a `ui5<Area>Messages.ts` file next to the component:
 *
 * ```ts
 * const messages = useUi5Messages(myBundles) // in setup
 * messages.value.cancel
 * ```
 */
export function useUi5Messages<Key extends string>(
  bundles: Ui5MessageBundles<Key>,
  localeOverrides?: Ui5MessageOverrides<Key>,
): ComputedRef<Readonly<Record<Key, string>>> {
  const language = useUi5LocaleLanguage()
  return computed(() => resolveUi5Messages(bundles, language.value, localeOverrides))
}
