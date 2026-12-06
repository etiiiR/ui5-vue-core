# @ui5-vue/core

[![CI](https://github.com/etiiiR/ui5-vue-core/actions/workflows/ci.yml/badge.svg)](https://github.com/etiiiR/ui5-vue-core/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![Vue 3.5+](https://img.shields.io/badge/vue-3.5%2B-42b883.svg)](https://vuejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6.svg)](https://www.typescriptlang.org)

**The foundation of the `@ui5-vue` packages:** a reactive JSON model with UI5-style binding, simple types, locale handling and message bundles for Vue 3. It has no UI, so it also works on its own in any Vue app.

![JSON model, property binding and a Vue ref in a control, with locale, message bundles and simple types below](docs/images/json-binding.svg)

## Features

- **JSON model:** absolute and context-relative paths (`/Products/0`, `Name`), `setProperty`, `setData` (merge or replace) and named models provided to child components.
- **Binding modes:** `TwoWay`, `OneWay` and `OneTime`, with formatters and change listeners.
- **Simple types:** String, Boolean, Integer, Float, Date, DateTime and Time, with locale-aware parsing, formatting and constraints.
- **Locale:** follows the `lang` and `dir` attributes of `<html>` reactively. Includes CLDR date data.
- **Message bundles:** typed per-component texts with English fallback and `{0}` placeholders, in 18 languages.

## Installation

The package is not on npm yet. Build it from source (Node.js 22.12+, pnpm 10):

```sh
git clone https://github.com/etiiiR/ui5-vue-core.git
cd ui5-vue-core
pnpm install --frozen-lockfile && pnpm build && pnpm pack

# in your app
npm install vue ../ui5-vue-core/ui5-vue-core-0.1.0.tgz
```

After the npm release: `npm install @ui5-vue/core vue`.

## Quick start

```ts
import { createJsonIntegerType, createJsonModel, formatUi5Message, resolveUi5Messages } from '@ui5-vue/core'

const model = createJsonModel({ order: { id: 'SO-1001', quantity: 3, items: [{ product: 'Ergo Keyboard' }] } })

model.setProperty('/order/quantity', 5)
const context = model.getContext('/order/items/0')
model.getProperty('product', context) // 'Ergo Keyboard'

const quantity = model.bindProperty('/order/quantity', undefined, {
  type: createJsonIntegerType({ locale: 'de-CH' }, { minimum: 1 }),
})
quantity.externalValue.value // '5'

const bundles = {
  en: { greeting: 'Hello {0}' },
  de: { greeting: 'Hallo {0}' },
  fr: { greeting: 'Bonjour {0}' },
  it: { greeting: 'Ciao {0}' },
}
formatUi5Message(resolveUi5Messages(bundles, 'de-CH').greeting, 'Etienne') // 'Hallo Etienne'
```

In a component, `useJsonProperty()` gives you a writable ref for `v-model`:

```vue
<script setup lang="ts">
import { createJsonModel, useJsonProperty } from '@ui5-vue/core'

const model = createJsonModel({ customer: { name: 'Ada' } })
const name = useJsonProperty<string>(model, '/customer/name')
</script>

<template>
  <input v-model="name">
  <p>Hello {{ model.getProperty('/customer/name') }}</p>
</template>
```

## API at a glance

| Export                                                                                                                                                                | Purpose                                                                                               |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `createJsonModel(data)`                                                                                                                                               | Reactive model with `getProperty`, `setProperty`, `setData`, `getContext`, `bindProperty`, `bindList` |
| `useJsonProperty(model, path, context?, { mode })`                                                                                                                    | Writable Vue ref bound to a model path                                                                |
| `useJsonPropertyBinding(...)`                                                                                                                                         | Full binding object, destroyed with the component scope                                               |
| `provideJsonModel(model, name?)` / `useJsonModel(name?)`                                                                                                              | Share a model with child components                                                                   |
| `createJsonStringType`, `createJsonBooleanType`, `createJsonIntegerType`, `createJsonFloatType`, `createJsonDateType`, `createJsonDateTimeType`, `createJsonTimeType` | Simple types for parsing, formatting and validation                                                   |
| `useUi5Messages(bundles)` / `resolveUi5Messages(bundles, lang)` / `formatUi5Message(text, ...args)`                                                                   | Message bundles                                                                                       |
| `useUi5LocaleLanguage()` / `useUi5LocaleDirection()`                                                                                                                  | Reactive language and right-to-left state                                                             |

Every module is also available as a subpath export, for example `@ui5-vue/core/ui5Locale`.

## Where it is used

![How the packages fit together](docs/images/architecture.svg)

[`@ui5-vue/odata`](https://github.com/etiiiR/ui5-vue-odata) builds its OData models on this package, and [`@ui5-vue/components`](https://github.com/etiiiR/ui5-vue-components) uses it for binding and texts. The [component guide](https://github.com/etiiiR/ui5-vue-components/blob/main/docs/guide.md#bind-a-local-json-model) covers the JSON model and its types in depth.

## Development

```sh
pnpm install --frozen-lockfile
pnpm typecheck && pnpm lint && pnpm test
pnpm build && pnpm check:package
```

## License

Copyright 2026 Etienne Roulet. Licensed under the [Apache License, Version 2.0](LICENSE). [NOTICE](NOTICE) and [THIRDPARTY.md](THIRDPARTY.md) list the third-party material: Apache-2.0 OpenUI5 texts and Unicode CLDR data.

### Attribution

If you use this project, please consider crediting **Etienne Roulet** in your README, documentation, or app credits. You can use “UI5 Vue Core by Etienne Roulet.”

## Trademarks

This is an independent open-source project. It is not affiliated with, sponsored by, or endorsed by SAP SE. SAP, SAPUI5, OpenUI5, UI5, SAP Fiori and other SAP product names and logos are trademarks or registered trademarks of SAP SE (or an SAP affiliate company) in Germany and other countries. They are used here only to describe compatibility.
