import type { JsonPropertyType } from './jsonModel'
import { ui5DateFormatLocaleData } from '../ui5DateFormatLocaleData'
import { JsonSimpleTypeError } from './jsonSimpleTypes'

export type JsonDateFormatStyle = 'short' | 'medium' | 'long' | 'full'
export type JsonDateCalendarType = 'Gregorian' | 'Islamic' | 'Japanese' | 'Persian' | 'Buddhist'

export interface JsonDateSourceFormatOptions {
  locale?: string
  pattern?: string
  style?: JsonDateFormatStyle
  UTC?: boolean
}

export interface JsonDateFormatOptions {
  locale?: string
  pattern?: string
  style?: JsonDateFormatStyle
  UTC?: boolean
  calendarType?: JsonDateCalendarType
  source?: JsonDateSourceFormatOptions
}

export type JsonDateTimeFormatOptions = JsonDateFormatOptions
export type JsonTimeFormatOptions = JsonDateFormatOptions

export interface JsonDateTypeConstraints {
  minimum?: Date | string | number
  maximum?: Date | string | number
}

/** Date SimpleType metadata consumed by DateTimeField-compatible controls. */
export interface JsonDatePropertyType extends JsonPropertyType {
  getName: () => string
  getFormatOptions: () => JsonDateFormatOptions
  getConstraints: () => JsonDateTypeConstraints
  getOutputPattern: () => string | undefined
  oFormatOptions: JsonDateFormatOptions
  oConstraints: JsonDateTypeConstraints
  oInputFormat?: { format: (value: Date) => string, parse: (value: string) => Date | null }
  oOutputFormat?: { format: (value: Date) => string, oFormatOptions: JsonDateFormatOptions }
}

interface DateField {
  kind: 'field'
  symbol: string
  width: number
}

interface DateLiteral {
  kind: 'literal'
  value: string
}

type DatePatternToken = DateField | DateLiteral

const SUPPORTED_PATTERN_FIELDS = new Set(['y', 'Y', 'M', 'L', 'd', 'E', 'c', 'u', 'w', 'Q', 'q', 'H', 'h', 'K', 'k', 'm', 's', 'S', 'a'])

type DateFormatWidth = 'abbreviated' | 'wide' | 'narrow' | 'short'
interface DateFormatLocaleData {
  quarters: Record<'format' | 'standAlone', Partial<Record<Exclude<DateFormatWidth, 'short'>, string[]>>>
  months: Record<'format' | 'standAlone', Partial<Record<Exclude<DateFormatWidth, 'short'>, string[]>>>
  days: Record<'format' | 'standAlone', Partial<Record<DateFormatWidth, string[]>>>
  week: { firstDay: number | null, minimalDays: number | null }
  calendarWeek?: { narrow?: string, wide?: string }
}
const localeDateFormats = ui5DateFormatLocaleData as unknown as Record<string, DateFormatLocaleData>

function dateFormatLocaleData(locale: string): DateFormatLocaleData {
  const localeName = locale.replace(/-/g, '_')
  const parts = localeName.split('_')
  for (let length = parts.length; length > 0; length--) {
    const data = localeDateFormats[parts.slice(0, length).join('_')]
    if (data)
      return data
  }
  return localeDateFormats.en!
}

function dateWeekConfiguration(locale: string) {
  const cldr = dateFormatLocaleData(locale).week
  if (cldr.firstDay !== null && cldr.minimalDays !== null)
    return { firstDay: cldr.firstDay, minimalDays: cldr.minimalDays }
  try {
    const weekInfo = (new Intl.Locale(locale) as unknown as { weekInfo?: { firstDay: number, minimalDays: number } }).weekInfo
    if (weekInfo)
      return { firstDay: weekInfo.firstDay % 7, minimalDays: weekInfo.minimalDays }
  }
  catch { /* Use the CLDR English fallback below. */ }
  return { firstDay: 0, minimalDays: 1 }
}

function weekStartOfYear(year: number, locale: string, utc: boolean) {
  const { firstDay, minimalDays } = dateWeekConfiguration(locale)
  const januaryFirst = makeDate(year, 1, 1, utc)
  const daysBefore = (datePart(januaryFirst, 'weekday', utc) - firstDay + 7) % 7
  const start = makeDate(year, 1, 1 - daysBefore, utc)
  return 7 - daysBefore < minimalDays
    ? makeDate(datePart(start, 'year', utc), datePart(start, 'month', utc), datePart(start, 'day', utc) + 7, utc)
    : start
}

function dateWeek(date: Date, locale: string, utc: boolean) {
  const year = datePart(date, 'year', utc)
  const month = datePart(date, 'month', utc)
  const day = datePart(date, 'day', utc)
  const weekday = datePart(date, 'weekday', utc)
  const { firstDay } = dateWeekConfiguration(locale)
  const currentWeekStart = makeDate(year, month, day - ((weekday - firstDay + 7) % 7), utc)
  let weekYear = year
  let firstWeekStart = weekStartOfYear(weekYear, locale, utc)
  if (currentWeekStart < firstWeekStart) {
    weekYear--
    firstWeekStart = weekStartOfYear(weekYear, locale, utc)
  }
  else {
    const nextWeekStart = weekStartOfYear(weekYear + 1, locale, utc)
    if (currentWeekStart >= nextWeekStart) {
      weekYear++
      firstWeekStart = nextWeekStart
    }
  }
  const dayOrdinal = (value: Date) => Date.UTC(datePart(value, 'year', utc), datePart(value, 'month', utc) - 1, datePart(value, 'day', utc))
  return { year: weekYear, week: Math.floor((dayOrdinal(currentWeekStart) - dayOrdinal(firstWeekStart)) / 604_800_000) + 1 }
}

