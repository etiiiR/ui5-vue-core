import type { ComputedRef, Ref, ShallowRef, WatchStopHandle, WritableComputedRef } from 'vue'
import type { Ui5ModelBindingContext } from '../ui5ModelContext'
import { computed, effectScope, getCurrentScope, isRef, onScopeDispose, reactive, shallowRef, watch } from 'vue'
import { useUi5Model, useUi5ModelContext } from '../ui5ModelContext'

export type JsonListFilterType = 'Application' | 'ApplicationBound' | 'Control'
export type JsonBindingMode = 'Default' | 'OneTime' | 'OneWay' | 'TwoWay'
export type ResolvedJsonBindingMode = Exclude<JsonBindingMode, 'Default'>
export type JsonListFilterOperator = 'EQ' | 'NE' | 'GT' | 'GE' | 'LT' | 'LE' | 'BT' | 'Contains' | 'StartsWith' | 'EndsWith' | 'NotContains' | 'NotStartsWith' | 'NotEndsWith'
export type JsonListBindingChangeReason = 'Change' | 'Context' | 'Filter' | 'Refresh' | 'Sort'

export interface JsonPropertyBindingModeParameters {
  mode?: JsonBindingMode
}

export interface JsonPropertyBindingParameters extends JsonPropertyBindingModeParameters {
  type?: JsonPropertyType
  internalType?: string
  formatter?: JsonPropertyFormatter
}

/** Vue-compatible subset of SAP `sap.ui.model.SimpleType`. */
export interface JsonPropertyType {
  formatValue: (value: unknown, targetType: string) => unknown | PromiseLike<unknown>
  parseValue: (value: unknown, sourceType: string) => unknown | PromiseLike<unknown>
  validateValue: (value: unknown) => void | PromiseLike<void>
  getModelFormat?: () => {
    format: (value: unknown) => unknown
    parse: (value: unknown) => unknown
  }
}

export type JsonPropertyFormatter = (value: unknown) => unknown | PromiseLike<unknown>

export interface JsonPropertyBindingEvent<T extends object = Record<string, unknown>> {
  source: JsonPropertyBinding<T>
  reason?: 'Change' | 'Context'
  getSource: () => JsonPropertyBinding<T>
  getParameter: (name: string) => unknown
  getParameters: () => Record<string, unknown>
}

export type JsonPropertyBindingEventHandler<T extends object = Record<string, unknown>> = (event: JsonPropertyBindingEvent<T>) => void

export interface JsonListFilter {
  path?: string
  operator?: JsonListFilterOperator | string
  value1?: unknown
  value2?: unknown
  test?: (value: unknown, context: Ui5ModelBindingContext) => boolean
  filters?: JsonListFilter[]
  and?: boolean
  caseSensitive?: boolean
}

export interface JsonListSorter {
  path: string
  descending?: boolean
  comparator?: (first: unknown, second: unknown) => number
}

export interface JsonListDiffOperation {
  index: number
  type: 'insert' | 'delete' | 'replace'
}

export interface JsonListExtendedChangeDetectionConfig {
  replace?: boolean
  symbol?: (value: string | undefined) => unknown
}

export interface JsonListContextArray<T extends object = object> extends Array<JsonModelContext<T>> {
  diff?: JsonListDiffOperation[]
}

export interface JsonTreeBindingParameters extends Record<string, unknown> {
  arrayNames?: string[]
  displayRootNode?: boolean
}

export interface JsonListBindingEvent<T extends object = object> {
  source: JsonListBinding<T>
  reason?: JsonListBindingChangeReason
  filters?: JsonListFilter[]
  sorters?: JsonListSorter[]
  getSource: () => JsonListBinding<T>
  getParameter: (name: string) => unknown
  getParameters: () => Record<string, unknown>
}

export type JsonListBindingEventHandler<T extends object = object> = (event: JsonListBindingEvent<T>) => void

export interface JsonTreeBindingEvent<T extends object = object> {
  source: JsonTreeBinding<T>
  reason?: JsonListBindingChangeReason
  filters?: JsonListFilter[]
  sorters?: JsonListSorter[]
  getSource: () => JsonTreeBinding<T>
  getParameter: (name: string) => unknown
  getParameters: () => Record<string, unknown>
}

export type JsonTreeBindingEventHandler<T extends object = object> = (event: JsonTreeBindingEvent<T>) => void

export interface JsonModelRequestError {
  message: string
  statusCode: number
  statusText: string
  responseText: string
}

export class JsonModelLoadError extends Error implements JsonModelRequestError {
  constructor(
    readonly url: string,
    readonly statusCode: number,
    readonly statusText: string,
    readonly responseText: string,
    message = statusText || `JSON model request failed (${statusCode || 'network error'}).`,
  ) {
    super(message)
    this.name = 'JsonModelLoadError'
  }
}

export interface JsonModelEvent<T extends object = object> {
  source: JsonModel<T>
  url?: string
  type?: string
  async?: boolean
  headers?: HeadersInit
  info?: string
  infoObject?: { cache: boolean, merge: boolean }
  success?: boolean
  errorobject?: JsonModelLoadError
  errorCode?: number
  reason?: string
  srcText?: unknown
  line?: number
  linepos?: number
  filepos?: number
  statusCode?: number
  statusText?: string
  responseText?: string
  getSource: () => JsonModel<T>
  getParameter: (name: string) => unknown
  getParameters: () => Record<string, unknown>
}

export type JsonModelEventHandler<T extends object = object> = (event: JsonModelEvent<T>) => void

interface JsonModelEventListener<T extends object> {
  handler: JsonModelEventHandler<T>
  context?: unknown
}

function normalizeAbsolutePath(path: string): string {
  const segments = path.split('/').filter(Boolean)
  return segments.length ? `/${segments.join('/')}` : '/'
}

function resolvePath(path: string, context?: Ui5ModelBindingContext, legacySyntax = false): string | undefined {
  if (path.startsWith('/'))
    return normalizeAbsolutePath(path)
  if (!context)
    return legacySyntax ? normalizeAbsolutePath(path) : undefined
  if (!path)
    return normalizeAbsolutePath(context.getPath())
  return normalizeAbsolutePath(`${context.getPath()}/${path}`)
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function mergeJsonData(target: unknown, source: unknown, ancestors = new WeakSet<object>()): unknown {
  if (!Array.isArray(source) && !isPlainObject(source))
    return source
  if (ancestors.has(source))
    throw new TypeError('Cannot merge cyclic JSON model data.')
  ancestors.add(source)

  let result: unknown
  if (Array.isArray(source)) {
    const merged = Array.isArray(target) ? target.slice() : []
    source.forEach((value, index) => merged[index] = mergeJsonData(merged[index], value, ancestors))
    result = merged
  }
  else {
    const merged = isPlainObject(target) ? { ...target } : {}
    for (const [key, value] of Object.entries(source))
      merged[key] = mergeJsonData(merged[key], value, ancestors)
    result = merged
  }

  ancestors.delete(source)
  return result
}

function serializeRequestParameters(parameters: string | Record<string, unknown> | undefined): string {
  if (parameters === undefined)
    return ''
  if (typeof parameters === 'string')
    return parameters.replace(/^[?&]/, '')

  const query = new URLSearchParams()
  for (const [key, rawValue] of Object.entries(parameters)) {
    if (rawValue === undefined)
      continue
    const values = Array.isArray(rawValue) ? rawValue : [rawValue]
    for (const value of values) {
      query.append(key, value === null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value))
    }
  }
  return query.toString()
}

function appendQueryParameters(url: string, query: string): string {
  if (!query)
    return url
  const hashIndex = url.indexOf('#')
  const baseUrl = hashIndex < 0 ? url : url.slice(0, hashIndex)
  const hash = hashIndex < 0 ? '' : url.slice(hashIndex)
  const separator = !baseUrl.includes('?') ? '?' : /[?&]$/.test(baseUrl) ? '' : '&'
  return `${baseUrl}${separator}${query}${hash}`
}

function isJsonModelData(value: unknown): value is object {
  return Array.isArray(value) || isPlainObject(value)
}

function normalizeJsonLoadError(url: string, cause: unknown, statusCode = 0, statusText = '', responseText = ''): JsonModelLoadError {
  if (cause instanceof JsonModelLoadError)
    return cause
  const message = cause instanceof Error ? cause.message : String(cause || statusText || 'JSON model request failed.')
  return new JsonModelLoadError(url, statusCode, statusText, responseText, message)
}

function requestHasBody(method: string): boolean {
  return method !== 'GET' && method !== 'HEAD'
}

function isPromiseLike<Value>(value: unknown): value is PromiseLike<Value> {
  return Boolean(value && (typeof value === 'object' || typeof value === 'function') && 'then' in value && typeof (value as PromiseLike<Value>).then === 'function')
}

