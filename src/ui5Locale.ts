import type { Ref } from 'vue'
import { readonly, shallowRef } from 'vue'

// Values from OpenUI5's sap.m message bundles (EMPTY_INDICATOR_TEXT).
const emptyIndicatorTexts: Record<string, string> = {
  ar: 'قيمة فارغة',
  bg: 'Празна стойност',
  ca: 'Valor buit',
  cnr: 'Prazna vrijednost',
  cs: 'Prázdná hodnota',
  cy: 'Gwerth Gwag',
  da: 'Tom værdi',
  de: 'Leerer Wert',
  el: 'Κενή Τιμή',
  en: 'Empty Value',
  es: 'Valor vacío',
  et: 'Tühi väärtus',
  fi: 'Tyhjä arvo',
  fr: 'Valeur vide',
  hi: 'रिक्त मान',
  hr: 'Prazna vrijednost',
  hu: 'Üres érték',
  id: 'Nilai Kosong',
  it: 'Valore vuoto',
  iw: 'ערך ריק',
  ja: '空白値',
  kk: 'Бос мән',
  ko: '비어 있는 값',
  lt: 'Tuščia reikšmė',
  lv: 'Tukša vērtība',
  mk: 'Празна вредност',
  ms: 'Nilai Kosong',
  nl: 'Lege waarde',
  no: 'Tom verdi',
  pl: 'Pusta wartość',
  pt: 'Valor vazio',
  ro: 'Valoare necompletată',
  ru: 'Пустое значение',
  sh: 'Prazna vrednost',
  sk: 'Prázdna hodnota',
  sl: 'Prazna vrednost',
  sr: 'Празна вредност',
  sv: 'Tomt värde',
  th: 'ค่าว่าง',
  tr: 'Boş değer',
  uk: 'Порожнє значення',
  vi: 'Giá trị rỗng',
  zh: '空值',
}

const searchPlaceholderTexts: Record<string, string> = {
  ar: 'بحث',
  ca: 'Cerca',
  cs: 'Hledat',
  da: 'Søg',
  de: 'Suchen',
  el: 'Αναζήτηση',
  en: 'Search',
  es: 'Buscar',
  et: 'Otsi',
  fi: 'Hae',
  fr: 'Rechercher',
  hi: 'खोज',
  hr: 'Traženje',
  hu: 'Keresés',
  id: 'Cari',
  it: 'Cerca',
  ja: '検索',
  ka: 'ძებნა',
  ko: '검색',
  nl: 'Zoeken',
  no: 'Søk',
  pl: 'Szukaj',
  pt: 'Procurar',
  ro: 'Căutare',
  ru: 'Поиск',
  sk: 'Hľadať',
  sl: 'Iskanje',
  sv: 'Sök',
  th: 'ค้นหา',
  tr: 'Arama',
  uk: 'Пошук',
  uz: 'Qidirish',
  vi: 'Tìm kiếm',
  zh: '搜索',
}

const pressedStateTexts: Record<string, string> = {
  'ar': 'مضغوط',
  'bg': 'Натиснат',
  'ca': 'Premut',
  'cnr': 'Pritisnuto',
  'cs': 'Stisknuto',
  'cy': 'Wedi’i Bwyso',
  'da': 'Trykket',
  'de': 'Gedrückt',
  'el': 'Πατήθηκε',
  'en-gb': 'Pressed',
  'en': 'Pressed',
  'es-mx': 'Presionado',
  'es': 'Presionado',
  'et': 'Vajutatud',
  'fi': 'Painettu',
  'fr-ca': 'Enfoncé',
  'fr': 'Appuyé',
  'hi': 'दबाया गया',
  'hr': 'Pritisnuto',
  'hu': 'Lenyomva',
  'id': 'Ditekan',
  'it': 'Premuto',
  'iw': 'לחוץ',
  'ja': '押下',
  'kk': 'Басылған',
  'ko': '누름',
  'lt': 'Nuspausta',
  'lv': 'Nospiests',
  'mk': 'Притиснато',
  'ms': 'Ditekan',
  'nl': 'Ingedrukt',
  'no': 'Trykket ned',
  'pl': 'Wciśnięte',
  'pt-pt': 'Premido',
  'pt': 'Pressionado',
  'ro': 'Apăsat',
  'ru': 'Нажато',
  'sh': 'Pritisnuto',
  'sk': 'Stlačené',
  'sl': 'Pritisnjeno',
  'sr': 'Притиснуто',
  'sv': 'Tryckt',
  'th': 'กด',
  'tr': 'Basılı',
  'uk': 'Натиснуто',
  'vi': 'Đã nhấn',
  'zh-cn': '按下',
  'zh-tw': '已按下',
}

