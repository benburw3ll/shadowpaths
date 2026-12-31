// `pnpm sp seed-load <path>`: loads the places the owner already knew, once, from a private file
// (docs/seed-format.md). It checks the whole file first and prints counts, never a record. Running it
// again adds nothing that is there already.
import { CommandError, defineCommand } from '../lib/command.ts'

const FLAGS = ['--remote', '--dry-run']

/** The most refused records that are listed one by one. */
const LISTED = 40

export const command = defineCommand({
  about: 'Load places already known from a seed file. --dry-run only counts; --remote is the hosted database.',
  usage: '<path> [--dry-run] [--remote]',
  async run(args, io) {
    const flags = args.filter((arg) => arg.startsWith('--'))
    const [path, ...rest] = args.filter((arg) => !arg.startsWith('--'))
    if (flags.some((flag) => !FLAGS.includes(flag)) || rest.length > 0) throw new CommandError('seed-load takes one path, --dry-run and --remote. Put quotes round a path with a space in it.')
    const { checkRecords, readSeedFile, seedPath } = await import('../seed/read.ts')
    const seed = checkRecords(readSeedFile(await seedPath(io, path)))

    const line = (n: number, what: string) => io.out(`  ${String(n).padStart(6)}  ${what}`)
    const also = (n: number, what: string) => {
      if (n > 0) line(n, what)
    }

    const remote = flags.includes('--remote')
    const dryRun = flags.includes('--dry-run')
    const { openDatabase } = await import('../lib/d1.ts')
    const { loadSeed } = await import('../seed/load.ts')
    const db = await openDatabase(io, { remote })
    try {
      const counts = await loadSeed(db, seed.records, { at: new Date().toISOString(), dry_run: dryRun })
      io.out(`${dryRun ? 'A dry run: nothing is written. It would load' : 'Loaded'} into the ${db.where} database:`)
      line(counts.places, 'places added')
      also(counts.unlocated, 'of them with no location yet')
      also(counts.retired, 'rated never again, so retired')
      also(counts.joined, 'places already in the list from another source, joined')
      line(counts.already, 'records already there')
      line(counts.walks, 'walks of a place')
      line(counts.walks_without_place, 'walks with no place')
      also(counts.ratings, 'ratings')
      also(counts.tags_dropped, 'tags dropped, because there is no such tag')
      also(counts.same_name, 'records share a name with another. Each is its own place, and the app can merge two')
      also(seed.left_out, 'fields left out, because the format has no place for them')
      line(seed.refused.length, `of ${seed.total} records refused`)
    } finally {
      await db.close()
    }

    for (const { position, why } of seed.refused.slice(0, LISTED)) io.out(`Record ${position} ${why}.`)
    if (seed.refused.length > LISTED) io.out(`And ${seed.refused.length - LISTED} more.`)
    if (seed.refused.length > 0) io.out('Put those right in the file and run it again: what is loaded stays as it is.')
    if (!remote) io.out('The local database is for invented places. A list of real ones goes to the hosted one, with --remote.')
  },
})
