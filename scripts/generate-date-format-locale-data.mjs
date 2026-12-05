import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const cldrDirectory = process.env.UI5_CLDR_DIR ?? path.join(repositoryRoot, 'references/openui5/src/sap.ui.core/src/sap/ui/core/cldr')
const outputFile = path.join(repositoryRoot, 'src/ui5DateFormatLocaleData.ts')
const locales = {}

for (const fileName of fs.readdirSync(cldrDirectory).filter(name => name.endsWith('.json')).sort()) {
  const locale = path.basename(fileName, '.json')
  const cldr = JSON.parse(fs.readFileSync(path.join(cldrDirectory, fileName), 'utf8'))
  const quarters = cldr['ca-gregorian']?.quarters
  const months = cldr['ca-gregorian']?.months
  const relativePatterns = []
  for (const scale of ['year', 'quarter', 'month', 'week', 'day', 'hour', 'minute', 'second']) {
    const relativeEntries = cldr.dateFields?.[`${scale}-wide`] ?? {}
    for (const [name, pattern] of Object.entries(relativeEntries)) {
      if (name.startsWith('relative-type-')) {
        relativePatterns.push({ scale, value: Number(name.slice('relative-type-'.length)), pattern })
      }
      else if (name === 'relativeTime-type-future' || name === 'relativeTime-type-past') {
        const sign = name.endsWith('past') ? -1 : 1
        for (const value of Object.values(pattern)) {
          if (typeof value === 'string' && value.includes('{0}'))
            relativePatterns.push({ scale, sign, pattern: value })
        }
      }
    }
  }
  if (!quarters)
    continue
  locales[locale] = {
    quarters: {
      format: quarters.format,
      standAlone: quarters['stand-alone'] ?? quarters.format,
    },
    months: {
      format: months?.format,
      standAlone: months?.['stand-alone'] ?? months?.format,
    },
    days: {
      format: cldr['ca-gregorian']?.days?.format,
      standAlone: cldr['ca-gregorian']?.days?.['stand-alone'] ?? cldr['ca-gregorian']?.days?.format,
    },
    week: {
      firstDay: cldr['weekData-firstDay'] ?? null,
      minimalDays: cldr['weekData-minDays'] ?? null,
    },
    calendarWeek: cldr['sap-calendarWeek'] ?? null,
    datePlaceholder: cldr['sap-datePlaceholder'] ?? null,
    flexibleDayPeriods: cldr['ca-gregorian']?.flexibleDayPeriods?.format ?? null,
    dayPeriodRules: cldr.dayPeriodRules ?? null,
    relativePatterns,
  }
}

const header = `/* Modified from pinned OpenUI5 1.153.0 Unicode CLDR bundles. See UNICODE-LICENSE.txt. */\n`
const output = `${header}export const ui5DateFormatLocaleData = ${JSON.stringify(locales)} as const\n`
fs.writeFileSync(outputFile, output)
console.log(`Generated date-format locale data for ${Object.keys(locales).length} CLDR locales.`)