const expandableTextMessages: Record<string, { showMore: string, showLess: string, showMorePopover: string, showLessPopover: string }> = {
  de: {
    showMore: 'Mehr anzeigen',
    showLess: 'Weniger anzeigen',
    showMorePopover: 'Gesamten Text einblenden',
    showLessPopover: 'Popover schließen',
  },
  en: {
    showMore: 'Show More',
    showLess: 'Show Less',
    showMorePopover: 'Show the full text',
    showLessPopover: 'Close the popover',
  },
}

const labelColons: Record<string, string> = {
  fr: ' :',
  zh: '：',
}

/** Resolve the localized sap.m.Label LABEL_COLON message-bundle value. */
export function getUi5LabelColon(language: string): string {
  const normalized = language.replace(/-/g, '_').toLowerCase()
  return labelColons[normalized] ?? labelColons[normalized.split('_')[0]!] ?? ':'
}

/** Resolve the sap.m.ExpandableText message-bundle strings used by its link and popover. */
export function getUi5ExpandableTextMessages(language: string) {
  const normalized = language.replace(/-/g, '_').toLowerCase()
  return expandableTextMessages[normalized] ?? expandableTextMessages[normalized.split('_')[0]!] ?? expandableTextMessages.en!
}

/** Resolve sap.m's localized FACETFILTER_SEARCH placeholder. */
export function getUi5SearchPlaceholderText(language: string): string {
  const normalized = language.replace(/-/g, '_').toLowerCase()
  const exact = searchPlaceholderTexts[normalized]
  if (exact)
    return exact

  return searchPlaceholderTexts[normalized.split('_')[0]!] ?? 'Search'
}

/** Get SAPUI5's localized ToggleButton pressed-state description. */
export function getUi5PressedStateText(language: string): string {
  const normalized = language.toLowerCase().replaceAll('_', '-')
  return pressedStateTexts[normalized] ?? pressedStateTexts[normalized.split('-')[0]!] ?? 'Pressed'
}

/** Resolve sap.m's localized EMPTY_INDICATOR_TEXT from the active document language. */
export function getUi5EmptyIndicatorText(language: string): string {
  const normalized = language.replace(/-/g, '_').toLowerCase()
  const exact = emptyIndicatorTexts[normalized]
  if (exact)
    return exact

  const languageCode = normalized.split('_')[0]
  return emptyIndicatorTexts[languageCode] ?? 'Empty value'
}

function readLocaleIsRtl() {
  return typeof document !== 'undefined' && document.documentElement.dir.toLowerCase() === 'rtl'
}

function readLocaleLanguage() {
  return (typeof document !== 'undefined' ? document.documentElement.lang : '')
    || (typeof navigator !== 'undefined' ? navigator.language : '')
    || 'en'
}

const localeIsRtl = shallowRef(readLocaleIsRtl())
const localeLanguage = shallowRef(readLocaleLanguage())
let observedRoot: HTMLElement | undefined
let directionObserver: MutationObserver | undefined
let languageObservedRoot: HTMLElement | undefined
let languageObserver: MutationObserver | undefined

/** Reactive view of UI5's document-level locale direction for renderer parity. */
export function useUi5LocaleDirection(): Readonly<Ref<boolean>> {
  if (typeof document === 'undefined')
    return readonly(localeIsRtl)

  const root = document.documentElement
  localeIsRtl.value = readLocaleIsRtl()
  if (root !== observedRoot && typeof MutationObserver !== 'undefined') {
    directionObserver?.disconnect()
    observedRoot = root
    directionObserver = new MutationObserver(() => {
      const nextValue = readLocaleIsRtl()
      if (localeIsRtl.value !== nextValue)
        localeIsRtl.value = nextValue
    })
    directionObserver.observe(root, { attributes: true, attributeFilter: ['dir'] })
  }

  return readonly(localeIsRtl)
}

/** Reactive view of the UI5 application language, falling back to browser locale. */
export function useUi5LocaleLanguage(): Readonly<Ref<string>> {
  if (typeof document === 'undefined')
    return readonly(localeLanguage)

  const root = document.documentElement
  localeLanguage.value = readLocaleLanguage()
  if (root !== languageObservedRoot || !languageObserver) {
    languageObserver?.disconnect()
    languageObservedRoot = root
    languageObserver = new MutationObserver(() => {
      const nextValue = readLocaleLanguage()
      if (localeLanguage.value !== nextValue)
        localeLanguage.value = nextValue
    })
    languageObserver.observe(root, { attributes: true, attributeFilter: ['lang'] })
  }

  return readonly(localeLanguage)
}