function mapMaybePromise<Value, Result>(
  value: Value | PromiseLike<Value>,
  map: (resolved: Value) => Result | PromiseLike<Result>,
): Result | PromiseLike<Result> {
  return isPromiseLike<Value>(value) ? Promise.resolve(value).then(map) : map(value)
}

interface DiffSymbolRecord {
  oldCount: number
  newCount: number
  oldLine?: number
}

interface DiffEntry {
  symbol: DiffSymbolRecord
  line?: number
}

/** Port of OpenUI5's array/diff sequence matcher for ClientListBinding context deltas. */
function diffListData(
  oldData: Array<string | undefined>,
  newData: Array<string | undefined>,
  config?: JsonListExtendedChangeDetectionConfig,
): JsonListDiffOperation[] {
  if (oldData.length === newData.length && oldData.every((value, index) => value === newData[index]))
    return []

  const symbolFor = config?.symbol ?? ((value: string | undefined) => value)
  const symbols = new Map<string, DiffSymbolRecord>()
  const oldRefs: DiffEntry[] = []
  const newRefs: DiffEntry[] = []

  for (const value of newData) {
    const symbol = String(symbolFor(value))
    let record = symbols.get(symbol)
    if (!record) {
      record = { oldCount: 0, newCount: 0 }
      symbols.set(symbol, record)
    }
    record.newCount++
    newRefs.push({ symbol: record })
  }

  for (const [line, value] of oldData.entries()) {
    const symbol = String(symbolFor(value))
    let record = symbols.get(symbol)
    if (!record) {
      record = { oldCount: 0, newCount: 0 }
      symbols.set(symbol, record)
    }
    record.oldCount++
    record.oldLine = line
    oldRefs.push({ symbol: record })
  }

  for (const [line, entry] of newRefs.entries()) {
    const oldLine = entry.symbol.oldLine
    if (entry.symbol.newCount === 1 && entry.symbol.oldCount === 1 && oldLine !== undefined) {
      entry.line = oldLine
      oldRefs[oldLine].line = line
    }
  }

  for (let line = 0; line < newRefs.length - 1; line++) {
    const oldLine = newRefs[line].line
    if (oldLine !== undefined && oldLine < oldRefs.length - 1 && oldRefs[oldLine + 1].symbol === newRefs[line + 1].symbol) {
      oldRefs[oldLine + 1].line = line + 1
      newRefs[line + 1].line = oldLine + 1
    }
  }

  for (let line = newRefs.length - 1; line > 0; line--) {
    const oldLine = newRefs[line].line
    if (oldLine !== undefined && oldLine > 0 && oldRefs[oldLine - 1].symbol === newRefs[line - 1].symbol) {
      oldRefs[oldLine - 1].line = line - 1
      newRefs[line - 1].line = oldLine - 1
    }
  }

  const diff: JsonListDiffOperation[] = []
  let oldIndex = 0
  let newIndex = 0
  while (oldIndex < oldData.length || newIndex < newData.length) {
    const newRefLine = oldRefs[oldIndex]?.line
    const oldRefLine = newRefs[newIndex]?.line
    if (config?.replace && newRefLine === undefined && oldRefLine === undefined && oldIndex < oldData.length && newIndex < newData.length) {
      diff.push({ index: newIndex, type: 'replace' })
      oldIndex++
      newIndex++
    }
    else if (oldIndex < oldData.length && (newRefLine === undefined || newRefLine < newIndex)) {
      diff.push({ index: newIndex, type: 'delete' })
      oldIndex++
    }
    else if (newIndex < newData.length && (oldRefLine === undefined || oldRefLine < oldIndex)) {
      diff.push({ index: newIndex, type: 'insert' })
      newIndex++
    }
    else if (newIndex === newRefLine) {
      newIndex++
      oldIndex++
    }
    else if ((newRefLine as number) - newIndex <= (oldRefLine as number) - oldIndex) {
      diff.push({ index: newIndex, type: 'insert' })
      newIndex++
    }
    else {
      diff.push({ index: newIndex, type: 'delete' })
      oldIndex++
    }
  }
  return diff
}

/** Reactive local JSON data with SAP JSONModel-style slash paths and contexts. */
export class JsonModel<T extends object = Record<string, unknown>> {
  private readonly root: ShallowRef<T>
  private readonly eventListeners = new Map<string, Set<JsonModelEventListener<T>>>()
  private sequentialImports: Promise<void> = Promise.resolve()
  private readonly sizeLimit = shallowRef(100)
  private defaultBindingMode: ResolvedJsonBindingMode = 'TwoWay'
  private readonly legacySyntax = shallowRef(false)

  constructor(data: T = {} as T) {
    this.root = shallowRef(reactive(data) as T)
  }

  get data(): T {
    return this.root.value
  }

  getData(): T {
    return this.root.value
  }

  /** Replace the local data object, or deep-merge it when `merge` is true. */
  setData(data: T, merge = false): void {
    const nextData = merge ? mergeJsonData(this.root.value, data) as T : data
    this.root.value = reactive(nextData) as T
  }

  /** Import a JSON object or array. Invalid JSON keeps the current data and fires `parseError`. */
  setJSON(json: string, merge = false): void {
    try {
      const data: unknown = JSON.parse(String(json))
      if (!isJsonModelData(data))
        throw new TypeError('JSON model data must be an object or an array.')
      this.setData(data as T, merge)
    }
    catch (error) {
      this.fireEvent('parseError', {
        url: '',
        errorCode: -1,
        reason: error instanceof Error ? error.message : String(error),
        srcText: error,
        line: -1,
        linepos: -1,
        filepos: -1,
      })
    }
  }

  /** Serialize the current JSON object tree using native JSON.stringify semantics. */
  getJSON(): string {
    return JSON.stringify(this.root.value)
  }

  /**
   * Load JSON asynchronously and apply each completed response in call order.
   * The positional arguments follow `sap.ui.model.json.JSONModel#loadData`; synchronous loading is not available in Vue.
   */
  loadData(
    url: string,
    parameters?: string | Record<string, unknown>,
    async?: boolean,
    type?: string,
    merge = false,
    cache = true,
    headers?: HeadersInit,
  ): Promise<T> {
    if (async === false)
      throw new TypeError('JsonModel.loadData is always asynchronous in Vue. Omit the async argument and await the returned Promise.')

    const method = (type || 'GET').toUpperCase()
    const requestParameters = serializeRequestParameters(parameters)
    const hasBody = requestHasBody(method)
    const requestUrl = hasBody ? url : appendQueryParameters(url, requestParameters)
    const requestHeaders = new Headers(headers)
    if (hasBody && requestParameters && !requestHeaders.has('content-type'))
      requestHeaders.set('content-type', 'application/x-www-form-urlencoded; charset=UTF-8')
    const infoObject = { cache, merge }
    const eventParameters = {
      url,
      type: method,
      async: true,
      headers,
      info: `cache=${cache};bMerge=${merge}`,
      infoObject,
    }

    this.fireEvent('requestSent', eventParameters)

    const request = Promise.resolve().then(() => fetch(requestUrl, {
      method,
      headers: requestHeaders,
      ...(hasBody && requestParameters ? { body: requestParameters } : {}),
      ...(cache ? {} : { cache: 'no-store' as RequestCache }),
    })).then(
      response => ({ response }),
      error => ({ error }),
    )

    const imported = this.sequentialImports.then(async () => {
      let statusCode = 0
      let statusText = ''
      let responseText = ''
      try {
        const result = await request
        if ('error' in result)
          throw result.error

        statusCode = result.response.status
        statusText = result.response.statusText
        responseText = await result.response.text()
        if (!result.response.ok)
          throw new Error(statusText || `HTTP ${statusCode}`)
        if (!responseText.trim())
          throw new Error(`No JSON data was returned by ${url}.`)

        const data: unknown = JSON.parse(responseText)
        if (!isJsonModelData(data))
          throw new TypeError('JSON model response data must be an object or an array.')
        this.setData(data as T, merge)
        this.fireEvent('requestCompleted', { ...eventParameters, success: true })
        return this.root.value
      }
      catch (cause) {
        const error = normalizeJsonLoadError(url, cause, statusCode, statusText, responseText)
        this.fireEvent('requestCompleted', { ...eventParameters, success: false, errorobject: error })
        this.fireEvent('requestFailed', {
          message: error.message,
          statusCode: error.statusCode,
          statusText: error.statusText,
          responseText: error.responseText,
        })
        throw error
      }
    })

    this.sequentialImports = imported.then(() => undefined, () => undefined)
    return imported
  }

  /** Resolve when all loadData calls started before this call have finished importing. */
  dataLoaded(): Promise<void> {
    return this.sequentialImports
  }

