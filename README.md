# @ui5-vue/core

This is an independent open-source project. It is not affiliated with, sponsored by, or endorsed by SAP SE. SAP, SAPUI5, OpenUI5, UI5, and SAP Fiori are trademarks or registered trademarks of SAP SE in Germany and other countries and are used here only to describe compatibility.

Language, message bundles, date locale data and the JSON models shared by `@ui5-vue/odata` and `@ui5-vue/components`.

## Install after the npm release

```sh
pnpm add @ui5-vue/core vue
```

Every module is a subpath export, e.g. `@ui5-vue/core/ui5Locale`.

## Build locally

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
pnpm pack
```

## License

Copyright 2026 Etienne Roulet. Licensed under the [Apache License, Version 2.0](LICENSE).

Bundled third-party material keeps its own license. [NOTICE](NOTICE) lists each item, and [THIRDPARTY.md](THIRDPARTY.md) records where it came from and how it was changed.

## Trademarks

SAP, SAPUI5, OpenUI5, UI5, SAP Fiori and other SAP product names and logos are trademarks or registered trademarks of SAP SE (or an SAP affiliate company) in Germany and other countries. This project is not affiliated with, sponsored by, or endorsed by SAP SE. The Apache License does not grant permission to use SAP's trademarks.
