// What the guard scripts share for reading this machine: git, files and the list of place terms.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { loadPlaceTerms } from './place-terms.mjs'

/** Runs git and answers its output, or null when it fails. */
export function git(...args) {
  try {
    return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })
  } catch {
    return null
  }
}

/** A file's text, or null when it can't be read. */
export function read(file) {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return null
  }
}

/** The parsed list of place terms on this machine, or null when there is none. */
export function placeTerms() {
  return loadPlaceTerms({ git, readFile: read })
}