  attachEvent(name: string, handler: JsonModelEventHandler<T>, context?: unknown): this {
    const listeners = this.eventListeners.get(name) ?? new Set<JsonModelEventListener<T>>()
    listeners.add({ handler, context })
    this.eventListeners.set(name, listeners)
    return this
  }

  detachEvent(name: string, handler: JsonModelEventHandler<T>, context?: unknown): this {
    const listeners = this.eventListeners.get(name)
    if (listeners) {
      for (const listener of listeners) {
        if (listener.handler === handler && listener.context === context)
          listeners.delete(listener)
      }
      if (listeners.size === 0)
        this.eventListeners.delete(name)
    }
    return this
  }

  attachParseError(handler: JsonModelEventHandler<T>, context?: unknown): this {
    return this.attachEvent('parseError', handler, context)
  }

  detachParseError(handler: JsonModelEventHandler<T>, context?: unknown): this {
    return this.detachEvent('parseError', handler, context)
  }

  attachRequestSent(handler: JsonModelEventHandler<T>, context?: unknown): this {
    return this.attachEvent('requestSent', handler, context)
  }

  detachRequestSent(handler: JsonModelEventHandler<T>, context?: unknown): this {
    return this.detachEvent('requestSent', handler, context)
  }

  attachRequestCompleted(handler: JsonModelEventHandler<T>, context?: unknown): this {
    return this.attachEvent('requestCompleted', handler, context)
  }

  detachRequestCompleted(handler: JsonModelEventHandler<T>, context?: unknown): this {
    return this.detachEvent('requestCompleted', handler, context)
  }

  attachRequestFailed(handler: JsonModelEventHandler<T>, context?: unknown): this {
    return this.attachEvent('requestFailed', handler, context)
  }

  detachRequestFailed(handler: JsonModelEventHandler<T>, context?: unknown): this {
    return this.detachEvent('requestFailed', handler, context)
  }

  /** Read an object or property using the inherited SAP Model API. */
  getObject<Value = unknown>(path: string, context?: Ui5ModelBindingContext): Value | undefined {
    return this.getProperty<Value>(path, context)
  }

  getProperty<Value = unknown>(path: string, context?: Ui5ModelBindingContext): Value | undefined {
    const resolvedPath = resolvePath(path, context, this.legacySyntax.value)
    if (resolvedPath === undefined)
      return undefined
    const segments = resolvedPath.split('/').filter(Boolean)
    let value: unknown = this.root.value
    for (const segment of segments) {
      if (!value || typeof value !== 'object')
        return undefined
      value = (value as Record<string, unknown>)[segment]
    }
    return value as Value | undefined
  }

  /** JSONModel has no server-side baseline, so its original value is its current value. */
  getOriginalProperty<Value = unknown>(path: string, context?: Ui5ModelBindingContext): Value | undefined {
    return this.getProperty<Value>(path, context)
  }

  /** Return the binding mode used when a property binding omits its own mode. */
  getDefaultBindingMode(): ResolvedJsonBindingMode {
    return this.defaultBindingMode
  }

  /** Set deprecated SAP model path handling for context-free relative paths. */
  setLegacySyntax(legacySyntax: boolean): void {
    this.legacySyntax.value = legacySyntax
  }

  /** Return whether deprecated SAP model path handling is enabled. */
  isLegacySyntax(): boolean {
    return this.legacySyntax.value
  }

  /** Set the default before creating bindings; existing bindings keep their resolved mode. */
  setDefaultBindingMode(mode: ResolvedJsonBindingMode): this {
    if (!this.isBindingModeSupported(mode))
      throw new Error(`Binding mode ${mode} is not supported by this JSON model.`)
    this.defaultBindingMode = mode
    return this
  }

  /** JSON model property bindings support OneWay, TwoWay, and OneTime. */
  isBindingModeSupported(mode: JsonBindingMode): boolean {
    return mode === 'OneWay' || mode === 'TwoWay' || mode === 'OneTime'
  }

  /** Set an existing path; a root path replaces the data object. */
  setProperty(path: string, value: unknown, context?: Ui5ModelBindingContext): boolean {
    const resolvedPath = resolvePath(path, context, this.legacySyntax.value)
    if (resolvedPath === undefined)
      return false
    const segments = resolvedPath.split('/').filter(Boolean)
    if (!segments.length) {
      if (!value || typeof value !== 'object')
        return false
      this.setData(value as T)
      return true
    }

    const property = segments.pop()!
    let parent: unknown = this.root.value
    for (const segment of segments) {
      if (!parent || typeof parent !== 'object')
        return false
      parent = (parent as Record<string, unknown>)[segment]
    }
    if (!parent || typeof parent !== 'object') {
      return false
    }
    const parentObject = parent as Record<string, unknown>
    parentObject[property] = value
    return true
  }

  /** Create a reactive client-side property binding with SAP JSONModel binding-mode semantics. */
  bindProperty(path: string, context?: Ui5ModelBindingContext, parameters?: JsonPropertyBindingParameters): JsonPropertyBinding<T> {
    return new JsonPropertyBinding(this, path, context, parameters)
  }

  getContext(path: string): JsonModelContext<T> {
    return new JsonModelContext(this, normalizeAbsolutePath(path))
  }

  /** Create a client-side list binding with SAP JSONListBinding-style contexts. */
  bindList(
    path: string,
    context?: Ui5ModelBindingContext,
    sorters?: JsonListSorter | JsonListSorter[],
    filters?: JsonListFilter | JsonListFilter[],
    parameters?: Record<string, unknown>,
  ): JsonListBinding<T> {
    return new JsonListBinding(this, path, context, sorters, filters, parameters)
  }

  /** Create a client-side tree binding with SAP JSONTreeBinding-style node contexts. */
  bindTree(
    path: string,
    context?: Ui5ModelBindingContext,
    filters?: JsonListFilter | JsonListFilter[],
    parameters?: JsonTreeBindingParameters,
    sorters?: JsonListSorter | JsonListSorter[],
  ): JsonTreeBinding<T> {
    return new JsonTreeBinding(this, path, context, filters, parameters, sorters)
  }

  isList(path: string, context?: Ui5ModelBindingContext): boolean {
    return Array.isArray(this.getProperty(path, context))
  }

  getSizeLimit(): number {
    return this.sizeLimit.value
  }

  setSizeLimit(sizeLimit: number): this {
    if (!Number.isInteger(sizeLimit) || sizeLimit < 0)
      throw new RangeError('JSON model size limit must be a non-negative integer.')
    this.sizeLimit.value = sizeLimit
    return this
  }

  private fireEvent(name: string, parameters: Record<string, unknown>): void {
    const event: JsonModelEvent<T> = {
      source: this,
      ...parameters,
      getSource: () => this,
      getParameter: parameterName => parameters[parameterName],
      getParameters: () => ({ ...parameters }),
    }
    for (const listener of [...(this.eventListeners.get(name) ?? [])])
      listener.handler.call(listener.context ?? this, event)
  }
}

interface JsonPropertyListener<T extends object> {
  handler: JsonPropertyBindingEventHandler<T>
  context?: unknown
}

/** Vue property binding with SAP JSONModel's default and per-binding modes. */
export class JsonPropertyBinding<T extends object = Record<string, unknown>> {
  readonly mode: ResolvedJsonBindingMode
  readonly value: WritableComputedRef<unknown>
  readonly externalValue: ComputedRef<unknown>
  private readonly contextValue: ShallowRef<Ui5ModelBindingContext | undefined>
  private readonly typeValue: ShallowRef<JsonPropertyType | undefined>
  private readonly internalTypeValue: ShallowRef<string>
  private readonly formatterValue: ShallowRef<JsonPropertyFormatter | undefined>
  private readonly listeners = new Set<JsonPropertyListener<T>>()
  private stopChangeWatch: WatchStopHandle | undefined
  private readonly oneTimeValue: ShallowRef<unknown>
  private changingContext = false
  private destroyed = false

  constructor(
    readonly model: JsonModel<T>,
    readonly path: string,
    context?: Ui5ModelBindingContext,
    parameters: JsonPropertyBindingParameters = {},
  ) {
    this.contextValue = shallowRef(context)
    this.typeValue = shallowRef(parameters.type)
    this.internalTypeValue = shallowRef(parameters.internalType ?? 'string')
    this.formatterValue = shallowRef(parameters.formatter)
    const requestedMode = parameters.mode ?? 'Default'
    this.mode = requestedMode === 'Default' ? model.getDefaultBindingMode() : requestedMode
    if (!model.isBindingModeSupported(this.mode))
      throw new Error(`Binding mode ${this.mode} is not supported by this JSON model.`)
    this.oneTimeValue = shallowRef(this.mode === 'OneTime' ? model.getProperty(path, context) : undefined)

    this.value = computed({
      get: () => this.mode === 'OneTime'
        ? this.oneTimeValue.value
        : model.getProperty(path, this.contextValue.value),
      set: (value) => {
        if (this.mode === 'TwoWay')
          this.setValue(value)
      },
    })
    this.externalValue = computed(() => this.getExternalValue())
  }