function localizedNumber(value: number, locale: string, width = 1) {
  return new Intl.NumberFormat(locale, { useGrouping: false, minimumIntegerDigits: width }).format(value)
}

function asciiDigits(value: string, locale: string) {
  const digits = new Map<string, string>()
  for (let digit = 0; digit < 10; digit++)
    digits.set(new Intl.NumberFormat(locale, { useGrouping: false }).format(digit), String(digit))
  return [...value].map(character => digits.get(character) ?? character).join('')
}

function cldrDateLabel(locale: string, field: 'month' | 'quarter' | 'weekday', index: number, width: Exclude<DateFormatWidth, 'short'>, standalone = false) {
  const data = dateFormatLocaleData(locale)
  const context = standalone ? 'standAlone' : 'format'
  const labels = field === 'month' ? data.months : field === 'quarter' ? data.quarters : data.days
  const available = labels[context][width] ?? labels.format[width]
  return available?.[index]
}

function localizedQuarterIndex(value: string, locale: string, standalone: boolean): number | undefined {
  const contexts: Array<'format' | 'standAlone'> = standalone ? ['standAlone', 'format'] : ['format', 'standAlone']
  const normalize = (text: string) => text.replace(/[.\s]/g, '').toLocaleLowerCase(locale)
  for (const context of contexts) {
    for (const width of ['wide', 'abbreviated', 'narrow'] as const) {
      const index = dateFormatLocaleData(locale).quarters[context][width]?.findIndex(label => normalize(label) === normalize(value)) ?? -1
      if (index >= 0)
        return index
    }
  }
}

function calendarWeekPattern(locale: string, width: 'narrow' | 'wide') {
  return dateFormatLocaleData(locale).calendarWeek?.[width]
    ?? localeDateFormats.en?.calendarWeek?.[width]
    ?? (width === 'narrow' ? 'W {0}' : 'Week {0}')
}

function dateError(name: 'FormatException' | 'ParseException', message: string): JsonSimpleTypeError {
  return new JsonSimpleTypeError(name, message)
}

function tokenizePattern(pattern: string): DatePatternToken[] {
  const tokens: DatePatternToken[] = []
  let index = 0

  while (index < pattern.length) {
    const character = pattern[index]!
    if (character === '\'') {
      if (pattern[index + 1] === '\'') {
        tokens.push({ kind: 'literal', value: '\'' })
        index += 2
        continue
      }
      index++
      let literal = ''
      while (index < pattern.length) {
        if (pattern[index] === '\'') {
          if (pattern[index + 1] === '\'') {
            literal += '\''
            index += 2
            continue
          }
          index++
          break
        }
        literal += pattern[index++]
      }
      tokens.push({ kind: 'literal', value: literal })
      continue
    }

    if (/[A-Z]/i.test(character)) {
      let end = index + 1
      while (pattern[end] === character)
        end++
      if (!SUPPORTED_PATTERN_FIELDS.has(character))
        throw new RangeError(`Unsupported date pattern field: ${character}`)
      tokens.push({ kind: 'field', symbol: character, width: end - index })
      index = end
      continue
    }

    tokens.push({ kind: 'literal', value: character })
    index++
  }

  return tokens
}

function makeDate(year: number, month: number, day: number, utc: boolean, hour = 0, minute = 0, second = 0, millisecond = 0): Date {
  const date = new Date(0)
  if (utc) {
    date.setUTCHours(0, 0, 0, 0)
    date.setUTCFullYear(year, month - 1, day)
    date.setUTCHours(hour, minute, second, millisecond)
  }
  else {
    date.setHours(0, 0, 0, 0)
    date.setFullYear(year, month - 1, day)
    date.setHours(hour, minute, second, millisecond)
  }
  return date
}

function datePart(date: Date, part: 'year' | 'month' | 'day' | 'weekday' | 'hour' | 'minute' | 'second' | 'millisecond', utc: boolean): number {
  switch (part) {
    case 'year': return utc ? date.getUTCFullYear() : date.getFullYear()
    case 'month': return (utc ? date.getUTCMonth() : date.getMonth()) + 1
    case 'day': return utc ? date.getUTCDate() : date.getDate()
    case 'weekday': return utc ? date.getUTCDay() : date.getDay()
    case 'hour': return utc ? date.getUTCHours() : date.getHours()
    case 'minute': return utc ? date.getUTCMinutes() : date.getMinutes()
    case 'second': return utc ? date.getUTCSeconds() : date.getSeconds()
    case 'millisecond': return utc ? date.getUTCMilliseconds() : date.getMilliseconds()
  }
}

