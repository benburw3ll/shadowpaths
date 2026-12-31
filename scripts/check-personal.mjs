// Gate step: refuses personal values in the repo (see lib/personal.mjs). The owner's name comes from
// profile.local.json in this checkout (gitignored) or, without one, `git config user.name`; it is
// only searched for, never printed. CI usually has neither, so the name check runs on the owner's
// machine, where the pre-commit hook and the local gate catch it.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { nameWords, ownerNameWords, scanFile } from './lib/personal.mjs'

const read = (file) => {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return null
  }
}
const git = (...args) => {
  try {
    return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  } catch {
    return ''
  }
}

let names = ownerNameWords(read('profile.local.json'))
if (names.length === 0) names = nameWords(git('config', 'user.name').trim())
if (names.length === 0) console.log('check-personal: no owner name known here, so the name check is off')

const files = git('ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0').filter(Boolean)
const findings = files.flatMap((f) => {
  const text = read(f)
  return text === null ? [] : scanFile(f, text, names)
})

if (findings.length > 0) {
  const what = {
    'user-path': 'a Windows user folder',
    'time-zone': 'a hard-coded time zone (read it from settings)',
    'owner-name': "the owner's name",
  }
  console.error(['Personal values in the repo:', ...findings.map((f) => `  ${f.file}:${f.line}: ${what[f.kind]}`)].join('\n'))
  console.error('These belong in settings, secrets or the data home, never in the repo.')
  process.exit(1)
}
console.log(`check-personal: ${files.length} files clean`)