  getValue(): unknown {
    return this.value.value
  }

  getRawValue(): unknown {
    return this.getValue()
  }

  getInternalValue(): unknown | PromiseLike<unknown> {
    const value = this.getRawValue()
    if (value === null || value === undefined)
      return value
    const modelFormat = this.typeValue.value?.getModelFormat?.()
    return modelFormat ? modelFormat.parse(value) : value
  }

  getExternalValue(): unknown | PromiseLike<unknown> {
    const value = this.getRawValue()
    const internalType = this.internalTypeValue.value
    if (internalType === 'raw')
      return value
    if (internalType === 'internal')
      return this.getInternalValue()

    const type = this.typeValue.value
    const formatter = this.formatterValue.value
    if (!type)
      return formatter ? formatter(value) : value
    const formatted = type.formatValue(value, internalType)
    return formatter ? mapMaybePromise(formatted, formatter) : formatted
  }

  /** Set the binding's model value through the public PropertyBinding API. */
  setValue(value: unknown): boolean {
    if (this.destroyed)
      return false
    const updated = this.model.setProperty(this.path, value, this.contextValue.value)
    if (updated && this.mode === 'OneTime')
      this.oneTimeValue.value = value
    return updated
  }

  setRawValue(value: unknown): boolean | PromiseLike<boolean> {
    return this.validateAndSetRawValue(value)
  }

  setInternalValue(value: unknown): boolean | PromiseLike<boolean> {
    if (value === null || value === undefined)
      return this.setRawValue(value)
    const modelFormat = this.typeValue.value?.getModelFormat?.()
    return this.setRawValue(modelFormat ? modelFormat.format(value) : value)
  }

  setExternalValue(value: unknown): boolean | PromiseLike<boolean> {
    if (this.destroyed || this.formatterValue.value)
      return false

    const internalType = this.internalTypeValue.value
    if (internalType === 'raw')
      return this.setRawValue(value)
    if (internalType === 'internal')
      return this.setInternalValue(value)

    const type = this.typeValue.value
    return type
      ? mapMaybePromise(type.parseValue(value, internalType), parsedValue => this.setRawValue(parsedValue))
      : this.setRawValue(value)
  }

  setType(type?: JsonPropertyType, internalType = 'string'): this {
    if (this.destroyed)
      return this
    this.typeValue.value = type
    this.internalTypeValue.value = internalType
    this.fireEvent({ reason: 'Change' })
    return this
  }

  getType(): JsonPropertyType | undefined {
    return this.typeValue.value
  }

  setFormatter(formatter?: JsonPropertyFormatter): this {
    if (this.destroyed)
      return this
    this.formatterValue.value = formatter
    this.fireEvent({ reason: 'Change' })
    return this
  }

  getFormatter(): JsonPropertyFormatter | undefined {
    return this.formatterValue.value
  }

  getModel(): JsonModel<T> {
    return this.model
  }

  getPath(): string {
    return this.path
  }

  getContext(): Ui5ModelBindingContext | undefined {
    return this.contextValue.value
  }

  getResolvedPath(): string | undefined {
    return resolvePath(this.path, this.contextValue.value, this.model.isLegacySyntax())
  }

  getBindingMode(): ResolvedJsonBindingMode {
    return this.mode
  }

  isRelative(): boolean {
    return !this.path.startsWith('/')
  }

  setContext(context?: Ui5ModelBindingContext): this {
    if (this.destroyed || this.contextValue.value === context)
      return this
    this.changingContext = true
    this.contextValue.value = context
    if (this.mode === 'OneTime')
      this.oneTimeValue.value = this.model.getProperty(this.path, context)
    this.changingContext = false
    this.fireEvent({ reason: 'Context' })
    return this
  }

  attachChange(handler: JsonPropertyBindingEventHandler<T>, context?: unknown): this {
    const listener = { handler, context }
    this.listeners.add(listener)
    if (!this.stopChangeWatch) {
      this.stopChangeWatch = watch(this.value, () => {
        if (!this.changingContext)
          this.fireEvent({ reason: 'Change' })
      }, { deep: true, flush: 'sync' })
    }
    return this
  }

  detachChange(handler: JsonPropertyBindingEventHandler<T>, context?: unknown): this {
    for (const listener of this.listeners) {
      if (listener.handler === handler && listener.context === context)
        this.listeners.delete(listener)
    }
    if (!this.listeners.size) {
      this.stopChangeWatch?.()
      this.stopChangeWatch = undefined
    }
    return this
  }

  destroy(): void {
    this.destroyed = true
    this.stopChangeWatch?.()
    this.stopChangeWatch = undefined
    this.listeners.clear()
  }

  private fireEvent(parameters: Record<string, unknown>): void {
    if (!this.listeners.size)
      return
    const event: JsonPropertyBindingEvent<T> = {
      source: this,
      ...(typeof parameters.reason === 'string' ? { reason: parameters.reason as 'Change' | 'Context' } : {}),
      getSource: () => this,
      getParameter: name => parameters[name],
      getParameters: () => ({ ...parameters }),
    }
    for (const listener of [...this.listeners])
      listener.handler.call(listener.context ?? this, event)
  }

  private validateAndSetRawValue(value: unknown): boolean | PromiseLike<boolean> {
    if (this.destroyed)
      return false
    const validate = this.typeValue.value?.validateValue(value)
    return isPromiseLike<void>(validate)
      ? Promise.resolve(validate).then(() => this.setValue(value))
      : this.setValue(value)
  }
}

/** Vue binding context that resolves property paths relative to its object path. */
export class JsonModelContext<T extends object = Record<string, unknown>> implements Ui5ModelBindingContext {
  readonly path: string

  constructor(readonly model: JsonModel<T>, path: string) {
    this.path = normalizeAbsolutePath(path)
  }

  getPath(): string {
    return this.path
  }

  getObject(path?: string): unknown {
    return path === undefined || path === ''
      ? this.model.getProperty(this.path)
      : this.model.getProperty(path, this)
  }

  getProperty(path: string): unknown {
    return this.model.getProperty(path, this)
  }

  setProperty(path: string, value: unknown): boolean {
    return this.model.setProperty(path, value, this)
  }
}

interface JsonListEntry {
  key: string
  sourceIndex: number
  value: unknown
}

interface JsonListListener<T extends object> {
  handler: JsonListBindingEventHandler<T>
  context?: unknown
}

function asList<TItem>(value?: TItem | TItem[]): TItem[] {
  if (value === undefined || value === null)
    return []
  return Array.isArray(value) ? [...value] : [value]
}

function readListValue(value: unknown, path: string): unknown {
  if (!path)
    return value
  return path.split('/').filter(Boolean).reduce<unknown>((current, segment) => {
    if (current === null || current === undefined || typeof current !== 'object')
      return undefined
    return (current as Record<string, unknown>)[segment]
  }, value)
}

function compareListValues(first: unknown, second: unknown): number {
  if (Object.is(first, second))
    return 0
  if (first === null || first === undefined)
    return -1
  if (second === null || second === undefined)
    return 1
  if (typeof first === 'number' && typeof second === 'number')
    return first - second
  if (typeof first === 'bigint' && typeof second === 'bigint')
    return first < second ? -1 : 1
  if (first instanceof Date && second instanceof Date)
    return first.getTime() - second.getTime()
  return String(first).localeCompare(String(second), undefined, { numeric: true, sensitivity: 'base' })
}

const supportedFilterOperators = new Set([
  'EQ',
  'NE',
  'GT',
  'GE',
  'LT',
  'LE',
  'BT',
  'CONTAINS',
  'STARTSWITH',
  'ENDSWITH',
  'NOTCONTAINS',
  'NOTSTARTSWITH',
  'NOTENDSWITH',
])

function validateFilters(filters: JsonListFilter[]): void {
  for (const filter of filters) {
    if (filter.filters) {
      validateFilters(filter.filters)
      continue
    }
    if (!filter.test && !filter.path)
      throw new TypeError('A JSON list filter needs a path, nested filters, or a test function.')
    const operator = (filter.operator ?? 'EQ').toUpperCase()
    if (!filter.test && !supportedFilterOperators.has(operator))
      throw new TypeError(`Unsupported JSON list filter operator: ${filter.operator}.`)
  }
}