function localizedPart(date: Date, options: Intl.DateTimeFormatOptions, locale: string, utc: boolean, type: Intl.DateTimeFormatPartTypes): string {
  return new Intl.DateTimeFormat(locale, { ...options, ...(utc ? { timeZone: 'UTC' } : {}) })
    .formatToParts(date)
    .find(part => part.type === type)
    ?.value ?? ''
}

const intlCalendarNames: Record<JsonDateCalendarType, string> = {
  Gregorian: 'gregory',
  Islamic: 'islamic',
  Japanese: 'japanese',
  Persian: 'persian',
  Buddhist: 'buddhist',
}

function calendarFormatParts(date: Date, locale: string, utc: boolean, calendarType: JsonDateCalendarType, formatter?: Intl.DateTimeFormat) {
  const parts = (formatter ?? new Intl.DateTimeFormat(locale, {
    calendar: intlCalendarNames[calendarType],
    day: 'numeric',
    month: 'numeric',
    numberingSystem: 'latn',
    year: 'numeric',
    ...(calendarType === 'Japanese' ? { era: 'short' as const } : {}),
    ...(utc ? { timeZone: 'UTC' } : {}),
  })).formatToParts(date)
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === type)?.value ?? ''
  return { year: Number(get('year')), month: Number(get('month')), day: Number(get('day')), era: get('era') }
}

function calendarDatePart(date: Date, part: 'year' | 'month' | 'day', locale: string, utc: boolean, calendarType?: JsonDateCalendarType) {
  if (!calendarType || calendarType === 'Gregorian')
    return datePart(date, part, utc)
  return calendarFormatParts(date, locale, utc, calendarType)[part]
}

function approximateGregorianYear(year: number, calendarType: JsonDateCalendarType) {
  switch (calendarType) {
    case 'Islamic': return year + 579
    case 'Persian': return year + 621
    case 'Buddhist': return year - 543
    case 'Japanese': return Math.min(2019 + year - 1, 9999)
    default: return year
  }
}

function resolveCalendarDate(year: number, month: number, day: number, locale: string, utc: boolean, calendarType?: JsonDateCalendarType): Date | null {
  if (!calendarType || calendarType === 'Gregorian') {
    const date = makeDate(year, month, day, utc)
    return datePart(date, 'year', utc) === year && datePart(date, 'month', utc) === month && datePart(date, 'day', utc) === day ? date : null
  }

  const gregorianYear = approximateGregorianYear(year, calendarType)
  const start = makeDate(Math.max(1, gregorianYear - 2), 1, 1, utc)
  const end = makeDate(Math.min(9999, gregorianYear + 3), 1, 1, utc)
  const daysToCheck = Math.ceil((end.getTime() - start.getTime()) / 86400000) + 2
  const formatter = new Intl.DateTimeFormat(locale, {
    calendar: intlCalendarNames[calendarType],
    day: 'numeric',
    month: 'numeric',
    numberingSystem: 'latn',
    year: 'numeric',
    ...(calendarType === 'Japanese' ? { era: 'short' as const } : {}),
    ...(utc ? { timeZone: 'UTC' } : {}),
  })
  for (let offset = 0; offset < daysToCheck; offset++) {
    const candidate = new Date(start)
    if (utc)
      candidate.setUTCDate(candidate.getUTCDate() + offset)
    else
      candidate.setDate(candidate.getDate() + offset)
    if (candidate >= end)
      break
    const parts = calendarFormatParts(candidate, locale, utc, calendarType, formatter)
    if (parts.year === year && parts.month === month && parts.day === day)
      return new Date(candidate)
  }
  return null
}

function formatWeekday(date: Date, locale: string, width: number, utc: boolean): string {
  const weekday = width >= 5 ? 'narrow' : width === 4 ? 'long' : 'short'
  return localizedPart(date, { weekday }, locale, utc, 'weekday')
}

function formatDayPeriod(date: Date, locale: string, utc: boolean): string {
  return localizedPart(date, { hour: 'numeric', hour12: true }, locale, utc, 'dayPeriod')
}

