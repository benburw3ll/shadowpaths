// The guard for real place names (docs/adr/0002, decision 5). The list of terms lives only on the
// owner's machine, as place-terms.txt in the private folder, which is found with
// `git config --local shadowpaths.private-dir`: no path is in code. These are pure functions over
// text so they can be unit-tested; the scripts in scripts/ find the list and report.
//
// A hit never carries the term: only where it was found and the term's line number in the list.

/** The file's name inside the private folder. */
export const TERMS_FILE = 'place-terms.txt'

/** The git config key that holds the private folder's path. It lives in .git/config, never in a file. */
export const PRIVATE_DIR_KEY = 'shadowpaths.private-dir'

/** The one line each check prints when there is no list. A fresh clone and CI are in that state. */
export const NO_LIST_NOTE = 'place names are not being checked here (no list of place terms on this machine)'

const APOSTROPHES = /['\u2019\u02BC]/g
const NOT_WORD = /[^\p{L}\p{N}]+/gu

/**
 * Folds text for matching: lower case, apostrophes dropped, and every run of spaces and
 * punctuation turned into one space, with a space at each end. So "St. Example's-Mill" and
 * "st examples mill" fold to the same thing, and a term can be matched as whole words.
 */
export function foldText(text) {
  const words = text.normalize('NFKC').toLowerCase().replace(APOSTROPHES, '').replace(NOT_WORD, ' ').trim()
  return words === '' ? ' ' : ` ${words} `
}

/**
 * Reads the list: one term a line. Blank lines and lines starting with # are skipped. Each term
 * keeps the number of its line in the file, which is all a hit ever says about it.
 */
export function parseTerms(listText) {
  const text = listText.charCodeAt(0) === 0xfeff ? listText.slice(1) : listText
  const terms = []
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim()
    if (line === '' || line.startsWith('#')) return
    const folded = foldText(line)
    if (folded.trim() !== '') terms.push({ folded, listLine: i + 1 })
  })
  return terms
}

/** The list lines of the terms found in one piece of text, as whole words. */
export function termsIn(text, terms) {
  if (terms.length === 0) return []
  const folded = foldText(text)
  if (folded === ' ') return []
  return terms.filter((t) => folded.includes(t.folded)).map((t) => t.listLine)
}

/** Findings for a whole text: { line, listLine } for each term found on each line. */
export function scanText(text, terms) {
  if (terms.length === 0) return []
  const findings = []
  text.split('\n').forEach((content, i) => {
    for (const listLine of termsIn(content, terms)) findings.push({ line: i + 1, listLine })
  })
  return findings
}

/**
 * Findings for the added lines of a unified diff (`git diff --cached -U0`): { file, line, listLine }.
 */
export function scanAddedLinesForTerms(diff, terms) {
  if (terms.length === 0) return []
  const findings = []
  let file = ''
  let line = 0
  for (const text of diff.split('\n')) {
    if (text.startsWith('+++ ')) {
      file = text.slice(4).replace(/^b\//, '')
    } else if (text.startsWith('@@')) {
      line = Number(/\+(\d+)/.exec(text)?.[1] ?? 0)
    } else if (text.startsWith('+')) {
      for (const listLine of termsIn(text.slice(1), terms)) findings.push({ file, line, listLine })
      line++
    }
  }
  return findings
}

/** A commit message without git's own comment lines. */
export function messageBody(message) {
  return message
    .split(/\r?\n/)
    .filter((l) => !l.startsWith('#'))
    .join('\n')
}

/**
 * Finds and reads the list. `git` runs a git command and answers its output or null; `readFile`
 * answers a file's text or null. Answers the parsed terms, or null when no folder is set or the
 * folder holds no list.
 */
export function loadPlaceTerms({ git, readFile }) {
  const dir = (git('config', '--local', '--get', PRIVATE_DIR_KEY) ?? '').trim()
  if (dir === '') return null
  const text = readFile(`${dir.replace(/[\\/]+$/, '')}/${TERMS_FILE}`)
  if (text === null) return null
  return parseTerms(text)
}

/** One report line for a hit. It names the place in the repo and the term's line in the list, never the term. */
export function describeHit(where, listLine) {
  return `${where}: a real place name (term on line ${listLine} of the list of place terms)`
}