function filterMatches(filter: JsonListFilter, entry: JsonListEntry, context: Ui5ModelBindingContext): boolean {
  if (filter.filters) {
    const nestedMatches = filter.filters.map(nested => filterMatches(nested, entry, context))
    return filter.and === false ? nestedMatches.some(Boolean) : nestedMatches.every(Boolean)
  }

  const value = filter.path ? readListValue(entry.value, filter.path) : entry.value
  if (filter.test)
    return filter.test(value, context)

  const operator = (filter.operator ?? 'EQ').toUpperCase()
  const expected = filter.value1
  const comparison = compareListValues(value, expected)
  switch (operator) {
    case 'EQ': return comparison === 0
    case 'NE': return comparison !== 0
    case 'GT': return comparison > 0
    case 'GE': return comparison >= 0
    case 'LT': return comparison < 0
    case 'LE': return comparison <= 0
    case 'BT': return comparison >= 0 && compareListValues(value, filter.value2) <= 0
    case 'CONTAINS':
    case 'NOTCONTAINS':
    case 'STARTSWITH':
    case 'NOTSTARTSWITH':
    case 'ENDSWITH':
    case 'NOTENDSWITH': {
      const first = String(value ?? '')
      const second = String(expected ?? '')
      const normalizedFirst = filter.caseSensitive ? first : first.toLocaleLowerCase()
      const normalizedSecond = filter.caseSensitive ? second : second.toLocaleLowerCase()
      const matches = operator.endsWith('CONTAINS')
        ? normalizedFirst.includes(normalizedSecond)
        : operator.endsWith('STARTSWITH')
          ? normalizedFirst.startsWith(normalizedSecond)
          : normalizedFirst.endsWith(normalizedSecond)
      return operator.startsWith('NOT') ? !matches : matches
    }
    default: return false
  }
}

function matchesFilterSet(filters: JsonListFilter[], entry: JsonListEntry, context: Ui5ModelBindingContext): boolean {
  const pathGroups = new Map<string, JsonListFilter[]>()
  const standalone: JsonListFilter[] = []
  for (const filter of filters) {
    if (filter.path && !filter.filters && !filter.test) {
      const group = pathGroups.get(filter.path) ?? []
      group.push(filter)
      pathGroups.set(filter.path, group)
    }
    else {
      standalone.push(filter)
    }
  }

  return [...pathGroups.values()].every(group => group.some(filter => filterMatches(filter, entry, context)))
    && standalone.every(filter => filterMatches(filter, entry, context))
}

/**
 * Vue client-side list binding based on OpenUI5 JSONListBinding semantics.
 * It exposes reactive contexts and the SAP-style list methods without UI5 runtime objects.
 */
export class JsonListBinding<T extends object = Record<string, unknown>> {
  readonly sorters: ShallowRef<JsonListSorter[]>
  readonly applicationFilters: ShallowRef<JsonListFilter[]>
  readonly boundApplicationFilters: ShallowRef<JsonListFilter[]> = shallowRef([])
  readonly controlFilters: ShallowRef<JsonListFilter[]> = shallowRef([])

  private readonly contextValue: ShallowRef<Ui5ModelBindingContext | undefined>
  private readonly resolvedPathValue: ComputedRef<string | undefined>
  private readonly rawListValue: ComputedRef<unknown>
  private readonly sortedEntries: ComputedRef<JsonListEntry[]>
  private readonly currentEntries = shallowRef<JsonListEntry[]>([])
  private readonly watcherScope = effectScope(true)
  private readonly listeners = new Map<string, Set<JsonListListener<T>>>()
  private suppressRawChange = false
  private lastStartIndex = 0
  private lastLength: number | undefined
  private useExtendedChangeDetection = false
  private detectEntryUpdates = true
  private entryKey?: string | ((context: JsonModelContext<T>) => unknown)
  private extendedChangeDetectionConfig?: JsonListExtendedChangeDetectionConfig
  private lastContextData?: Array<string | undefined>
  private lastContexts?: JsonModelContext<T>[]
  private lastEndIndex = 0
  private suspended = false
  private destroyed = false

  constructor(
    readonly model: JsonModel<T>,
    readonly path: string,
    context?: Ui5ModelBindingContext,
    sorters?: JsonListSorter | JsonListSorter[],
    filters?: JsonListFilter | JsonListFilter[],
    readonly parameters: Record<string, unknown> = {},
  ) {
    this.contextValue = shallowRef(context)
    this.sorters = shallowRef(asList(sorters))
    this.applicationFilters = shallowRef(asList(filters))
    validateFilters(this.applicationFilters.value)
    this.resolvedPathValue = computed(() => resolvePath(this.path, this.contextValue.value, this.model.isLegacySyntax()))
    this.rawListValue = computed(() => {
      const resolvedPath = this.resolvedPathValue.value
      return resolvedPath === undefined ? undefined : this.model.getProperty(resolvedPath)
    })
    this.sortedEntries = computed(() => {
      const collection = this.rawListValue.value
      let entries: JsonListEntry[]
      if (Array.isArray(collection)) {
        entries = collection.map((value, index) => ({ key: String(index), sourceIndex: index, value }))
      }
      else if (collection && typeof collection === 'object') {
        entries = Object.keys(collection).map((key, sourceIndex) => ({
          key,
          sourceIndex,
          value: (collection as Record<string, unknown>)[key],
        }))
      }
      else {
        entries = []
      }

      const filters = [...this.applicationFilters.value, ...this.boundApplicationFilters.value, ...this.controlFilters.value]
      if (filters.length) {
        entries = entries.filter((entry) => {
          const context = this.contextForEntry(entry)
          return matchesFilterSet(filters, entry, context)
        })
      }

      const sorters = this.sorters.value
      if (sorters.length) {
        entries.sort((first, second) => {
          for (const sorter of sorters) {
            const firstValue = readListValue(first.value, sorter.path)
            const secondValue = readListValue(second.value, sorter.path)
            const comparison = sorter.comparator
              ? sorter.comparator(firstValue, secondValue)
              : compareListValues(firstValue, secondValue)
            if (comparison)
              return (sorter.descending ? -1 : 1) * comparison
          }
          return first.sourceIndex - second.sourceIndex
        })
      }
      return entries
    })

    this.currentEntries.value = this.sortedEntries.value
    this.watcherScope.run(() => watch(
      this.rawListValue,
      () => {
        if (!this.suspended && !this.destroyed && !this.suppressRawChange)
          this.updateContexts('Change')
      },
      { deep: true, flush: 'sync' },
    ))
  }

  getResolvedPath(): string | undefined {
    return this.resolvedPathValue.value
  }

  getPath(): string {
    return this.path
  }

  getModel(): JsonModel<T> {
    return this.model
  }

  getContext(): Ui5ModelBindingContext | undefined {
    return this.contextValue.value
  }

  setContext(context?: Ui5ModelBindingContext): this {
    if (this.contextValue.value !== context) {
      this.suppressRawChange = true
      this.contextValue.value = context
      this.suppressRawChange = false
      this.updateContexts('Context')
    }
    return this
  }

  isRelative(): boolean {
    return !this.path.startsWith('/')
  }

  isResolved(): boolean {
    return this.resolvedPathValue.value !== undefined
  }

  getLength(): number {
    return this.currentEntries.value.length
  }

  getContextByIndex(index: number): JsonModelContext<T> | undefined {
    const entry = this.currentEntries.value[index]
    return entry ? this.contextForEntry(entry) : undefined
  }

  getContexts(startIndex = 0, length?: number, _maximumPrefetchSize?: number, keepCurrent = false): JsonListContextArray<T> {
    if (keepCurrent && this.useExtendedChangeDetection) {
      throw new Error('Unsupported operation: getContexts must not use keepCurrent while extended change detection is enabled.')
    }
    if (keepCurrent && _maximumPrefetchSize) {
      throw new Error('Unsupported operation: getContexts must not use maximumPrefetchSize together with keepCurrent.')
    }
    const start = Math.max(0, Math.floor(startIndex || 0))
    const requestedLength = length || Math.min(this.getLength(), this.model.getSizeLimit())
    const count = Math.max(0, Math.floor(requestedLength))
    if (!keepCurrent) {
      this.lastStartIndex = start
      this.lastLength = count
    }
    const contexts = this.contextsForRange(start, count) as JsonListContextArray<T>
    if (this.useExtendedChangeDetection) {
      try {
        const currentContextData = contexts.map(context => this.getContextData(context))
        if (this.lastContextData && start < this.lastEndIndex)
          contexts.diff = diffListData(this.lastContextData, currentContextData, this.extendedChangeDetectionConfig)
        this.lastEndIndex = start + count
        this.lastContextData = currentContextData
        this.lastContexts = contexts.slice()
      }
      catch {
        // Match ClientListBinding: if a context cannot be serialized, disable ECD and return plain contexts.
        this.useExtendedChangeDetection = false
        this.lastContextData = undefined
        this.lastContexts = undefined
      }
    }
    return contexts
  }

