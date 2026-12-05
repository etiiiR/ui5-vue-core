import type { JsonPropertyType } from './jsonModel'
import { JsonSimpleTypeError } from './jsonSimpleTypes'

export type JsonNumberRoundingMode = 'HALF_AWAY_FROM_ZERO' | 'TOWARDS_ZERO'

export interface JsonNumberSourceFormatOptions {
  locale?: string
  groupingEnabled?: boolean
  groupingSeparator?: string
  decimalSeparator?: string
  parseAsString?: boolean
}

export interface JsonNumberFormatOptions extends JsonNumberSourceFormatOptions {
  minIntegerDigits?: number
  maxIntegerDigits?: number
  minFractionDigits?: number
  maxFractionDigits?: number
  parseAsString?: boolean
  preserveDecimals?: boolean
  roundingMode?: JsonNumberRoundingMode
  source?: JsonNumberSourceFormatOptions
  /** OpenUI5 rejects this legacy option for Float and Integer types. */
  decimalPadding?: number
}

export interface JsonNumberTypeConstraints {
  minimum?: number
  maximum?: number
}

interface NumberSymbols {
  decimal: string
  group: string
  minus: string
  plus: string
  digits: Map<string, string>
}

interface NumberFormatAdapter {
  format: (value: number) => string
  parse: (value: unknown) => number | string
}

function numberSymbols(locale?: string): NumberSymbols {
  const plain = new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits: 2 })
  const grouped = new Intl.NumberFormat(locale, { useGrouping: true, maximumFractionDigits: 2 })
  const decimal = plain.formatToParts(1.1).find(part => part.type === 'decimal')?.value ?? '.'
  const group = grouped.formatToParts(12345).find(part => part.type === 'group')?.value ?? ','
  const minus = plain.formatToParts(-1).find(part => part.type === 'minusSign')?.value ?? '-'
  const plusParts = new Intl.NumberFormat(locale, { useGrouping: false, signDisplay: 'always' }).formatToParts(1)
  const plus = plusParts.find(part => part.type === 'plusSign')?.value ?? '+'
  const digitFormatter = new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits: 0 })
  const digits = new Map<string, string>()
  for (let digit = 0; digit < 10; digit++) {
    const localized = digitFormatter.formatToParts(digit).find(part => part.type === 'integer')?.value
    if (localized)
      digits.set(localized, String(digit))
  }
  return { decimal, group, minus, plus, digits }
}

function createNumberFormatAdapter(
  options: JsonNumberSourceFormatOptions & Pick<JsonNumberFormatOptions, 'minIntegerDigits' | 'maxIntegerDigits' | 'minFractionDigits' | 'maxFractionDigits' | 'roundingMode'>,
  integer: boolean,
  parseAsString = false,
): NumberFormatAdapter {
  const symbols = numberSymbols(options.locale)
  const formatter = new Intl.NumberFormat(options.locale, {
    useGrouping: options.groupingEnabled ?? !integer,
    minimumIntegerDigits: options.minIntegerDigits ?? 1,
    minimumFractionDigits: options.minFractionDigits ?? 0,
    maximumFractionDigits: options.maxFractionDigits ?? (integer ? 0 : 99),
    roundingMode: options.roundingMode === 'TOWARDS_ZERO' ? 'trunc' : 'halfExpand',
  })
  const decimalSeparator = options.decimalSeparator ?? symbols.decimal
  const groupingSeparator = options.groupingSeparator ?? symbols.group

  return {
    format(value) {
      const maxIntegerDigits = options.maxIntegerDigits ?? 99
      if (Number.isFinite(value) && Math.trunc(Math.abs(value)).toString().length > maxIntegerDigits)
        return '?'.repeat(maxIntegerDigits)

      let result = formatter.format(value)
      if (symbols.group !== groupingSeparator)
        result = result.replaceAll(symbols.group, groupingSeparator)
      if (symbols.decimal !== decimalSeparator)
        result = result.replaceAll(symbols.decimal, decimalSeparator)
      return result
    },

    parse(value) {
      const original = String(value).trim()
      if (!original)
        return Number.NaN

      let normalized = original
      for (const [localized, ascii] of symbols.digits)
        normalized = normalized.replaceAll(localized, ascii)
      if (symbols.minus !== '-')
        normalized = normalized.replaceAll(symbols.minus, '-')
      if (symbols.plus !== '+')
        normalized = normalized.replaceAll(symbols.plus, '+')
      if (groupingSeparator)
        normalized = normalized.replaceAll(groupingSeparator, '')
      if (decimalSeparator !== '.')
        normalized = normalized.replaceAll(decimalSeparator, '.')

      if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(normalized))
        return Number.NaN
      const parsed = Number(normalized)
      if (!Number.isFinite(parsed))
        return Number.NaN
      if (parseAsString)
        return String(parsed)
      return parsed
    },
  }
}

function sourceFormatOptions(options: JsonNumberFormatOptions, integer: boolean): JsonNumberSourceFormatOptions | undefined {
  if (!options.source)
    return undefined
  if (Object.keys(options.source).length === 0) {
    return {
      groupingEnabled: false,
      groupingSeparator: ',',
      decimalSeparator: '.',
    }
  }
  return { groupingEnabled: !integer, ...options.source }
}

