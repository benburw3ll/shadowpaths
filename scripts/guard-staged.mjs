// pre-commit hook: refuses staged files that must never be committed, secret-shaped strings,
// personal values and real place names in the staged text. Also runs gitleaks when it is installed
// (CI always runs it).
import { spawnSync } from 'node:child_process'
import { forbiddenPaths, scanAddedLines } from './lib/guards.mjs'
import { git, placeTerms, read } from './lib/local.mjs'
import { nameWords, ownerNameWords, scanFile } from './lib/personal.mjs'
import { NO_LIST_NOTE, describeHit, scanAddedLinesForTerms, termsIn } from './lib/place-terms.mjs'

const staged = (git('diff', '--cached', '--name-only', '-z', '--diff-filter=ACMR') ?? '').split('\0').filter(Boolean)
const diff = git('diff', '--cached', '-U0', '--no-color', '--no-ext-diff') ?? ''

// The owner's name: profile.local.json (gitignored) in this checkout, else git's user.name.
let names = ownerNameWords(read('profile.local.json'))
if (names.length === 0) names = nameWords((git('config', 'user.name') ?? '').trim())

const personal = staged.flatMap((f) => {
  const text = git('show', `:${f}`)
  return text === null ? [] : scanFile(f, text, names)
})

// Real place names (docs/adr/0002, decision 5): the staged lines and the staged paths.
const terms = placeTerms()
if (terms === null) console.log(`guard-staged: ${NO_LIST_NOTE}`)
const places =
  terms === null
    ? []
    : [
        ...scanAddedLinesForTerms(diff, terms).map((f) => describeHit(`${f.file}:${f.line}`, f.listLine)),
        ...staged.flatMap((f, i) => termsIn(f, terms).map((listLine) => describeHit(`staged path ${i + 1}`, listLine))),
      ]

const problems = [
  ...forbiddenPaths(staged),
  ...scanAddedLines(diff).map((f) => `${f.file}:${f.line}: possible ${f.kind}`),
  ...personal.map((f) => `${f.file}:${f.line}: personal value (${f.kind})`),
  ...places,
]

const gitleaks = spawnSync('gitleaks', ['git', '--pre-commit', '--staged', '--redact', '--no-banner'], { stdio: 'inherit' })
if (gitleaks.error) {
  console.warn('guard-staged: gitleaks is not installed, so only the built-in checks ran. Install it with: winget install Gitleaks.Gitleaks')
} else if (gitleaks.status !== 0) {
  problems.push('gitleaks reported a likely secret (see above)')
}

if (problems.length > 0) {
  console.error(['Commit blocked:', ...problems.map((p) => `  - ${p}`)].join('\n'))
  console.error('Unstage these (git restore --staged <path>) or fix them. Never bypass this hook.')
  process.exit(1)
}