  getCurrentContexts(): JsonModelContext<T>[] {
    if (this.useExtendedChangeDetection)
      return this.lastContexts ?? []
    return this.getContexts(this.lastStartIndex, this.lastLength, undefined, true)
  }

  getAllCurrentContexts(): JsonModelContext<T>[] {
    return this.contextsForRange(0, this.getLength())
  }

  /** Enable the same keyed/serialized visible-context diff used by OpenUI5 ClientListBinding. */
  enableExtendedChangeDetection(
    detectUpdates: boolean | undefined = undefined,
    key?: string | ((context: JsonModelContext<T>) => unknown),
    config?: JsonListExtendedChangeDetectionConfig,
  ): this {
    this.useExtendedChangeDetection = true
    this.detectEntryUpdates = detectUpdates ?? key === undefined
    this.entryKey = key
    this.extendedChangeDetectionConfig = config
    this.lastContextData = undefined
    this.lastContexts = undefined
    this.lastEndIndex = 0
    this.currentEntries.value = this.sortedEntries.value
    return this
  }

  getDistinctValues(path: string): unknown[] {
    const values: unknown[] = []
    const seen = new Set<unknown>()
    for (const entry of this.entriesFromRawList()) {
      const value = readListValue(entry.value, path)
      if (!seen.has(value)) {
        seen.add(value)
        values.push(value)
      }
    }
    return values
  }

  sort(sorters?: JsonListSorter | JsonListSorter[]): this
  sort(sorters?: unknown): this
  sort(sorters?: unknown): this {
    const normalized = asList(sorters as JsonListSorter | JsonListSorter[] | undefined)
    if (normalized.some(sorter => !sorter || typeof sorter.path !== 'string'))
      throw new TypeError('Each JSON list sorter needs a path.')
    this.sorters.value = normalized
    this.updateContexts('Sort')
    this.fireEvent('sort', { sorters: [...this.sorters.value] })
    return this
  }

  filter(filters?: JsonListFilter | JsonListFilter[], filterType?: JsonListFilterType): this
  filter(filters?: unknown, filterType?: string): this
  filter(filters?: unknown, filterType?: string): this {
    const next = asList(filters as JsonListFilter | JsonListFilter[] | undefined)
    if (next.some(filter => !filter || typeof filter !== 'object'))
      throw new TypeError('JSON list filters must be filter descriptors.')
    validateFilters(next)
    if (filterType === 'Application') {
      this.applicationFilters.value = next
    }
    else if (filterType === 'ApplicationBound') {
      this.boundApplicationFilters.value = next
    }
    else if (filterType === 'Control') {
      this.controlFilters.value = next
    }
    else {
      this.controlFilters.value = next
      this.applicationFilters.value = []
    }
    this.updateContexts('Filter')
    this.fireEvent('filter', { filters: next })
    return this
  }

  attachChange(handler: JsonListBindingEventHandler<T>, context?: unknown): this {
    return this.attachEvent('change', handler, context)
  }

  detachChange(handler: JsonListBindingEventHandler<T>, context?: unknown): this {
    return this.detachEvent('change', handler, context)
  }

  attachSort(handler: JsonListBindingEventHandler<T>, context?: unknown): this {
    return this.attachEvent('sort', handler, context)
  }

  detachSort(handler: JsonListBindingEventHandler<T>, context?: unknown): this {
    return this.detachEvent('sort', handler, context)
  }

  attachFilter(handler: JsonListBindingEventHandler<T>, context?: unknown): this {
    return this.attachEvent('filter', handler, context)
  }

  detachFilter(handler: JsonListBindingEventHandler<T>, context?: unknown): this {
    return this.detachEvent('filter', handler, context)
  }

  attachEvent(name: string, handler: JsonListBindingEventHandler<T>, context?: unknown): this {
    const listeners = this.listeners.get(name) ?? new Set<JsonListListener<T>>()
    listeners.add({ handler, context })
    this.listeners.set(name, listeners)
    return this
  }

  detachEvent(name: string, handler: JsonListBindingEventHandler<T>, context?: unknown): this {
    const listeners = this.listeners.get(name)
    if (listeners) {
      for (const listener of listeners) {
        if (listener.handler === handler && listener.context === context)
          listeners.delete(listener)
      }
      if (listeners.size === 0)
        this.listeners.delete(name)
    }
    return this
  }

  refresh(forceUpdate = false): this {
    if (!this.suspended || forceUpdate)
      this.updateContexts('Refresh')
    return this
  }

  suspend(): this {
    this.suspended = true
    return this
  }

  resume(): this {
    if (this.suspended) {
      this.suspended = false
      this.updateContexts('Change')
    }
    return this
  }

  isSuspended(): boolean {
    return this.suspended
  }

  destroy(): void {
    if (this.destroyed)
      return
    this.destroyed = true
    this.watcherScope.stop()
    this.listeners.clear()
  }

  private entriesFromRawList(): JsonListEntry[] {
    const collection = this.rawListValue.value
    if (Array.isArray(collection))
      return collection.map((value, index) => ({ key: String(index), sourceIndex: index, value }))
    if (collection && typeof collection === 'object') {
      return Object.keys(collection).map((key, sourceIndex) => ({
        key,
        sourceIndex,
        value: (collection as Record<string, unknown>)[key],
      }))
    }
    return []
  }

  private contextForEntry(entry: JsonListEntry): JsonModelContext<T> {
    const basePath = this.resolvedPathValue.value ?? '/'
    return this.model.getContext(`${basePath.replace(/\/$/, '')}/${entry.key}`)
  }

  private contextsForRange(startIndex: number, length: number): JsonModelContext<T>[] {
    return this.currentEntries.value.slice(startIndex, startIndex + length).map(entry => this.contextForEntry(entry))
  }

  private getContextData(context: JsonModelContext<T>): string | undefined {
    if (!this.detectEntryUpdates && this.entryKey) {
      const key = typeof this.entryKey === 'string' ? context.getProperty(this.entryKey) : this.entryKey(context)
      return typeof key === 'string' ? key : JSON.stringify(key)
    }
    return JSON.stringify(context.getObject())
  }

  private updateContexts(reason: JsonListBindingChangeReason): void {
    if (this.destroyed)
      return
    const previousEntries = this.currentEntries.value
    this.currentEntries.value = this.sortedEntries.value
    if (reason === 'Change' && this.useExtendedChangeDetection && !this.hasVisibleChange(previousEntries.length))
      return
    this.fireEvent('change', { reason })
  }

  private hasVisibleChange(previousLength: number): boolean {
    if (previousLength !== this.currentEntries.value.length || !this.lastContextData || !this.lastContexts)
      return true
    const contexts = this.contextsForRange(this.lastStartIndex, this.lastLength ?? Math.min(this.getLength(), this.model.getSizeLimit()))
    if (contexts.length !== this.lastContextData.length)
      return true
    try {
      return contexts.some((context, index) => this.getContextData(context) !== this.lastContextData![index])
    }
    catch {
      this.useExtendedChangeDetection = false
      this.lastContextData = undefined
      this.lastContexts = undefined
      return true
    }
  }

  private fireEvent(name: string, parameters: Record<string, unknown>): void {
    const listeners = this.listeners.get(name)
    if (!listeners?.size)
      return
    const event: JsonListBindingEvent<T> = {
      source: this,
      ...(typeof parameters.reason === 'string' ? { reason: parameters.reason as JsonListBindingChangeReason } : {}),
      ...(Array.isArray(parameters.filters) ? { filters: parameters.filters as JsonListFilter[] } : {}),
      ...(Array.isArray(parameters.sorters) ? { sorters: parameters.sorters as JsonListSorter[] } : {}),
      getSource: () => this,
      getParameter: name => parameters[name],
      getParameters: () => ({ ...parameters }),
    }
    for (const listener of [...listeners])
      listener.handler.call(listener.context, event)
  }
}

interface JsonTreeEntry extends JsonListEntry {
  path: string
}

interface JsonTreeListener<T extends object> {
  handler: JsonTreeBindingEventHandler<T>
  context?: unknown
}

function countTreeNodes(value: unknown, arrayNames?: string[], isRoot = true, ancestors = new WeakSet<object>()): number {
  if (!value || typeof value !== 'object' || ancestors.has(value))
    return 0
  ancestors.add(value)
  let count = 0
  if (Array.isArray(value)) {
    count = value.reduce((total, child) => total + countTreeNodes(child, arrayNames, false, ancestors), 0)
  }
  else {
    const record = value as Record<string, unknown>
    const keys = arrayNames ?? Object.keys(record)
    count = (isRoot ? 0 : 1) + keys.reduce((total, key) => total + countTreeNodes(record[key], arrayNames, false, ancestors), 0)
  }
  ancestors.delete(value)
  return count
}

