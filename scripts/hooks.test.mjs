// The hooks and the gate's guards, run for real in a throwaway git repo with a throwaway list of
// invented place terms. Nothing here reads the owner's own list.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { PRIVATE_DIR_KEY, TERMS_FILE } from './lib/place-terms.mjs'

const scripts = dirname(fileURLToPath(import.meta.url))
const made = []
after(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
})

/** A fresh repo. With `terms`, it also gets a private folder holding that list. */
function repo(terms) {
  const dir = mkdtempSync(join(tmpdir(), 'sp-guard-'))
  made.push(dir)
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  git('init', '--quiet')
  // A name too short to search for, so the owner-name check stays out of these tests.
  git('config', '--local', 'user.name', 't p')
  git('config', '--local', 'user.email', 'tester@example.com')
  if (terms !== undefined) {
    const priv = mkdtempSync(join(tmpdir(), 'sp-private-'))
    made.push(priv)
    writeFileSync(join(priv, TERMS_FILE), terms.join('\n'))
    git('config', '--local', PRIVATE_DIR_KEY, priv)
  }
  const write = (file, text) => {
    mkdirSync(dirname(join(dir, file)), { recursive: true })
    writeFileSync(join(dir, file), text)
  }
  const run = (script, ...args) => {
    const done = spawnSync(process.execPath, [join(scripts, script), ...args], { cwd: dir, encoding: 'utf8' })
    return { status: done.status, out: `${done.stdout}\n${done.stderr}` }
  }
  return { dir, git, write, run }
}

const TERMS = ['Sampletown', 'Mockford']

test('a staged line holding a term is refused by the pre-commit hook, and the output shows no term', () => {
  const r = repo(TERMS)
  r.write('notes.md', 'a fine walk\nwe parked near mockford today\n')
  r.git('add', 'notes.md')
  const done = r.run('guard-staged.mjs')
  assert.equal(done.status, 1)
  assert.match(done.out, /notes\.md:2: a real place name \(term on line 2 of the list/)
  assert.doesNotMatch(done.out, /mockford/i)
})

test('a staged line with no term passes', () => {
  const r = repo(TERMS)
  r.write('notes.md', 'a fine walk at Example Mill Ruins\n')
  r.git('add', 'notes.md')
  assert.equal(r.run('guard-staged.mjs').status, 0)
})

test('a commit message holding a term is refused the same way', () => {
  const r = repo(TERMS)
  r.write('msg.txt', 'feat(walks): log the walk\n\nThe one out past Sampletown.\n')
  const done = r.run('check-commit-msg.mjs', 'msg.txt')
  assert.equal(done.status, 1)
  assert.match(done.out, /commit message, line 3: a real place name \(term on line 1 of the list/)
  assert.doesNotMatch(done.out, /sampletown/i)
})

test('the gate finds a term in a tracked file', () => {
  const r = repo(TERMS)
  r.write('docs/plan.md', 'start in Mockford\n')
  const done = r.run('check-personal.mjs')
  assert.equal(done.status, 1)
  assert.match(done.out, /docs\/plan\.md:1: a real place name/)
  assert.doesNotMatch(done.out, /mockford/i)
})

test('with no list, the hooks and the gate pass and say that place names are not being checked', () => {
  const r = repo()
  r.write('notes.md', 'we parked near Mockford today\n')
  r.git('add', 'notes.md')
  r.write('msg.txt', 'docs: a note about Sampletown\n')
  for (const done of [r.run('guard-staged.mjs'), r.run('check-commit-msg.mjs', 'msg.txt'), r.run('check-personal.mjs')]) {
    assert.equal(done.status, 0, done.out)
    assert.match(done.out, /place names are not being checked/)
  }
})

test('local state, a database file and stray SQL are each refused when staged', () => {
  for (const file of ['.dev.vars', '.wrangler/state/local.json', 'copy.sqlite', 'dump.sql']) {
    const r = repo()
    r.write(file, 'x\n')
    r.git('add', '-f', file)
    const done = r.run('guard-staged.mjs')
    assert.equal(done.status, 1, `${file} should be refused`)
    assert.match(done.out, /never commit this/)
  }
  const ok = repo()
  ok.write('migrations/0001_first.sql', 'CREATE TABLE t (id TEXT);\n')
  ok.git('add', 'migrations/0001_first.sql')
  assert.equal(ok.run('guard-staged.mjs').status, 0)
})

test('a fixture coordinate outside the box fails the gate, and one inside passes', () => {
  const inside = repo()
  inside.write('fixtures/sample-county/places.json', JSON.stringify([{ name: 'Example Mill Ruins', lat: 30.563, lon: -39.412 }]))
  assert.equal(inside.run('check-fixtures.mjs').status, 0)

  const outside = repo()
  const place = { name: 'Example Mill Ruins', lon: -39.412 }
  place[['l', 'at'].join('')] = 12 + 0.5
  outside.write('fixtures/sample-county/places.json', JSON.stringify([place]))
  const done = outside.run('check-fixtures.mjs')
  assert.equal(done.status, 1)
  assert.match(done.out, /places\.json: \[0\]\.lat is a latitude outside the invented region's box/)
})