function validateNumber(
  value: unknown,
  constraints: JsonNumberTypeConstraints,
  formatValue: (value: number) => string,
): void {
  const number = Number(value)
  const violations: string[] = []
  const messages: string[] = []
  if (constraints.minimum !== undefined && number < constraints.minimum) {
    violations.push('minimum')
    messages.push(`Enter a number greater than or equal to ${formatValue(constraints.minimum)}`)
  }
  if (constraints.maximum !== undefined && number > constraints.maximum) {
    violations.push('maximum')
    messages.push(`Enter a number less than or equal to ${formatValue(constraints.maximum)}`)
  }
  if (violations.length) {
    const message = messages.length === 1 ? messages[0]! : messages.map(item => `${item}.`).join(' ')
    throw new JsonSimpleTypeError('ValidateException', message, violations)
  }
}

function createNumberType(
  typeName: 'Float' | 'Integer',
  formatOptions: JsonNumberFormatOptions = {},
  constraints: JsonNumberTypeConstraints = {},
): JsonPropertyType {
  const integer = typeName === 'Integer'
  if (formatOptions.decimalPadding !== undefined)
    throw new Error('The decimalPadding format option is not supported by sap.ui.model.type.Float or Integer.')

  const preserveDecimals = formatOptions.preserveDecimals ?? !integer
  const outputOptions: JsonNumberFormatOptions = {
    ...formatOptions,
    groupingEnabled: formatOptions.groupingEnabled ?? !integer,
    maxFractionDigits: preserveDecimals ? 99 : formatOptions.maxFractionDigits ?? (integer ? 0 : 99),
    roundingMode: formatOptions.roundingMode ?? (integer ? 'TOWARDS_ZERO' : 'HALF_AWAY_FROM_ZERO'),
  }
  const outputFormat = createNumberFormatAdapter(outputOptions, integer, outputOptions.parseAsString)
  const sourceOptions = sourceFormatOptions(formatOptions, integer)
  const inputFormat = sourceOptions
    ? createNumberFormatAdapter({ ...outputOptions, ...sourceOptions }, integer, sourceOptions.parseAsString ?? outputOptions.parseAsString)
    : undefined

  const asNumber = (value: unknown) => typeof value === 'number' ? value : Number(value)
  const parseFormattedValue = (value: unknown, format: NumberFormatAdapter) => format.parse(value)
  const formatExternalValue = (value: unknown) => outputFormat.format(asNumber(value))

  return {
    formatValue(value, targetType) {
      if (value == null)
        return null
      const modelValue = inputFormat ? parseFormattedValue(value, inputFormat) : value
      if (inputFormat && (typeof modelValue === 'number' ? Number.isNaN(modelValue) : !Number.isFinite(Number(modelValue))))
        throw new JsonSimpleTypeError('FormatException', `Cannot format ${typeName.toLowerCase()}: ${String(value)} has the wrong format`)

      switch (targetType) {
        case 'string': return formatExternalValue(modelValue)
        case 'any':
        case 'float': return modelValue
        case 'int': return integer ? modelValue : Math.floor(asNumber(modelValue))
        default: throw new JsonSimpleTypeError('FormatException', `Don't know how to format ${typeName} to ${targetType}`)
      }
    },

    parseValue(value, sourceType) {
      let parsed: unknown
      if (sourceType === 'string') {
        parsed = parseFormattedValue(value, outputFormat)
        if (typeof parsed === 'number' && Number.isNaN(parsed)) {
          const message = integer ? 'Enter a number without decimals.' : 'Enter a valid number'
          throw new JsonSimpleTypeError('ParseException', message)
        }
      }
      else if (sourceType === 'float' || sourceType === 'int') {
        parsed = value
      }
      else {
        throw new JsonSimpleTypeError('ParseException', `Don't know how to parse ${typeName} from ${sourceType}`)
      }

      if (integer) {
        const numericValue = asNumber(parsed)
        if (!Number.isFinite(numericValue) || Math.floor(numericValue) !== numericValue)
          throw new JsonSimpleTypeError('ParseException', 'Enter a number without decimals.')
        parsed = numericValue
      }
      if (outputOptions.parseAsString)
        parsed = String(parsed)
      return inputFormat ? inputFormat.format(asNumber(parsed)) : parsed
    },

    validateValue(value) {
      const modelValue = inputFormat ? parseFormattedValue(value, inputFormat) : value
      validateNumber(modelValue, constraints, formatExternalValue)
    },
  }
}

/** Vue-first port of `sap.ui.model.type.Integer` using locale-aware number formatting. */
export function createJsonIntegerType(formatOptions: JsonNumberFormatOptions = {}, constraints: JsonNumberTypeConstraints = {}): JsonPropertyType {
  return createNumberType('Integer', formatOptions, constraints)
}

/** Vue-first port of `sap.ui.model.type.Float` using locale-aware number formatting. */
export function createJsonFloatType(formatOptions: JsonNumberFormatOptions = {}, constraints: JsonNumberTypeConstraints = {}): JsonPropertyType {
  return createNumberType('Float', formatOptions, constraints)
}
