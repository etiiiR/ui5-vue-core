import type { JsonPropertyType } from './jsonModel'

export type JsonSimpleTypeErrorName = 'FormatException' | 'ParseException' | 'ValidateException'

/** Error shape used by the Vue ports of sap.ui.model.type simple types. */
export class JsonSimpleTypeError extends Error {
  readonly violatedConstraints: string[]

  constructor(name: JsonSimpleTypeErrorName, message: string, violatedConstraints: string[] = []) {
    super(message)
    this.name = name
    this.violatedConstraints = violatedConstraints
  }
}

export interface JsonStringTypeConstraints {
  maxLength?: number
  minLength?: number
  startsWith?: string
  startsWithIgnoreCase?: string
  endsWith?: string
  endsWithIgnoreCase?: string
  contains?: string
  equals?: string
  search?: RegExp | string
}

type JsonSimpleTypePrimitive = 'any' | 'boolean' | 'float' | 'int' | 'string'

function unsupportedTarget(name: 'Boolean' | 'String', direction: 'format' | 'parse', type: string): JsonSimpleTypeError {
  const message = direction === 'format'
    ? `Don't know how to format ${name} to ${type}`
    : `Don't know how to parse ${name} from ${type}`
  return new JsonSimpleTypeError(direction === 'format' ? 'FormatException' : 'ParseException', message)
}

function localizedConstraintMessage(name: string, value?: unknown): string {
  switch (name) {
    case 'maxLength': return `Enter a value with no more than ${String(value)} characters`
    case 'minLength': return `Enter a value with at least ${String(value)} characters`
    case 'startsWith':
    case 'startsWithIgnoreCase': return `Enter a value starting with "${String(value)}"`
    case 'endsWith':
    case 'endsWithIgnoreCase': return `Enter a value ending with "${String(value)}"`
    case 'contains': return `Enter a value containing "${String(value)}"`
    case 'equals': return `Enter "${String(value)}"`
    case 'search': return 'Enter a value matching the required pattern'
    default: return `Invalid value for ${name}`
  }
}

/** Vue-first port of `sap.ui.model.type.String` formatting and validation. */
export function createJsonStringType(constraints: JsonStringTypeConstraints = {}): JsonPropertyType {
  const searchPattern = typeof constraints.search === 'string'
    ? new RegExp(constraints.search)
    : constraints.search

  return {
    formatValue(value, targetType) {
      if (value == null)
        return null

      const primitive = targetType as JsonSimpleTypePrimitive
      switch (primitive) {
        case 'any':
        case 'string': return value
        case 'int': {
          const result = Number.parseInt(String(value))
          if (Number.isNaN(result))
            throw new JsonSimpleTypeError('FormatException', `${String(value)} is not a valid int value`)
          return result
        }
        case 'float': {
          const result = Number.parseFloat(String(value))
          if (Number.isNaN(result))
            throw new JsonSimpleTypeError('FormatException', `${String(value)} is not a valid float value`)
          return result
        }
        case 'boolean': {
          const text = String(value)
          if (text.toLowerCase() === 'true' || text === 'X')
            return true
          if (text.toLowerCase() === 'false' || text === '')
            return false
          throw new JsonSimpleTypeError('FormatException', `${text} is not a valid boolean value`)
        }
        default: throw unsupportedTarget('String', 'format', targetType)
      }
    },

    parseValue(value, sourceType) {
      const primitive = sourceType as JsonSimpleTypePrimitive
      switch (primitive) {
        case 'string': return value
        case 'boolean':
        case 'int':
        case 'float':
          if (value == null)
            throw new JsonSimpleTypeError('ParseException', `Cannot parse null as String from ${sourceType}`)
          return value.toString()
        default: throw unsupportedTarget('String', 'parse', sourceType)
      }
    },

    validateValue(value) {
      if (Object.keys(constraints).length === 0)
        return

      const text = value == null ? '' : String(value)
      const violations: string[] = []
      const messages: string[] = []
      const check = (name: keyof JsonStringTypeConstraints, invalid: boolean, parameter?: unknown) => {
        if (invalid) {
          violations.push(name)
          messages.push(localizedConstraintMessage(name, parameter))
        }
      }

      if (constraints.maxLength !== undefined)
        check('maxLength', text.length > constraints.maxLength, constraints.maxLength)
      if (constraints.minLength !== undefined)
        check('minLength', text.length < constraints.minLength, constraints.minLength)
      if (constraints.startsWith !== undefined)
        check('startsWith', !(constraints.startsWith.length > 0 && text.startsWith(constraints.startsWith)), constraints.startsWith)
      if (constraints.startsWithIgnoreCase !== undefined)
        check('startsWithIgnoreCase', !(constraints.startsWithIgnoreCase.length > 0 && text.toLowerCase().startsWith(constraints.startsWithIgnoreCase.toLowerCase())), constraints.startsWithIgnoreCase)
      if (constraints.endsWith !== undefined)
        check('endsWith', !(constraints.endsWith.length > 0 && text.endsWith(constraints.endsWith)), constraints.endsWith)
      if (constraints.endsWithIgnoreCase !== undefined)
        check('endsWithIgnoreCase', !(constraints.endsWithIgnoreCase.length > 0 && text.toLowerCase().endsWith(constraints.endsWithIgnoreCase.toLowerCase())), constraints.endsWithIgnoreCase)
      if (constraints.contains !== undefined)
        check('contains', !text.includes(constraints.contains), constraints.contains)
      if (constraints.equals !== undefined)
        check('equals', text !== constraints.equals, constraints.equals)
      if (searchPattern !== undefined)
        check('search', text.search(searchPattern) === -1)

      if (violations.length) {
        const message = messages.length === 1
          ? messages[0]!
          : messages.map(item => item.endsWith('.') ? item : `${item}.`).join(' ')
        throw new JsonSimpleTypeError('ValidateException', message, violations)
      }
    },
  }
}

/** Vue-first port of `sap.ui.model.type.Boolean` primitive conversions. */
export function createJsonBooleanType(): JsonPropertyType {
  return {
    formatValue(value, targetType) {
      if (value == null)
        return null
      switch (targetType as JsonSimpleTypePrimitive) {
        case 'any':
        case 'boolean': return value
        case 'string': return value.toString()
        default: throw unsupportedTarget('Boolean', 'format', targetType)
      }
    },

    parseValue(value, sourceType) {
      switch (sourceType as JsonSimpleTypePrimitive) {
        case 'boolean': return value
        case 'string': {
          const text = String(value)
          if (text.toLowerCase() === 'true' || text === 'X')
            return true
          if (text.toLowerCase() === 'false' || text === '' || text === ' ')
            return false
          throw new JsonSimpleTypeError('ParseException', 'Enter a valid Boolean value')
        }
        default: throw unsupportedTarget('Boolean', 'parse', sourceType)
      }
    },

    validateValue() {},
  }
}
