// commit-msg hook: the first line must be a Conventional Commits header, and the message must name
// no real place (docs/adr/0002, decision 5).
import { readFileSync } from 'node:fs'
import { checkCommitMessage } from './lib/guards.mjs'
import { placeTerms } from './lib/local.mjs'
import { NO_LIST_NOTE, describeHit, messageBody, scanText } from './lib/place-terms.mjs'

const file = process.argv[2]
if (file === undefined) {
  console.error('usage: node scripts/check-commit-msg.mjs <commit message file>')
  process.exit(2)
}
const message = readFileSync(file, 'utf8')

const problems = []
const header = checkCommitMessage(message)
if (header !== null) problems.push(header)

const terms = placeTerms()
if (terms === null) {
  console.log(`check-commit-msg: ${NO_LIST_NOTE}`)
} else {
  for (const hit of scanText(messageBody(message), terms)) problems.push(describeHit(`commit message, line ${hit.line}`, hit.listLine))
}

if (problems.length > 0) {
  console.error(['Commit blocked:', ...problems.map((p) => `  - ${p}`)].join('\n'))
  process.exit(1)
}
