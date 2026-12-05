import type { JsonPropertyType } from './jsonModel'
import { createJsonDateTimeType, createJsonDateType, createJsonTimeType } from './jsonDateTypes'
import { createJsonFloatType, createJsonIntegerType } from './jsonNumberTypes'
import { createJsonBooleanType, createJsonStringType } from './jsonSimpleTypes'

interface Ui5FilterTypeConfiguration {
  type?: unknown
  formatOptions?: unknown
  constraints?: unknown
}

type Ui5FilterTypeFactory = (formatOptions: Record<string, unknown>, constraints: Record<string, unknown>) => JsonPropertyType

const typeFactories: Record<string, Ui5FilterTypeFactory> = {
  Boolean: () => createJsonBooleanType(),
  Date: (formatOptions, constraints) => createJsonDateType(formatOptions as never, constraints as never),
  DateTime: (formatOptions, constraints) => createJsonDateTimeType(formatOptions as never, constraints as never),
  Float: (formatOptions, constraints) => createJsonFloatType(formatOptions as never, constraints as never),
  Integer: (formatOptions, constraints) => createJsonIntegerType(formatOptions as never, constraints as never),
  String: (_formatOptions, constraints) => createJsonStringType(constraints as never),
  Time: (formatOptions, constraints) => createJsonTimeType(formatOptions as never, constraints as never),
}

const resolvedTypeCache = new Map<string, JsonPropertyType | null>()
const ui5StringFilterTypeMarker = Symbol('ui5StringFilterType')

function normalizeObjectLiteral(source: string): Record<string, unknown> {
  let normalized = ''
  let previousSignificant = ''

  for (let index = 0; index < source.length;) {
    const character = source[index]!

    if (character === '"') {
      const start = index++
      while (index < source.length) {
        if (source[index] === '\\') {
          index += 2
          continue
        }
        if (source[index++] === '"')
          break
      }
      const token = source.slice(start, index)
      normalized += token
      previousSignificant = 'v'
      continue
    }

    if (character === '\'') {
      index++
      let value = ''
      while (index < source.length && source[index] !== '\'') {
        const current = source[index++]!
        if (current !== '\\') {
          value += current
          continue
        }
        const escaped = source[index++]
        switch (escaped) {
          case 'n':
            value += '\n'
            break
          case 'r':
            value += '\r'
            break
          case 't':
            value += '\t'
            break
          case 'b':
            value += '\b'
            break
          case 'f':
            value += '\f'
            break
          case '\n':
            break
          case '\r':
            if (source[index] === '\n') {
              index++
            }
            break
          case 'u': {
            const code = source.slice(index, index + 4)
            if (!/^[\da-f]{4}$/i.test(code))
              throw new SyntaxError('Invalid Unicode escape in UI5 type configuration')
            value += String.fromCharCode(Number.parseInt(code, 16))
            index += 4
            break
          }
          default:
            if (escaped !== undefined)
              value += escaped
        }
      }
      if (source[index] !== '\'')
        throw new SyntaxError('Unterminated string in UI5 type configuration')
      index++
      normalized += JSON.stringify(value)
      previousSignificant = 'v'
      continue
    }

    if (/[A-Z_$]/i.test(character)) {
      const start = index++
      while (index < source.length && /[\w$]/.test(source[index]!))
        index++
      const identifier = source.slice(start, index)
      let lookahead = index
      while (/\s/.test(source[lookahead] ?? ''))
        lookahead++
      if ((previousSignificant === '{' || previousSignificant === ',') && source[lookahead] === ':')
        normalized += JSON.stringify(identifier)
      else
        normalized += identifier
      previousSignificant = identifier === 'true' || identifier === 'false' || identifier === 'null' ? 'v' : identifier
      continue
    }

    normalized += character
    if (!/\s/.test(character))
      previousSignificant = character
    index++
  }

  const parsed: unknown = JSON.parse(normalized)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
    throw new TypeError('UI5 type configuration must be an object literal')
  return parsed as Record<string, unknown>
}

function typeNameFromString(value: string): { name: string, config: Ui5FilterTypeConfiguration } {
  const trimmed = value.trim()
  if (!trimmed.startsWith('{'))
    return { name: trimmed, config: { type: trimmed } }
  const config = normalizeObjectLiteral(trimmed) as Ui5FilterTypeConfiguration
  return { name: typeof config.type === 'string' ? config.type : '', config }
}

/** Resolve OpenUI5 simple model type names/config strings to the local Vue type ports. */
export function resolveUi5FilterType(value: unknown): unknown {
  if (typeof value !== 'string')
    return value

  const trimmed = value.trim()
  const cached = resolvedTypeCache.get(trimmed)
  if (cached !== undefined)
    return cached

  let resolved: JsonPropertyType | null = null
  try {
    const { name, config } = typeNameFromString(trimmed)
    const match = name.match(/^(?:sap\.ui\.model\.type\.|sap\/ui\/model\/type\/)?([A-Za-z]\w*)$/)
    const factory = match ? typeFactories[match[1]!] : undefined
    if (factory) {
      const formatOptions = config.formatOptions && typeof config.formatOptions === 'object' && !Array.isArray(config.formatOptions)
        ? config.formatOptions as Record<string, unknown>
        : {}
      const constraints = config.constraints && typeof config.constraints === 'object' && !Array.isArray(config.constraints)
        ? config.constraints as Record<string, unknown>
        : {}
      resolved = factory(formatOptions, constraints)
      if (match?.[1] === 'String')
        Object.defineProperty(resolved, ui5StringFilterTypeMarker, { value: true })
    }
  }
  catch {
    resolved = null
  }

  resolvedTypeCache.set(trimmed, resolved)
  return resolved
}

/** Matches OpenUI5's `oType instanceof StringType` decision for menu filter parsing. */
export function isUi5StringFilterType(value: unknown): boolean {
  if (typeof value !== 'object' || value === null)
    return false
  return Boolean((value as { [ui5StringFilterTypeMarker]?: boolean })[ui5StringFilterTypeMarker]
    || Object.getPrototypeOf(value)?.constructor?.name === 'StringType')
}