function formatPattern(date: Date, tokens: DatePatternToken[], locale: string, utc: boolean, calendarType?: JsonDateCalendarType): string {
  return tokens.map((token) => {
    if (token.kind === 'literal')
      return token.value

    const { symbol, width } = token
    if (symbol === 'y') {
      const year = calendarDatePart(date, 'year', locale, utc, calendarType)
      return width === 2 ? String(year % 100).padStart(2, '0') : String(year).padStart(width, '0')
    }
    if (symbol === 'M' || symbol === 'L') {
      if (width < 3)
        return String(calendarDatePart(date, 'month', locale, utc, calendarType)).padStart(width, '0')
      const label = cldrDateLabel(locale, 'month', calendarDatePart(date, 'month', locale, utc, calendarType) - 1, width === 3 ? 'abbreviated' : width === 4 ? 'wide' : 'narrow', symbol === 'L')
      if (label)
        return label
      const month = width === 3 ? 'short' : width === 4 ? 'long' : 'narrow'
      return new Intl.DateTimeFormat(locale, { month, calendar: calendarType ? intlCalendarNames[calendarType] : 'gregory', ...(utc ? { timeZone: 'UTC' } : {}) }).format(date)
    }
    if (symbol === 'd')
      return String(calendarDatePart(date, 'day', locale, utc, calendarType)).padStart(width, '0')
    if (symbol === 'E')
      return formatWeekday(date, locale, width, utc)
    if (symbol === 'c' && width >= 3)
      return cldrDateLabel(locale, 'weekday', datePart(date, 'weekday', utc), width === 3 ? 'abbreviated' : width === 4 ? 'wide' : 'narrow', true) ?? formatWeekday(date, locale, width, utc)
    if (symbol === 'Y' || symbol === 'w') {
      const week = dateWeek(date, locale, utc)
      const value = symbol === 'Y' ? week.year : week.week
      if (symbol === 'w' && width >= 3) {
        const number = localizedNumber(value, locale, 2)
        return calendarWeekPattern(locale, width === 3 ? 'narrow' : 'wide').replace('{0}', number)
      }
      return localizedNumber(value, locale, width)
    }
    if (symbol === 'u' || symbol === 'c') {
      const { firstDay } = dateWeekConfiguration(locale)
      const weekday = datePart(date, 'weekday', utc)
      return localizedNumber((weekday - firstDay + 7) % 7 + 1, locale, width)
    }
    if (symbol === 'Q' || symbol === 'q') {
      const quarter = Math.floor((calendarDatePart(date, 'month', locale, utc, calendarType) - 1) / 3)
      if (width < 3)
        return localizedNumber(quarter + 1, locale, width)
      return cldrDateLabel(locale, 'quarter', quarter, width === 3 ? 'abbreviated' : width === 4 ? 'wide' : 'narrow', symbol === 'q') ?? String(quarter + 1)
    }
    if (symbol === 'H')
      return String(datePart(date, 'hour', utc)).padStart(width, '0')
    if (symbol === 'h')
      return String(datePart(date, 'hour', utc) % 12 || 12).padStart(width, '0')
    if (symbol === 'K')
      return String(datePart(date, 'hour', utc) % 12).padStart(width, '0')
    if (symbol === 'k')
      return String(datePart(date, 'hour', utc) || 24).padStart(width, '0')
    if (symbol === 'm')
      return String(datePart(date, 'minute', utc)).padStart(width, '0')
    if (symbol === 's')
      return String(datePart(date, 'second', utc)).padStart(width, '0')
    if (symbol === 'S')
      return String(datePart(date, 'millisecond', utc)).padStart(3, '0').slice(0, width)
    return formatDayPeriod(date, locale, utc)
  }).join('')
}

