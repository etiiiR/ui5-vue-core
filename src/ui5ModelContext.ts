import type { ComponentInternalInstance, ComputedRef, InjectionKey, ShallowRef } from 'vue'
import { computed, getCurrentInstance, inject, provide, shallowReactive, shallowRef } from 'vue'

export type Ui5ModelInstance = object

export interface Ui5ModelBindingContext {
  getPath: () => string
  getObject?: (path?: string) => unknown
  getProperty?: (path: string) => unknown
  /** Synchronize selection for model contexts that support ListBase selection state. */
  setSelected?: (selected: boolean) => void
  /** Expand an OData V4 hierarchy or data-aggregation node. */
  expand?: () => unknown
  /** Collapse an OData V4 hierarchy or data-aggregation node. */
  collapse?: () => unknown
}

export interface Ui5ModelContext {
  /** Resolve a named model, or the default model when the name is omitted. */
  getModel: (modelName?: string) => Ui5ModelInstance | undefined
  /** Set or remove a model on this Vue provider level. */
  setModel: (model: Ui5ModelInstance | null | undefined, modelName?: string) => Ui5ModelContext
  /** Check for any model, or for a named model when a name is supplied. */
  hasModel: (modelName?: string) => boolean
  /** Return only models owned by this provider, excluding inherited entries. */
  getOwnModels: () => ReadonlyMap<string, Ui5ModelInstance>
  /** Return only binding contexts owned by this provider, excluding inherited entries. */
  getOwnBindingContexts?: () => ReadonlyMap<string, Ui5ModelBindingContext | null>
  /** Resolve the context inherited from the parent provider, ignoring local overrides. */
  getParentBindingContext?: (modelName?: string) => Ui5ModelBindingContext | null | undefined
  /** Resolve a binding context; null is an explicit mask for inherited context. */
  getBindingContext: (modelName?: string) => Ui5ModelBindingContext | null | undefined
  /** Set a context; null masks inheritance, while undefined removes the local override. */
  setBindingContext: (context: Ui5ModelBindingContext | null | undefined, modelName?: string) => Ui5ModelContext
}

const ui5ModelsKey: InjectionKey<Ui5ModelContext> = Symbol('ui5-vue-models')
const contextsByComponent = new WeakMap<ComponentInternalInstance, ShallowRef<Ui5ModelContext | undefined>>()

function localContext(instance: ComponentInternalInstance) {
  let context = contextsByComponent.get(instance)
  if (!context) {
    context = shallowRef<Ui5ModelContext>()
    contextsByComponent.set(instance, context)
  }
  return context
}

function normalizeModelName(modelName?: string) {
  return modelName === undefined || modelName === '' || modelName === 'default' ? '' : modelName
}

function createContext(parent?: Ui5ModelContext): Ui5ModelContext {
  const own = shallowReactive(new Map<string, Ui5ModelInstance>())
  const ownContexts = shallowReactive(new Map<string, Ui5ModelBindingContext | null>())
  const getModel = (modelName?: string) => {
    const name = normalizeModelName(modelName)
    return own.get(name) ?? parent?.getModel(name)
  }
  const hasModel = (modelName?: string) => {
    if (modelName !== undefined)
      return getModel(modelName) !== undefined
    return own.size > 0 || Boolean(parent?.hasModel())
  }
  const context: Ui5ModelContext = {
    getModel,
    setModel(model, modelName) {
      const name = normalizeModelName(modelName)
      if (model == null)
        own.delete(name)
      else
        own.set(name, model)
      return context
    },
    hasModel,
    getOwnModels() {
      return new Map(own)
    },
    getOwnBindingContexts() {
      return new Map(ownContexts)
    },
    getBindingContext(modelName) {
      const name = normalizeModelName(modelName)
      return ownContexts.has(name) ? ownContexts.get(name) : parent?.getBindingContext(name)
    },
    getParentBindingContext(modelName) {
      return parent?.getBindingContext(normalizeModelName(modelName))
    },
    setBindingContext(bindingContext, modelName) {
      const name = normalizeModelName(modelName)
      if (bindingContext === undefined)
        ownContexts.delete(name)
      else
        ownContexts.set(name, bindingContext)
      return context
    },
  }
  return context
}

function currentOrCreateContext(parentContext?: Ui5ModelContext): Ui5ModelContext {
  const instance = getCurrentInstance()
  const local = instance ? localContext(instance) : undefined
  if (local?.value)
    return local.value
  const context = createContext(parentContext ?? inject(ui5ModelsKey, undefined))
  provide(ui5ModelsKey, context)
  if (local)
    local.value = context
  return context
}

/**
 * Provide models to descendants using Vue's setup context. Use the empty key or
 * `default` for the unnamed SAP model and any other key for a named model.
 */
export function provideUi5Models(models: Record<string, Ui5ModelInstance> = {}): Ui5ModelContext {
  const context = currentOrCreateContext()
  for (const [name, model] of Object.entries(models))
    context.setModel(model, name)
  return context
}

/** Provide an existing model context through an additional Vue component boundary. */
export function provideUi5ModelContext(context: Ui5ModelContext): Ui5ModelContext {
  const instance = getCurrentInstance()
  if (!instance)
    throw new Error('provideUi5ModelContext() must be called during component setup.')
  provide(ui5ModelsKey, context)
  localContext(instance).value = context
  return context
}

/** Access inherited UI5-style models, while keeping ownership in Vue provide/inject. */
export function useUi5ModelContext(parentContext?: Ui5ModelContext): Ui5ModelContext {
  return currentOrCreateContext(parentContext)
}

/** Return a reactive model reference for use in Vue setup code. */
export function useUi5Model(modelName?: string): ComputedRef<Ui5ModelInstance | undefined> {
  const instance = getCurrentInstance()
  const local = instance ? localContext(instance) : undefined
  const inherited = inject(ui5ModelsKey, undefined)
  return computed(() => local?.value?.getModel(modelName) ?? inherited?.getModel(modelName))
}
