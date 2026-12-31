// The guards and the personal-values check, run by `node --test` in the gate. Fake secrets and
// user folders are assembled at run time so this file trips no guard itself.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkCommitMessage, checkPushRefs, forbiddenPaths, scanAddedLines } from './guards.mjs'
import { ownerNameWords, scanFile } from './personal.mjs'

test('forbidden paths are refused, ordinary ones pass', () => {
  assert.equal(forbiddenPaths(['data/brief.md', 'secrets/x', '.env', 'a/profile.local.json']).length, 4)
  assert.deepEqual(forbiddenPaths(['src/app.ts', '.env.example', 'docs/data.md']), [])
})

test('local state, database files, stray SQL and track files are refused; migrations pass', () => {
  const refused = [
    '.dev.vars',
    '.dev.vars.staging',
    '.wrangler/state/v3/d1/x.sqlite',
    'tmp/places.sqlite',
    'tmp/places.sqlite3',
    'backup/app.db',
    'backup/app.sqlite-wal',
    'export.sql',
    'migrations/meta/extra.sql',
    'cli/statements.sql',
    'walks/monday.gpx',
    'walks/monday.kml',
    'walks/monday.kmz',
  ]
  assert.deepEqual(forbiddenPaths(refused).length, refused.length)
  assert.deepEqual(forbiddenPaths(['migrations/0001_first.sql', '.dev.vars.example', 'src/worker/db/schema/places.ts', 'docs/deploy.md']), [])
})

test('a secret-shaped added line is found, with its file and line, never its text', () => {
  const token = 'gh' + 'p_' + 'a'.repeat(36)
  const diff = ['+++ b/src/config.ts', '@@ -0,0 +7,2 @@', '+const ok = 1', `+const t = '${token}'`].join('\n')
  assert.deepEqual(scanAddedLines(diff), [{ file: 'src/config.ts', line: 8, kind: 'GitHub token' }])
})

test('commit headers follow Conventional Commits', () => {
  assert.equal(checkCommitMessage('feat(ui): a first screen\n\nRefs #1'), null)
  assert.match(checkCommitMessage('added stuff'), /Conventional Commits/)
})

test('a push to main is refused, a branch push is not', () => {
  assert.match(checkPushRefs('refs/heads/main 1 refs/heads/main 0\n'), /blocked/)
  assert.equal(checkPushRefs('refs/heads/feat/x 1 refs/heads/feat/x 0\n'), null)
})

test('personal values: a user folder anywhere, a time zone in code, the owner name', () => {
  const folder = ['C:', 'Users', 'someone', 'app'].join('\\')
  assert.deepEqual(scanFile('docs/setup.md', `run it from ${folder}`, []).map((f) => f.kind), ['user-path'])
  const zone = ['Europe', 'Paris'].join('/')
  assert.deepEqual(scanFile('src/clock.ts', `const tz = '${zone}'`, []).map((f) => f.kind), ['time-zone'])
  assert.deepEqual(scanFile('src/clock.test.ts', `const tz = '${zone}'`, []), [])
  const names = ownerNameWords(JSON.stringify({ name: 'Sample Person' }))
  assert.deepEqual(scanFile('README.md', 'Built by sample for fun', names).map((f) => f.kind), ['owner-name'])
})