function regexEscape(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function regexLiteral(value: string): string {
  return value.split(/(\s+)/u).map(part => /^\s+$/u.test(part) ? '\\s+' : regexEscape(part)).join('')
}

function numericCapture(width: number): string {
  return width === 1 ? '([\\p{N}]{1,4})' : `([\\p{N}]{${width}})`
}

function localizedMonthIndex(value: string, locale: string, width: number, utc: boolean, calendarType?: JsonDateCalendarType, standalone = false): number | undefined {
  const monthStyle = width === 3 ? 'short' : width === 4 ? 'long' : 'narrow'
  if (!calendarType || calendarType === 'Gregorian') {
    const cldrWidth = width === 3 ? 'abbreviated' : width === 4 ? 'wide' : 'narrow'
    const labels = dateFormatLocaleData(locale).months[standalone ? 'standAlone' : 'format'][cldrWidth]
    const normalized = value.replace(/\.$/u, '').toLocaleLowerCase(locale)
    const index = labels?.findIndex(label => label.replace(/\.$/u, '').toLocaleLowerCase(locale) === normalized) ?? -1
    if (index >= 0)
      return index + 1
  }
  if (calendarType && calendarType !== 'Gregorian') {
    const start = makeDate(2025, 1, 1, utc)
    const end = makeDate(2028, 1, 1, utc)
    const daysToCheck = Math.ceil((end.getTime() - start.getTime()) / 86400000) + 2
    const formatter = new Intl.DateTimeFormat(locale, { month: monthStyle, calendar: intlCalendarNames[calendarType], ...(utc ? { timeZone: 'UTC' } : {}) })
    for (let offset = 0; offset < daysToCheck; offset++) {
      const candidate = new Date(start)
      if (utc)
        candidate.setUTCDate(candidate.getUTCDate() + offset)
      else
        candidate.setDate(candidate.getDate() + offset)
      if (candidate >= end)
        break
      const label = formatter.format(candidate)
      if (label.toLocaleLowerCase(locale) === value.toLocaleLowerCase(locale))
        return calendarFormatParts(candidate, locale, utc, calendarType).month
    }
    return undefined
  }
  for (let month = 1; month <= 12; month++) {
    const sample = makeDate(2020, month, 1, utc)
    const label = localizedPart(sample, { month: monthStyle }, locale, utc, 'month')
    if (label.toLocaleLowerCase(locale) === value.toLocaleLowerCase(locale))
      return month
  }
  return undefined
}

function localizedWeekdayIndex(value: string, locale: string, width: number, utc: boolean, standalone = false): number | undefined {
  const cldrWidth = width < 4 ? 'abbreviated' : width === 4 ? 'wide' : width === 5 ? 'narrow' : 'short'
  if (cldrWidth !== 'short') {
    const normalized = value.replace(/[.\s]/g, '').toLocaleLowerCase(locale)
    const labels = dateFormatLocaleData(locale).days[standalone ? 'standAlone' : 'format'][cldrWidth]
    const index = labels?.findIndex(label => label.replace(/[.\s]/g, '').toLocaleLowerCase(locale) === normalized) ?? -1
    if (index >= 0)
      return index
  }
  for (let weekday = 0; weekday < 7; weekday++) {
    const sample = makeDate(2023, 1, 1 + weekday, utc)
    const label = formatWeekday(sample, locale, width, utc)
    if (label.toLocaleLowerCase(locale) === value.toLocaleLowerCase(locale))
      return weekday
  }
  return undefined
}

function localizedDayPeriod(value: string, locale: string, utc: boolean): 'am' | 'pm' | undefined {
  for (const [hour, period] of [[1, 'am'], [13, 'pm']] as const) {
    const sample = makeDate(2023, 1, 1, utc, hour)
    const label = localizedPart(sample, { hour: 'numeric', hour12: true }, locale, utc, 'dayPeriod')
    if (label.toLocaleLowerCase(locale) === value.toLocaleLowerCase(locale))
      return period
  }
  return undefined
}

function buildPatternRegex(tokens: DatePatternToken[], locale: string): { regex: RegExp, fields: DateField[] } {
  const fields: DateField[] = []
  let source = '^'
  for (const token of tokens) {
    if (token.kind === 'literal') {
      source += regexLiteral(token.value)
      continue
    }
    fields.push(token)
    if (token.symbol === 'E' || token.symbol === 'a'
      || ((token.symbol === 'c') && token.width >= 3)
      || ((token.symbol === 'M' || token.symbol === 'L') && token.width >= 3)
      || ((token.symbol === 'Q' || token.symbol === 'q') && token.width >= 3)) {
      source += '(.+?)'
    }
    else if (token.symbol === 'M' || token.symbol === 'L' || token.symbol === 'd' || token.symbol === 'H' || token.symbol === 'h' || token.symbol === 'K' || token.symbol === 'k' || token.symbol === 'm' || token.symbol === 's') {
      source += token.width === 1 ? '([\\p{N}]{1,2})' : `([\\p{N}]{${token.width}})`
    }
    else if (token.symbol === 'w') {
      if (token.width >= 3) {
        const [before, after = ''] = calendarWeekPattern(locale, token.width === 3 ? 'narrow' : 'wide').split('{0}')
        source += `${regexEscape(before)}([\\p{N}]+)${regexEscape(after)}`
      }
      else {
        source += '([\\p{N}]{1,2})'
      }
    }
    else if (token.symbol === 'c' && token.width < 3) {
      source += token.width === 1 ? '([\\p{N}]{1,2})' : `([\\p{N}]{${token.width}})`
    }
    else if (token.symbol === 'S') {
      source += `([\\p{N}]{${token.width}})`
    }
    else {
      source += numericCapture(token.width)
    }
  }
  source += '$'
  return { regex: new RegExp(source, 'iu'), fields }
}

function parsePattern(value: string, tokens: DatePatternToken[], locale: string, utc: boolean, timeOnly = false, calendarType?: JsonDateCalendarType): Date | null {
  const { regex, fields } = buildPatternRegex(tokens, locale)
  const match = regex.exec(value)
  if (!match)
    return null

  let year = new Date().getFullYear()
  if (timeOnly)
    year = 1970
  else if (calendarType && calendarType !== 'Gregorian')
    year = calendarFormatParts(new Date(), locale, utc, calendarType).year
  let month = 1
  let day = 1
  let hour = 0
  let minute = 0
  let second = 0
  let millisecond = 0
  let hourSymbol: string | undefined
  let dayPeriod: 'am' | 'pm' | undefined
  let week: number | undefined
  let weekYear: number | undefined
  let weekday: number | undefined
  let dayNumberOfWeek: number | undefined
  let quarter: number | undefined
  let hasMonth = false
  let hasDay = false
  let hasWeek = false
  let captureIndex = 1

  for (const field of fields) {
    const captured = match[captureIndex++]!
    if (field.symbol === 'y') {
      const parsed = Number(asciiDigits(captured, locale))
      year = field.width === 2
        ? (parsed >= 50 ? 1900 + parsed : 2000 + parsed)
        : parsed
    }
    else if (field.symbol === 'Y') {
      const parsed = Number(asciiDigits(captured, locale))
      weekYear = field.width === 2
        ? (parsed >= 50 ? 1900 + parsed : 2000 + parsed)
        : parsed
    }
    else if (field.symbol === 'M' || field.symbol === 'L') {
      hasMonth = true
      month = field.width >= 3
        ? localizedMonthIndex(captured, locale, field.width, utc, calendarType, field.symbol === 'L') ?? 0
        : Number(asciiDigits(captured, locale))
    }
    else if (field.symbol === 'd') {
      hasDay = true
      day = Number(asciiDigits(captured, locale))
    }
    else if (field.symbol === 'H' || field.symbol === 'h' || field.symbol === 'K' || field.symbol === 'k') {
      hour = Number(captured)
      hourSymbol = field.symbol
    }
    else if (field.symbol === 'm') {
      minute = Number(captured)
    }
    else if (field.symbol === 's') {
      second = Number(captured)
    }
    else if (field.symbol === 'S') {
      millisecond = Number(asciiDigits(captured, locale).padEnd(3, '0').slice(0, 3))
    }
    else if (field.symbol === 'w') {
      week = Number(asciiDigits(captured, locale))
      hasWeek = true
    }
    else if (field.symbol === 'u' || (field.symbol === 'c' && field.width < 3)) {
      dayNumberOfWeek = Number(asciiDigits(captured, locale))
    }
    else if (field.symbol === 'Q' || field.symbol === 'q') {
      quarter = field.width < 3
        ? Number(asciiDigits(captured, locale)) - 1
        : localizedQuarterIndex(captured, locale, field.symbol === 'q')
      if (quarter === undefined)
        return null
    }
    else if (field.symbol === 'a') {
      dayPeriod = localizedDayPeriod(captured, locale, utc)
      if (!dayPeriod)
        return null
    }
    else if (field.symbol === 'E' || field.symbol === 'c') {
      weekday = localizedWeekdayIndex(captured, locale, field.width, utc, field.symbol === 'c')
      if (weekday === undefined)
        return null
    }
  }

  if (hourSymbol === 'h')
    hour = hour % 12 + (dayPeriod === 'pm' ? 12 : 0)
  else if (hourSymbol === 'K')
    hour += dayPeriod === 'pm' ? 12 : 0
  else if (hourSymbol === 'k' && hour === 24)
    hour = 0
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59 || millisecond < 0 || millisecond > 999)
    return null

  let date: Date
  if (quarter !== undefined && !hasMonth) {
    month = quarter * 3 + 1
    hasMonth = true
  }
  if (quarter !== undefined && (quarter < 0 || quarter > 3 || Math.floor((month - 1) / 3) !== quarter))
    return null

  if (hasWeek && !hasMonth && !hasDay) {
    if (!week || week > 53 || (dayNumberOfWeek !== undefined && (dayNumberOfWeek < 1 || dayNumberOfWeek > 7)))
      return null
    const targetWeekYear = weekYear ?? year
    const { firstDay } = dateWeekConfiguration(locale)
    const weekdayOffset = dayNumberOfWeek !== undefined
      ? dayNumberOfWeek - 1
      : weekday !== undefined ? (weekday - firstDay + 7) % 7 : 0
    date = makeDate(datePart(weekStartOfYear(targetWeekYear, locale, utc), 'year', utc), datePart(weekStartOfYear(targetWeekYear, locale, utc), 'month', utc), datePart(weekStartOfYear(targetWeekYear, locale, utc), 'day', utc) + (week - 1) * 7 + weekdayOffset, utc, hour, minute, second, millisecond)
    const actualWeek = dateWeek(date, locale, utc)
    if (actualWeek.week !== week || actualWeek.year !== targetWeekYear)
      return null
  }
  else {
    date = resolveCalendarDate(year, month, day, locale, utc, calendarType) ?? new Date(Number.NaN)
    if (!Number.isFinite(date.getTime()))
      return null
    if (hour || minute || second || millisecond) {
      if (utc)
        date.setUTCHours(hour, minute, second, millisecond)
      else
        date.setHours(hour, minute, second, millisecond)
    }
  }

  if (weekday !== undefined && datePart(date, 'weekday', utc) !== weekday)
    return null
  if (dayNumberOfWeek !== undefined) {
    const { firstDay } = dateWeekConfiguration(locale)
    if ((datePart(date, 'weekday', utc) - firstDay + 7) % 7 + 1 !== dayNumberOfWeek)
      return null
  }
  return date
}

