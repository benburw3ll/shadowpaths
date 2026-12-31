// Reading a seed file (docs/seed-format.md). Everything in it is private, so nothing here ever puts
// a word of it in a message: a problem is named by the record's position and the field.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { SEED_FIELDS, SEED_FORMAT, SEED_VERSION, SeedFile, SeedRecord } from '../../src/shared/contracts/seed.ts'
import { CommandError, type CommandIo } from '../lib/command.ts'
import { insideCheckout, pathFrom, privateDir } from '../lib/private-dir.ts'

/** A seed is a list of names. Anything near this size is some other file. */
const MOST_BYTES = 64 * 1024 * 1024

/**
 * The file a command was given. A full path is taken as it is; a name alone is looked for in the
 * private folder. There is no default, and a path inside a checkout or a worktree is refused.
 */
export async function seedPath(io: CommandIo, given: string | undefined): Promise<string> {
  if (given === undefined) throw new CommandError('Give the path of the seed file. There is no default.')
  const path = isAbsolute(given) ? given : pathFrom(await privateDir(io), given)
  if (insideCheckout(path)) throw new CommandError('That path is inside a checkout, where the file could be committed. Move it to the private folder.')
  if (!existsSync(path) || !statSync(path).isFile()) throw new CommandError('There is no such file. A name alone is looked for in the private folder.')
  if (statSync(path).size > MOST_BYTES) throw new CommandError('That file is far too large to be a seed. Nothing was read.')
  return path
}

/** The text of a file that may have been saved by a Windows program: UTF-8 or UTF-16, with a mark or not. */
function textOf(bytes: Uint8Array): string {
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8'
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes)
  } catch {
    throw new CommandError('The file is not readable text. Save it as UTF-8 and try again.')
  }
}

/** The records of a seed file as they stand, not yet checked. */
export function openSeed(bytes: Uint8Array): unknown[] {
  let json: unknown
  try {
    json = JSON.parse(textOf(bytes))
  } catch (error) {
    if (error instanceof CommandError) throw error
    // The engine's own message quotes the file, so only the line and column are taken from it.
    const where = /line \d+ column \d+/.exec(error instanceof Error ? error.message : '')?.[0]
    throw new CommandError(`The file is not valid JSON${where ? ` (${where})` : ''}. Nothing was changed.`)
  }
  const file = SeedFile.safeParse(json)
  if (file.success) return file.data.records
  const version = (json as { version?: unknown } | null)?.version
  if ((json as { format?: unknown } | null)?.format === SEED_FORMAT && version !== SEED_VERSION && typeof version === 'number') {
    throw new CommandError(`The file is version ${version} of the seed format, and this app reads version ${SEED_VERSION}.`)
  }
  throw new CommandError(`The file is not a seed: it needs "format": "${SEED_FORMAT}", "version": ${SEED_VERSION} and a list of "records". See docs/seed-format.md.`)
}

export const readSeedFile = (path: string): unknown[] => openSeed(readFileSync(path))

export interface CheckedSeed {
  /** How many records the file holds. */
  total: number
  records: SeedRecord[]
  /** What was refused: the record's place in the file, counted from 1, and why. */
  refused: { position: number; why: string }[]
  /** Fields that say something and have nowhere to go. */
  left_out: number
}

/** Checks every record before anything is written. A record that is refused holds up no other. */
export function checkRecords(raw: readonly unknown[]): CheckedSeed {
  const checked: CheckedSeed = { total: raw.length, records: [], refused: [], left_out: 0 }
  const refs = new Set<string>()
  raw.forEach((value, i) => {
    const refuse = (why: string) => checked.refused.push({ position: i + 1, why })
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return refuse('is not a record')
    const parsed = SeedRecord.safeParse(value)
    if (!parsed.success) {
      const issue = parsed.error.issues[0]!
      const field = typeof issue.path[0] === 'string' ? issue.path[0] : undefined
      return refuse(field === undefined ? issue.message : field in value ? `${field} ${issue.message}` : `has no ${field}`)
    }
    const record = parsed.data
    if (refs.has(record.ref)) return refuse('has the same ref as a record before it')
    refs.add(record.ref)
    checked.left_out += Object.keys(value).filter((key) => !(SEED_FIELDS as string[]).includes(key)).length
    if (record.name === undefined) {
      // With no name there is no place to hang these on, and no name is ever made up.
      checked.left_out += [record.summary, record.lat, record.tags.length > 0 || undefined].filter((field) => field !== undefined).length
    } else if (record.memo !== undefined && record.walked !== 'yes') checked.left_out++
    checked.records.push(record)
  })
  return checked
}

/**
 * Every name in the file, for the list the hooks read. A record that would be refused still has its
 * name taken: a real name is guarded whatever else is wrong with its record.
 */
export function namesIn(raw: readonly unknown[]): string[] {
  return raw.flatMap((value) => {
    const name = (value as { name?: unknown } | null)?.name
    return typeof name === 'string' && name.trim() !== '' ? [name.replace(/\s+/g, ' ').trim()] : []
  })
}
