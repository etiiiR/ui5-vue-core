import type { JsonDateFormatOptions, JsonDateTimeFormatOptions, JsonDateTypeConstraints, JsonNumberFormatOptions, JsonNumberTypeConstraints, JsonPropertyType, JsonSimpleTypeErrorName, JsonStringTypeConstraints } from '../src/index'
import { createJsonBooleanType, createJsonDateTimeType, createJsonDateType, createJsonFloatType, createJsonIntegerType, createJsonStringType, JsonSimpleTypeError } from '../src/index'

export function jsonPrimitiveTypesStayPubliclyTyped(constraints: JsonStringTypeConstraints) {
  const stringType: JsonPropertyType = createJsonStringType(constraints)
  const booleanType: JsonPropertyType = createJsonBooleanType()
  const dateOptions: JsonDateFormatOptions = { locale: 'de-DE', source: { pattern: 'yyyy-MM-dd' } }
  const dateConstraints: JsonDateTypeConstraints = { minimum: '2020-01-01' }
  const dateType: JsonPropertyType = createJsonDateType(dateOptions, dateConstraints)
  const dateTimeOptions: JsonDateTimeFormatOptions = { locale: 'en-US', pattern: 'yyyy-MM-dd\'T\'HH:mm:ss' }
  const dateTimeType: JsonPropertyType = createJsonDateTimeType(dateTimeOptions, dateConstraints)
  const numberOptions: JsonNumberFormatOptions = { locale: 'de-DE', groupingEnabled: true, source: { decimalSeparator: ',' } }
  const numberConstraints: JsonNumberTypeConstraints = { minimum: 0, maximum: 100 }
  const integerType: JsonPropertyType = createJsonIntegerType(numberOptions, numberConstraints)
  const floatType: JsonPropertyType = createJsonFloatType(numberOptions, numberConstraints)
  const errorName: JsonSimpleTypeErrorName = 'ValidateException'
  const error = new JsonSimpleTypeError(errorName, 'Invalid value', ['maxLength'])
  return { stringType, booleanType, dateType, dateTimeType, integerType, floatType, error }
}