function styleTokens(locale: string, style: JsonDateFormatStyle, utc: boolean, includeTime = false, timeOnly = false, calendarType?: JsonDateCalendarType): DatePatternToken[] {
  const sample = makeDate(2003, 2, 1, utc, 13, 5, 9)
  const formatter = new Intl.DateTimeFormat(locale, {
    ...(!timeOnly ? { dateStyle: style } : {}),
    ...(includeTime || timeOnly ? { timeStyle: style } : {}),
    calendar: calendarType ? intlCalendarNames[calendarType] : 'gregory',
    ...(utc ? { timeZone: 'UTC' } : {}),
  })
  const hourCycle = formatter.resolvedOptions().hourCycle
  const hourSymbol = hourCycle === 'h11' || hourCycle === 'h12' ? 'h' : 'H'
  return formatter.formatToParts(sample).flatMap<DatePatternToken>((part) => {
    if (part.type === 'literal')
      return [{ kind: 'literal', value: part.value } as DateLiteral]
    if (part.type === 'year')
      return [{ kind: 'field', symbol: 'y', width: part.value.length === 2 ? 2 : 4 } as DateField]
    if (part.type === 'month') {
      const numeric = /^\d+$/.test(part.value)
      return [{ kind: 'field', symbol: 'M', width: numeric ? part.value.length : part.value.length <= 3 ? 3 : 4 } as DateField]
    }
    if (part.type === 'day')
      return [{ kind: 'field', symbol: 'd', width: part.value.length > 1 ? 2 : 1 } as DateField]
    if (part.type === 'weekday')
      return [{ kind: 'field', symbol: 'E', width: part.value.length > 3 ? 4 : 3 } as DateField]
    if (part.type === 'hour')
      return [{ kind: 'field', symbol: hourSymbol, width: part.value.length > 1 ? 2 : 1 } as DateField]
    if (part.type === 'minute')
      return [{ kind: 'field', symbol: 'm', width: part.value.length > 1 ? 2 : 1 } as DateField]
    if (part.type === 'second')
      return [{ kind: 'field', symbol: 's', width: part.value.length > 1 ? 2 : 1 } as DateField]
    if (part.type === 'dayPeriod')
      return [{ kind: 'field', symbol: 'a', width: 1 } as DateField]
    return []
  })
}

