// The place-terms guard, on a throwaway list of invented terms. No real term appears here.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  PRIVATE_DIR_KEY,
  TERMS_FILE,
  describeHit,
  foldText,
  loadPlaceTerms,
  messageBody,
  parseTerms,
  scanAddedLinesForTerms,
  scanText,
  termsIn,
} from './place-terms.mjs'

const LIST = ['# towns', 'Sampletown', 'Mockford', '', "St. Example's Mill", 'Old Test Road'].join('\n')
const terms = parseTerms(LIST)

test('the list is one term a line, and each term keeps its line number', () => {
  assert.deepEqual(
    terms.map((t) => t.listLine),
    [2, 3, 5, 6],
  )
})

test('a term matches as whole words, with case ignored and spaces and punctuation folded', () => {
  assert.deepEqual(termsIn('we parked in MOCKFORD today', terms), [3])
  assert.deepEqual(termsIn('const town = "mockford";', terms), [3])
  assert.deepEqual(termsIn('mockford_grain_elevator', terms), [3])
  assert.deepEqual(termsIn('the st examples-mill walk', terms), [5])
  assert.deepEqual(termsIn('old   test, road', terms), [6])
  assert.equal(foldText("St. Example's  Mill"), ' st examples mill ')
})

test('part of a word is not a match, and neither are a term’s words out of order', () => {
  assert.deepEqual(termsIn('mockfordshire and unsampletown', terms), [])
  assert.deepEqual(termsIn('road test old', terms), [])
  assert.deepEqual(termsIn('', terms), [])
})

test('a hit names the line and the term’s line in the list, never the term', () => {
  const hits = scanText('first line\nsecond line near Sampletown\n', terms)
  assert.deepEqual(hits, [{ line: 2, listLine: 2 }])
  const said = describeHit('docs/notes.md:2', hits[0].listLine)
  assert.match(said, /docs\/notes\.md:2/)
  assert.match(said, /line 2 of the list/)
  assert.doesNotMatch(said, /sampletown/i)
})

test('only the added lines of a diff are scanned, with their file and line', () => {
  const diff = ['+++ b/src/place.ts', '@@ -3,0 +4,2 @@', '+const a = 1', "+const b = 'near Mockford'", '-const c = "Sampletown"'].join('\n')
  assert.deepEqual(scanAddedLinesForTerms(diff, terms), [{ file: 'src/place.ts', line: 5, listLine: 3 }])
})

test('git’s own comment lines are not part of a commit message', () => {
  assert.equal(messageBody('feat: a walk\n# Please enter the commit message\nRefs #1'), 'feat: a walk\nRefs #1')
})

test('the list is found through git config, and no folder or no file means no list', () => {
  const asked = []
  const git = (...args) => {
    asked.push(args.join(' '))
    return 'X:/somewhere/private\n'
  }
  const found = loadPlaceTerms({ git, readFile: (file) => (file === `X:/somewhere/private/${TERMS_FILE}` ? LIST : null) })
  assert.equal(found.length, 4)
  assert.deepEqual(asked, [`config --local --get ${PRIVATE_DIR_KEY}`])
  assert.equal(loadPlaceTerms({ git: () => null, readFile: () => LIST }), null)
  assert.equal(loadPlaceTerms({ git, readFile: () => null }), null)
})