/**
 * Vue client-side tree binding based on OpenUI5 ClientTreeBinding and JSONTreeBinding.
 * Tree bindings intentionally do not expose suspend/resume, matching the SAP client binding.
 */
export class JsonTreeBinding<T extends object = Record<string, unknown>> {
  readonly applicationFilters: ShallowRef<JsonListFilter[]>
  readonly boundApplicationFilters: ShallowRef<JsonListFilter[]> = shallowRef([])
  readonly controlFilters: ShallowRef<JsonListFilter[]> = shallowRef([])
  readonly sorters: ShallowRef<JsonListSorter[]>

  private readonly contextValue: ShallowRef<Ui5ModelBindingContext | undefined>
  private readonly resolvedPathValue: ComputedRef<string | undefined>
  private readonly rawTreeValue: ComputedRef<unknown>
  private readonly watcherScope = effectScope(true)
  private readonly listeners = new Map<string, Set<JsonTreeListener<T>>>()
  private lengthCache = new Map<string, number>()
  private visiblePaths: Set<string> | undefined
  private matchedNodeCount = 0
  private suppressRawChange = false
  private destroyed = false

  constructor(
    readonly model: JsonModel<T>,
    readonly path: string,
    context?: Ui5ModelBindingContext,
    filters?: JsonListFilter | JsonListFilter[],
    readonly parameters: JsonTreeBindingParameters = {},
    sorters?: JsonListSorter | JsonListSorter[],
  ) {
    this.contextValue = shallowRef(context)
    this.applicationFilters = shallowRef(asList(filters))
    this.sorters = shallowRef(asList(sorters))
    validateFilters(this.applicationFilters.value)
    this.resolvedPathValue = computed(() => resolvePath(this.path, this.contextValue.value, this.model.isLegacySyntax()))
    this.rawTreeValue = computed(() => {
      const resolvedPath = this.resolvedPathValue.value
      return resolvedPath === undefined ? undefined : this.model.getProperty(resolvedPath)
    })
    this.rebuildFilterIndex()
    this.watcherScope.run(() => watch(
      this.rawTreeValue,
      () => {
        if (!this.suppressRawChange && !this.destroyed)
          this.updateTree('Change')
      },
      { deep: true, flush: 'sync' },
    ))
  }

  getPath(): string {
    return this.path
  }

  getResolvedPath(): string | undefined {
    return this.resolvedPathValue.value
  }

  getModel(): JsonModel<T> {
    return this.model
  }

  getContext(): Ui5ModelBindingContext | undefined {
    return this.contextValue.value
  }

  getParameters(): JsonTreeBindingParameters {
    return this.parameters
  }

  isRelative(): boolean {
    return !this.path.startsWith('/')
  }

  isResolved(): boolean {
    return this.resolvedPathValue.value !== undefined
  }

  setContext(context?: Ui5ModelBindingContext): this {
    if (this.contextValue.value !== context) {
      this.suppressRawChange = true
      this.contextValue.value = context
      this.suppressRawChange = false
      if (this.isRelative())
        this.updateTree('Context')
    }
    return this
  }

  getRootContexts(startIndex = 0, length?: number): JsonModelContext<T>[] {
    const resolvedPath = this.resolvedPathValue.value
    const tree = this.rawTreeValue.value
    if (resolvedPath === undefined || !tree || typeof tree !== 'object')
      return []

    let entries: JsonTreeEntry[]
    if (Array.isArray(tree)) {
      entries = this.entriesForNode(tree, resolvedPath)
    }
    else if (this.parameters.displayRootNode === true) {
      entries = [this.makeEntry(tree, resolvedPath, 0)]
    }
    else {
      entries = this.entriesForNode(tree, resolvedPath)
    }

    return this.sortAndFilter(entries, resolvedPath, startIndex, length)
  }

  getNodeContexts(context: Ui5ModelBindingContext, startIndex = 0, length?: number): JsonModelContext<T>[] {
    if (!context)
      return []
    const path = normalizeAbsolutePath(context.getPath())
    const node = this.model.getProperty(path)
    if (!node || typeof node !== 'object') {
      this.lengthCache.set(path, 0)
      return []
    }
    return this.sortAndFilter(this.entriesForNode(node, path), path, startIndex, length)
  }

  hasChildren(context?: Ui5ModelBindingContext | null): boolean {
    return context ? this.getChildCount(context) > 0 : false
  }

  getChildCount(context?: Ui5ModelBindingContext | null): number {
    const path = context?.getPath() ?? this.resolvedPathValue.value
    if (path === undefined)
      return 0
    const key = normalizeAbsolutePath(path)
    const cached = this.lengthCache.get(key)
    if (cached !== undefined)
      return cached
    if (context)
      this.getNodeContexts(context)
    else
      this.getRootContexts()
    return this.lengthCache.get(key) ?? 0
  }

  getCount(): number | undefined {
    const tree = this.rawTreeValue.value
    if (this.resolvedPathValue.value === undefined)
      return undefined
    if (this.combinedFilters().length)
      return this.matchedNodeCount
    return countTreeNodes(tree, this.parameters.arrayNames)
  }

  sort(sorters?: JsonListSorter | JsonListSorter[]): this
  sort(sorters?: unknown): this
  sort(sorters?: unknown): this {
    const normalized = asList(sorters as JsonListSorter | JsonListSorter[] | undefined)
    if (normalized.some(sorter => !sorter || typeof sorter.path !== 'string'))
      throw new TypeError('Each JSON tree sorter needs a path.')
    this.sorters.value = normalized
    this.lengthCache.clear()
    this.fireEvent('change', { reason: 'Sort' })
    this.fireEvent('sort', { sorters: [...normalized] })
    return this
  }

  filter(filters?: JsonListFilter | JsonListFilter[], filterType?: JsonListFilterType): this
  filter(filters?: unknown, filterType?: string): this
  filter(filters?: unknown, filterType?: string): this {
    const next = asList(filters as JsonListFilter | JsonListFilter[] | undefined)
    if (next.some(filter => !filter || typeof filter !== 'object'))
      throw new TypeError('JSON tree filters must be filter descriptors.')
    validateFilters(next)
    if (filterType === 'Application') {
      this.applicationFilters.value = next
    }
    else if (filterType === 'ApplicationBound') {
      this.boundApplicationFilters.value = next
    }
    else if (filterType === 'Control') {
      this.controlFilters.value = next
    }
    else {
      this.controlFilters.value = next
      this.applicationFilters.value = []
    }
    this.rebuildFilterIndex()
    this.lengthCache.clear()
    this.fireEvent('change', { reason: 'Filter' })
    this.fireEvent('filter', { filters: next })
    return this
  }

  attachChange(handler: JsonTreeBindingEventHandler<T>, context?: unknown): this {
    return this.attachEvent('change', handler, context)
  }

  detachChange(handler: JsonTreeBindingEventHandler<T>, context?: unknown): this {
    return this.detachEvent('change', handler, context)
  }

  attachSort(handler: JsonTreeBindingEventHandler<T>, context?: unknown): this {
    return this.attachEvent('sort', handler, context)
  }

  detachSort(handler: JsonTreeBindingEventHandler<T>, context?: unknown): this {
    return this.detachEvent('sort', handler, context)
  }

  attachFilter(handler: JsonTreeBindingEventHandler<T>, context?: unknown): this {
    return this.attachEvent('filter', handler, context)
  }

  detachFilter(handler: JsonTreeBindingEventHandler<T>, context?: unknown): this {
    return this.detachEvent('filter', handler, context)
  }

  attachEvent(name: string, handler: JsonTreeBindingEventHandler<T>, context?: unknown): this {
    const listeners = this.listeners.get(name) ?? new Set<JsonTreeListener<T>>()
    listeners.add({ handler, context })
    this.listeners.set(name, listeners)
    return this
  }

  detachEvent(name: string, handler: JsonTreeBindingEventHandler<T>, context?: unknown): this {
    const listeners = this.listeners.get(name)
    if (listeners) {
      for (const listener of listeners) {
        if (listener.handler === handler && listener.context === context)
          listeners.delete(listener)
      }
      if (listeners.size === 0)
        this.listeners.delete(name)
    }
    return this
  }

  refresh(): this {
    this.updateTree('Refresh')
    return this
  }

  checkUpdate(forceUpdate = false): this {
    this.rebuildFilterIndex()
    this.lengthCache.clear()
    if (forceUpdate)
      this.fireEvent('change', { reason: 'Change' })
    return this
  }