function isValidDate(value: unknown): value is Date {
  return value instanceof Date && Number.isFinite(value.getTime())
}

function createDateCodec(options: JsonDateSourceFormatOptions & { style?: JsonDateFormatStyle, calendarType?: JsonDateCalendarType }, includeTime = false, timeOnly = false): {
  format: (value: Date) => string
  parse: (value: unknown) => Date | null
} {
  const locale = options.locale
  const utc = options.UTC ?? false
  const pattern = options.pattern
  const tokens = pattern ? tokenizePattern(pattern) : styleTokens(locale ?? new Intl.DateTimeFormat().resolvedOptions().locale, options.style ?? 'medium', utc, includeTime, timeOnly, options.calendarType)
  const localeValue = locale ?? new Intl.DateTimeFormat().resolvedOptions().locale
  const formatter = pattern
    ? undefined
    : new Intl.DateTimeFormat(localeValue, {
        ...(!timeOnly ? { dateStyle: options.style ?? 'medium' } : {}),
        ...(includeTime || timeOnly ? { timeStyle: options.style ?? 'medium' } : {}),
        calendar: options.calendarType ? intlCalendarNames[options.calendarType] : 'gregory',
        ...(utc ? { timeZone: 'UTC' } : {}),
      })

  return {
    format(date) {
      if (!isValidDate(date))
        throw dateError('FormatException', `Cannot format date: ${String(date)} is not a valid Date`)
      return formatter ? formatter.format(date) : formatPattern(date, tokens, localeValue, utc, options.calendarType)
    },
    parse(value) {
      if (value == null || value === '')
        return null
      const parsed = parsePattern(String(value), tokens, localeValue, utc, timeOnly, options.calendarType)
      return parsed && isValidDate(parsed) ? parsed : null
    },
  }
}

function parseTimestamp(value: unknown): Date {
  let timestamp: number
  if (typeof value === 'number') {
    timestamp = value
  }
  else {
    const stringValue = String(value)
    if (!stringValue.trim() || Number.isNaN(Number(stringValue)))
      throw dateError('FormatException', `Cannot format date: ${stringValue} is not a valid Timestamp`)
    timestamp = Number.parseInt(stringValue, 10)
  }
  const date = new Date(timestamp)
  if (!isValidDate(date))
    throw dateError('FormatException', `Cannot format date: ${String(value)} is not a valid Timestamp`)
  return date
}

