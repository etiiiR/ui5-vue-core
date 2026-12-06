import { describe, expect, it } from 'vitest'
import { computed, createApp, h, nextTick } from 'vue'
import { JsonModel } from '../../src/models/jsonModel'
import { provideUi5Models, useUi5Model } from '../../src/ui5ModelContext'

describe('ui5 model reactivity', () => {
  it('updates an already-read injection when the same component provides a model', async () => {
    const inheritedModel = { name: 'Inherited' }
    const localModel = { name: 'Local' }
    const host = document.createElement('div')
    const app = createApp({
      setup() {
        provideUi5Models({ default: inheritedModel })
        return () => h({
          setup() {
            const model = useUi5Model()
            expect(model.value).toBe(inheritedModel)
            const scope = provideUi5Models({ default: localModel })
            expect(model.value).toBe(localModel)
            void nextTick(() => scope.setModel(null))
            return () => String((model.value as { name?: string } | undefined)?.name)
          },
        })
      },
    })
    try {
      app.mount(host)
      expect(host.textContent).toBe('Local')
      await nextTick()
      await nextTick()
      expect(host.textContent).toBe('Inherited')
    }
    finally {
      app.unmount()
    }
  })

  it('updates existing JSON bindings when path handling or the size limit changes', () => {
    const model = new JsonModel({ items: [{ name: 'First' }, { name: 'Second' }] })
    const property = model.bindProperty('items/0/name')
    const list = model.bindList('items')
    const page = computed(() => list.getContexts())
    try {
      expect(property.value.value).toBeUndefined()
      expect(page.value).toHaveLength(0)
      model.setLegacySyntax(true)
      expect(property.value.value).toBe('First')
      expect(page.value).toHaveLength(2)
      model.setSizeLimit(1)
      expect(page.value).toHaveLength(1)
      model.setLegacySyntax(false)
      expect(property.value.value).toBeUndefined()
      expect(page.value).toHaveLength(0)
    }
    finally {
      property.destroy()
      list.destroy()
    }
  })
})