  getFilterInfo(): JsonListFilter[] | null {
    const filters = this.combinedFilters()
    return filters.length ? filters : null
  }

  destroy(): void {
    if (this.destroyed)
      return
    this.destroyed = true
    this.watcherScope.stop()
    this.listeners.clear()
    this.lengthCache.clear()
  }

  private combinedFilters(): JsonListFilter[] {
    return [...this.applicationFilters.value, ...this.boundApplicationFilters.value, ...this.controlFilters.value]
  }

  private entriesForNode(node: unknown, path: string): JsonTreeEntry[] {
    if (Array.isArray(node)) {
      return node.flatMap((child, index) => child && typeof child === 'object'
        ? [this.makeEntry(child, `${path}/${index}`, index)]
        : [])
    }
    if (!node || typeof node !== 'object')
      return []

    const record = node as Record<string, unknown>
    const keys = this.parameters.arrayNames ?? Object.keys(record)
    const entries: JsonTreeEntry[] = []
    for (const key of keys) {
      const child = record[key]
      if (Array.isArray(child)) {
        child.forEach((item, index) => {
          if (item && typeof item === 'object')
            entries.push(this.makeEntry(item, `${path}/${key}/${index}`, index))
        })
      }
      else if (child && typeof child === 'object') {
        entries.push(this.makeEntry(child, `${path}/${key}`, entries.length))
      }
    }
    return entries
  }

  private makeEntry(value: unknown, path: string, sourceIndex: number): JsonTreeEntry {
    const normalizedPath = normalizeAbsolutePath(path)
    const segments = normalizedPath.split('/').filter(Boolean)
    return { key: segments.at(-1) ?? '', path: normalizedPath, sourceIndex, value }
  }

  private sortAndFilter(entries: JsonTreeEntry[], cachePath: string, startIndex = 0, length?: number): JsonModelContext<T>[] {
    const filters = this.combinedFilters()
    const visible = this.visiblePaths
    let selected = filters.length && visible
      ? entries.filter(entry => visible.has(entry.path))
      : entries
    if (this.sorters.value.length) {
      selected = [...selected].sort((first, second) => {
        for (const sorter of this.sorters.value) {
          const firstValue = readListValue(first.value, sorter.path)
          const secondValue = readListValue(second.value, sorter.path)
          const comparison = sorter.comparator
            ? sorter.comparator(firstValue, secondValue)
            : compareListValues(firstValue, secondValue)
          if (comparison)
            return (sorter.descending ? -1 : 1) * comparison
        }
        return first.sourceIndex - second.sourceIndex
      })
    }
    this.lengthCache.set(normalizeAbsolutePath(cachePath), selected.length)
    const start = Math.max(0, Math.floor(startIndex || 0))
    const requestedLength = length || this.model.getSizeLimit()
    const count = Math.max(0, Math.floor(requestedLength))
    return selected.slice(start, start + count).map(entry => this.model.getContext(entry.path))
  }

  private rebuildFilterIndex(): void {
    const filters = this.combinedFilters()
    if (!filters.length) {
      this.visiblePaths = undefined
      this.matchedNodeCount = 0
      return
    }

    const resolvedPath = this.resolvedPathValue.value
    const tree = this.rawTreeValue.value
    const visible = new Set<string>()
    const activePath = new WeakSet<object>()
    let matchedCount = 0
    const visit = (entry: JsonTreeEntry): boolean => {
      if (!entry.value || typeof entry.value !== 'object' || activePath.has(entry.value))
        return false
      activePath.add(entry.value)
      let hasVisibleChild = false
      for (const child of this.entriesForNode(entry.value, entry.path)) {
        if (visit(child))
          hasVisibleChild = true
      }
      activePath.delete(entry.value)
      const context = this.model.getContext(entry.path)
      const matches = matchesFilterSet(filters, entry, context)
      if (matches)
        matchedCount++
      const isVisible = matches || hasVisibleChild
      if (isVisible)
        visible.add(entry.path)
      return isVisible
    }

    if (resolvedPath !== undefined && tree && typeof tree === 'object') {
      if (Array.isArray(tree)) {
        this.entriesForNode(tree, resolvedPath).forEach(entry => visit(entry))
      }
      else if (this.parameters.displayRootNode === true) {
        visit(this.makeEntry(tree, resolvedPath, 0))
      }
      else {
        this.entriesForNode(tree, resolvedPath).forEach(entry => visit(entry))
      }
    }
    this.visiblePaths = visible
    this.matchedNodeCount = matchedCount
  }

  private updateTree(reason: JsonListBindingChangeReason): void {
    if (this.destroyed)
      return
    this.rebuildFilterIndex()
    this.lengthCache.clear()
    this.fireEvent('change', { reason })
  }

  private fireEvent(name: string, parameters: Record<string, unknown>): void {
    const listeners = this.listeners.get(name)
    if (!listeners?.size)
      return
    const event: JsonTreeBindingEvent<T> = {
      source: this,
      ...(typeof parameters.reason === 'string' ? { reason: parameters.reason as JsonListBindingChangeReason } : {}),
      ...(Array.isArray(parameters.filters) ? { filters: parameters.filters as JsonListFilter[] } : {}),
      ...(Array.isArray(parameters.sorters) ? { sorters: parameters.sorters as JsonListSorter[] } : {}),
      getSource: () => this,
      getParameter: name => parameters[name],
      getParameters: () => ({ ...parameters }),
    }
    for (const listener of [...listeners])
      listener.handler.call(listener.context, event)
  }
}

export function createJsonModel<T extends object = Record<string, unknown>>(data?: T): JsonModel<T> {
  return new JsonModel(data)
}

/** Create a JSON list binding and release its reactive observer with the Vue scope. */
export function useJsonListBinding<T extends object = Record<string, unknown>>(
  model: JsonModel<T>,
  path: string,
  context?: Ui5ModelBindingContext,
  sorters?: JsonListSorter | JsonListSorter[],
  filters?: JsonListFilter | JsonListFilter[],
  parameters?: Record<string, unknown>,
): JsonListBinding<T> {
  const binding = model.bindList(path, context, sorters, filters, parameters)
  if (getCurrentScope())
    onScopeDispose(() => binding.destroy())
  return binding
}

/** Create a JSON tree binding and release its reactive observer with the Vue scope. */
export function useJsonTreeBinding<T extends object = Record<string, unknown>>(
  model: JsonModel<T>,
  path: string,
  context?: Ui5ModelBindingContext,
  filters?: JsonListFilter | JsonListFilter[],
  parameters?: JsonTreeBindingParameters,
  sorters?: JsonListSorter | JsonListSorter[],
): JsonTreeBinding<T> {
  const binding = model.bindTree(path, context, filters, parameters, sorters)
  if (getCurrentScope())
    onScopeDispose(() => binding.destroy())
  return binding
}

/** Provide a JSON model as the default model or under a named Vue injection key. */
export function provideJsonModel<T extends object>(model: JsonModel<T>, modelName?: string): JsonModel<T> {
  useUi5ModelContext().setModel(model, modelName)
  return model
}

/** Read an injected JSON model as a reactive computed reference. */
export function useJsonModel<T extends object = Record<string, unknown>>(modelName?: string): ComputedRef<JsonModel<T> | undefined> {
  const model = useUi5Model(modelName)
  return computed(() => model.value instanceof JsonModel ? model.value as JsonModel<T> : undefined)
}

/** Two-way Vue ref for an absolute or context-relative JSON model property. */
export function useJsonProperty<Value = unknown, T extends object = Record<string, unknown>>(
  model: JsonModel<T>,
  path: string,
  context?: Ui5ModelBindingContext | Ref<Ui5ModelBindingContext | undefined>,
  parameters?: JsonPropertyBindingModeParameters,
): WritableComputedRef<Value | undefined> {
  const binding = useJsonPropertyBinding(model, path, context, parameters)
  return binding.value as WritableComputedRef<Value | undefined>
}

/** Create a scope-managed JSON property binding with type conversion and formatter APIs. */
export function useJsonPropertyBinding<T extends object = Record<string, unknown>>(
  model: JsonModel<T>,
  path: string,
  context?: Ui5ModelBindingContext | Ref<Ui5ModelBindingContext | undefined>,
  parameters?: JsonPropertyBindingParameters,
): JsonPropertyBinding<T> {
  const currentContext = isRef(context) ? context.value : context
  const binding = model.bindProperty(path, currentContext, parameters)
  const stopContextWatch = isRef(context)
    ? watch(context as Ref<Ui5ModelBindingContext | undefined>, nextContext => binding.setContext(nextContext), { flush: 'sync' })
    : undefined
  if (getCurrentScope()) {
    onScopeDispose(() => {
      stopContextWatch?.()
      binding.destroy()
    })
  }
  return binding
}