function createJsonDateLikeType(
  formatOptions: JsonDateFormatOptions,
  constraints: JsonDateTypeConstraints,
  includeTime: boolean,
  timeOnly = false,
): JsonDatePropertyType {
  const typeName = timeOnly ? 'Time' : includeTime ? 'DateTime' : 'Date'
  const output = createDateCodec(formatOptions, includeTime, timeOnly)
  const sourceOptions = formatOptions.source
  const sourcePattern = sourceOptions
    ? Object.keys(sourceOptions).length === 0 && !includeTime && !timeOnly ? 'yyyy-MM-dd' : sourceOptions.pattern
    : undefined
  const timestampSource = sourcePattern === 'timestamp'
  const input = sourceOptions && !timestampSource
    ? createDateCodec({ ...sourceOptions, locale: sourceOptions.locale ?? formatOptions.locale, ...(sourcePattern ? { pattern: sourcePattern } : {}) }, includeTime, timeOnly)
    : undefined

  const parseModelValue = (value: unknown): Date | null => {
    if (timestampSource)
      return value == null || value === '' ? null : parseTimestamp(value)
    if (input)
      return input.parse(value)
    if (isValidDate(value))
      return value
    return output.parse(value)
  }

  const formatSample = () => output.format(makeDate(2003, 2, 1, formatOptions.UTC ?? false))
  const parseExternal = (value: unknown): Date => {
    const date = output.parse(value)
    if (!date)
      throw dateError('ParseException', `Enter a valid ${timeOnly ? 'time' : includeTime ? 'date and time' : 'date'} in the following format: ${formatSample()}`)
    return date
  }

  const constraintDate = (value: Date | string | number): Date => {
    if (timestampSource)
      return parseTimestamp(value)
    if (input) {
      const parsed = input.parse(value)
      if (!parsed)
        throw dateError('FormatException', `Cannot parse date constraint: ${String(value)}`)
      return parsed
    }
    if (isValidDate(value))
      return value
    const parsed = output.parse(value)
    if (!parsed)
      throw dateError('FormatException', `Cannot parse date constraint: ${String(value)}`)
    return parsed
  }

  const copiedFormatOptions = {
    ...formatOptions,
    ...(sourceOptions ? { source: { ...sourceOptions } } : {}),
  }
  const copiedConstraints = { ...constraints }

  return {
    getName: () => `sap.ui.model.type.${typeName}`,
    getFormatOptions: () => ({ ...copiedFormatOptions, ...(copiedFormatOptions.source ? { source: { ...copiedFormatOptions.source } } : {}) }),
    getConstraints: () => ({ ...copiedConstraints }),
    getOutputPattern: () => formatOptions.pattern,
    oFormatOptions: copiedFormatOptions,
    oConstraints: copiedConstraints,
    ...(input ? { oInputFormat: input } : {}),
    oOutputFormat: { format: (value: Date) => output.format(value), oFormatOptions: copiedFormatOptions },
    formatValue(value, targetType) {
      if (targetType !== 'string' && targetType !== 'any')
        throw dateError('FormatException', `Don't know how to format ${typeName} to ${targetType}`)
      if (value == null)
        return ''
      if (input && value === '')
        return ''
      const date = parseModelValue(value)
      if (!date)
        throw dateError('FormatException', `Cannot format ${timeOnly ? 'time' : includeTime ? 'date and time' : 'date'}: ${String(value)} has the wrong format`)
      return output.format(date)
    },

    parseValue(value, sourceType) {
      if (sourceType !== 'string')
        throw dateError('ParseException', `Don't know how to parse ${typeName} from ${sourceType}`)
      if (value === '')
        return null
      const date = parseExternal(value)
      if (timestampSource)
        return date.getTime()
      if (input)
        return input.format(date)
      return date
    },

    validateValue(value) {
      const bounds = Object.entries(constraints).filter((entry): entry is ['minimum' | 'maximum', Date | string | number] => entry[1] !== undefined)
      if (!bounds.length)
        return

      let date: Date
      if (timestampSource) {
        date = parseTimestamp(value)
      }
      else if (input) {
        const parsed = input.parse(value)
        if (!parsed)
          throw dateError('FormatException', `Cannot validate ${timeOnly ? 'time' : 'date'}: ${String(value)} has the wrong format`)
        date = parsed
      }
      else if (isValidDate(value)) {
        date = value
      }
      else {
        const parsed = output.parse(value)
        if (!parsed)
          throw dateError('FormatException', `Cannot validate ${timeOnly ? 'time' : 'date'}: ${String(value)} has the wrong format`)
        date = parsed
      }

      const violated: string[] = []
      const messages: string[] = []
      for (const [name, boundValue] of bounds) {
        const bound = constraintDate(boundValue)
        const formatted = output.format(bound)
        if (name === 'minimum' && date < bound) {
          violated.push(name)
          messages.push(`Enter a ${timeOnly ? 'time' : includeTime ? 'date and time' : 'date'} after ${formatted}`)
        }
        else if (name === 'maximum' && date > bound) {
          violated.push(name)
          messages.push(`Enter a ${timeOnly ? 'time' : includeTime ? 'date and time' : 'date'} before ${formatted}`)
        }
      }
      if (violated.length)
        throw new JsonSimpleTypeError('ValidateException', messages.join('. '), violated)
    },

    getModelFormat() {
      if (!sourceOptions)
        return { format: value => value, parse: value => value }
      if (timestampSource) {
        return {
          format: value => isValidDate(value) ? value.getTime() : null,
          parse: value => value == null ? null : parseTimestamp(value),
        }
      }
      return {
        format: value => isValidDate(value) ? input!.format(value) : null,
        parse: value => input!.parse(value),
      }
    },
  }
}

/** Vue-first port of `sap.ui.model.type.Date` source conversion and range validation. */
export function createJsonDateType(
  formatOptions: JsonDateFormatOptions = {},
  constraints: JsonDateTypeConstraints = {},
): JsonDatePropertyType {
  return createJsonDateLikeType(formatOptions, constraints, false)
}

/** Vue-first port of `sap.ui.model.type.DateTime`, including its Date inheritance and DateTimeFormat output. */
export function createJsonDateTimeType(
  formatOptions: JsonDateTimeFormatOptions = {},
  constraints: JsonDateTypeConstraints = {},
): JsonDatePropertyType {
  return createJsonDateLikeType(formatOptions, constraints, true)
}

/** Vue-first port of `sap.ui.model.type.Time`, using locale time styles and optional source conversion. */
export function createJsonTimeType(
  formatOptions: JsonDateFormatOptions = {},
  constraints: JsonDateTypeConstraints = {},
): JsonPropertyType {
  return createJsonDateLikeType(formatOptions, constraints, false, true)
}
