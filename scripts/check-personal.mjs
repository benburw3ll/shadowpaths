// Gate step: refuses personal values and real place names in the repo (see lib/personal.mjs and
// lib/place-terms.mjs). The owner's name comes from profile.local.json in this checkout (gitignored)
// or, without one, `git config user.name`; the place terms come from the private folder on the
// owner's machine. Both are only searched for, never printed. CI has neither, so these two checks
// run on the owner's machine, where the pre-commit hook and the local gate catch them.
import { git, placeTerms, read } from './lib/local.mjs'
import { nameWords, ownerNameWords, scanFile } from './lib/personal.mjs'
import { NO_LIST_NOTE, describeHit, scanText, termsIn } from './lib/place-terms.mjs'

let names = ownerNameWords(read('profile.local.json'))
if (names.length === 0) names = nameWords((git('config', 'user.name') ?? '').trim())
if (names.length === 0) console.log('check-personal: no owner name known here, so the name check is off')

const terms = placeTerms()
if (terms === null) console.log(`check-personal: ${NO_LIST_NOTE}`)

const TEXT = /\.(md|txt|ts|tsx|js|mjs|cjs|json|jsonc|geojson|yml|yaml|toml|css|html|sh|ps1|sql|csv|tsv|svg|webmanifest)$/i
const LOCKFILE = /(^|\/)(pnpm-lock\.yaml|package-lock\.json)$/

const files = (git('ls-files', '-z', '--cached', '--others', '--exclude-standard') ?? '').split('\0').filter(Boolean)
const findings = []
const places = []
files.forEach((f, i) => {
  if (terms !== null) for (const listLine of termsIn(f, terms)) places.push(describeHit(`tracked path ${i + 1}`, listLine))
  const text = read(f)
  if (text === null) return
  findings.push(...scanFile(f, text, names))
  if (terms !== null && TEXT.test(f) && !LOCKFILE.test(f)) {
    for (const hit of scanText(text, terms)) places.push(describeHit(`${f}:${hit.line}`, hit.listLine))
  }
})

if (findings.length > 0 || places.length > 0) {
  const what = {
    'user-path': 'a Windows user folder',
    'time-zone': 'a hard-coded time zone (read it from settings)',
    'owner-name': "the owner's name",
  }
  console.error(
    ['Personal values in the repo:', ...findings.map((f) => `  ${f.file}:${f.line}: ${what[f.kind]}`), ...places.map((p) => `  ${p}`)].join('\n'),
  )
  console.error('These belong in settings, secrets or the data home, never in the repo. Examples use Sample County only.')
  process.exit(1)
}
console.log(`check-personal: ${files.length} files clean`)
