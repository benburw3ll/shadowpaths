// `pnpm sp sources-pull <source> <state>`: loads one state's places from one source into the local
// database, or into the hosted one with --remote (docs/adr/0004, decision 7). Nothing runs it but the
// owner. It stops for the day at `sources.rows_per_day`, and the same command carries on.
import { StateKey } from '../../src/shared/contracts/core.ts'
import { CommandError, defineCommand } from '../lib/command.ts'
import { openDatabase } from '../lib/d1.ts'

const SOURCES = ['osm', 'padus', 'wikidata', 'nrhp'] as const
const OPTIONS = ['--remote', '--fresh']

export const command = defineCommand({
  about: 'Load one state from one source: osm, wikidata or nrhp (odd places), or padus (public land). It carries on where it stopped. --fresh fetches the files again.',
  usage: '<osm|padus|wikidata|nrhp> <state> [--remote] [--fresh]',
  async run(args, io) {
    const [name, key, ...more] = args.filter((arg) => !arg.startsWith('--'))
    const source = SOURCES.find((known) => known === name)
    const state = StateKey.safeParse(key?.toLowerCase())
    if (source === undefined || !state.success || more.length > 0 || args.some((arg) => arg.startsWith('--') && !OPTIONS.includes(arg))) throw new CommandError(`sources-pull takes a source (${SOURCES.join(', ')}) and a state's two letters.`)

    const { loadSettings } = await import('../../src/worker/lib/settings.ts')
    const { privateDir } = await import('../lib/private-dir.ts')
    // Refused before the database is opened or anything is fetched: nothing goes into a checkout.
    await privateDir(io)
    const db = await openDatabase(io, { remote: args.includes('--remote') })
    try {
      const settings = await loadSettings(db)
      if (!settings['sources.states'].includes(state.data)) throw new CommandError(`That state is not on. Turn it on in Settings first, under the states the app looks in.`)

      const { DOG_RULES } = await import('../../src/worker/features/check/dogs.ts')
      const { kindsOf } = await import('../../src/worker/features/check/kinds.ts')
      const { download } = await import('../sources/files.ts')
      const { readExtract } = await import('../sources/extract.ts')
      const { DEFAULT_KINDS, LISTING, missingKinds } = await import('../sources/kinds.ts')
      const { KnownPlaces } = await import('../sources/known.ts')
      const { fetchLand, readLand } = await import('../sources/land.ts')
      const { fetchRegister, registerRecords } = await import('../sources/nrhp/index.ts')
      const { osmRecords } = await import('../sources/osm.ts')
      const { padusRecords } = await import('../sources/padus.ts')
      const { LEAST_ROWS, pointsOf, remaining, runPull, tally, unfinished, writtenOn } = await import('../sources/pull.ts')
      const { stateName } = await import('../sources/states.ts')
      const { fetchItems, itemRecords } = await import('../sources/wikidata/index.ts')

      const at = new Date().toISOString()
      const spent_today = await writtenOn(db, at.slice(0, 10))
      if (spent_today > 0 && settings['sources.rows_per_day'] - spent_today < LEAST_ROWS) {
        io.out("Today's rows are used up. The same command carries on after midnight UTC.")
        return
      }

      const rows = (await db.prepare('SELECT source, kind, tag_slug FROM source_kinds').bind().all<{ source: string; kind: string; tag_slug: string }>()).results
      const tags = new Set((await db.prepare('SELECT slug FROM tags').bind().all<{ slug: string }>()).results.map(({ slug }) => slug))
      const first = missingKinds(rows, tags)
      const mapped = new Set(rows.map((row) => `${row.source} ${row.kind}`))
      const kinds = [...rows, ...DEFAULT_KINDS.filter((row) => !mapped.has(`${row.source} ${row.kind}`) && tags.has(row.tag_slug))]
      const kindsFrom = (from: string) => kinds.filter((row) => row.source === from)
      const osmKinds = kindsFrom('osm')
      const tagOf = (kind: string) => kindsFrom(source).find((row) => row.kind === kind)?.tag_slug

      const row = await unfinished(db, source, state.data)
      // A pull that carries on reads the same files, or its place in them would be lost.
      const fetching = { io, contact: settings['sources.contact'], fresh: args.includes('--fresh') && row === null }
      if (row !== null) io.out(`Carrying on with the pull that stopped${args.includes('--fresh') ? '. Its files are kept until it is done' : ''}.`)
      // The source's own file first: it is the small one, and it says at once when a service is down.
      const own = source === 'wikidata' ? await fetchItems(fetching, state.data, kindsFrom(source).map(({ kind }) => kind)) : source === 'nrhp' ? await fetchRegister(fetching, state.data) : ''
      const land = await readLand(await fetchLand(fetching, settings['sources.land_url'], state.data))
      const slug = () => stateName(state.data).toLowerCase().replaceAll(' ', '-')
      const file = await download(fetching, () => `https://download.geofabrik.de/north-america/us/${slug()}-latest.osm.pbf`, `${state.data}-latest.osm.pbf`)
      io.out('Reading the map. It is read a few times, a minute or two each.')
      const extract = await readExtract(file, (tags) => source === 'osm' && kindsOf(tags, osmKinds).length > 0)

      const parking_search_m = settings['sources.parking_search_m']
      const found =
        source === 'osm'
          ? osmRecords({ odd: extract.odd, parking: extract.parking, kinds: osmKinds, land, parking_search_m })
          : source === 'padus'
            ? padusRecords({ land, parking: extract.parking, tagOf })
            : source === 'wikidata'
              ? await itemRecords(own, tagOf)
              : await registerRecords(own, [tagOf(LISTING) ?? []].flat())
      // First the ones on or beside open public land: those can pass the check.
      const ranked = found.records.map((record) => ({ record, rank: land.isByOpenLand(record.at) ? 0 : 1 }))
      const records = ranked.sort((a, b) => a.rank - b.rank || a.record.source_ref.localeCompare(b.record.source_ref)).map(({ record }) => record)
      const left = remaining(records, row)
      io.out(`${records.length} places found${left.length < records.length ? `, ${left.length} still to do` : ''}. Skipped: ${found.skipped.nameless} with no name${source === 'osm' ? `, ${found.skipped.private} marked private` : source === 'padus' ? `, ${found.skipped.private} not open to the public` : ''}.`)

      const known = await KnownPlaces.read(db)
      const map = await extract.around(
        left.flatMap((record) => pointsOf(record, known)),
        Math.max(parking_search_m, settings['sources.parking_walk_max_m']) + 300,
      )
      const result = await runPull(
        db,
        records,
        {
          known,
          land,
          map,
          state: state.data,
          settings: { parking_search_m, parking_walk_max_m: settings['sources.parking_walk_max_m'], view_only_max_m: settings['sources.view_only_max_m'] },
          kinds: osmKinds,
          dogs: DOG_RULES,
          tags,
          at,
        },
        { source, row, rows_per_day: settings['sources.rows_per_day'], spent_today, first },
      )

      const { counts } = result
      io.out(`${counts.new} new, ${counts.joined} already in the list, ${counts.retired} retired before and left so, ${counts.private} on private ground and left out.`)
      if (counts.plain > 0) io.out(`${counts.plain} listed places that are no old works were left out.`)
      if (result.close > 0) io.out(`${result.close} new places are within 150 m of another with a different name. The app can merge two that are one.`)
      if (result.status === 'done' && records.length > 0) {
        const [lats, lons] = [records.map((record) => record.at.lat), records.map((record) => record.at.lon)]
        const least = (values: number[]) => values.reduce((a, b) => Math.min(a, b))
        const most = (values: number[]) => values.reduce((a, b) => Math.max(a, b))
        const unseen = known.unseen(source, result.started_at, { south: least(lats), north: most(lats), west: least(lons), east: most(lons) })
        if (unseen > 0) io.out(`${unseen} places this source had before were not in it this time. They are kept, and worth checking again.`)
      }
      for (const line of await tally(db)) io.out(line)
      io.out(result.status === 'done' ? `Done. ${result.rows_written} rows written.` : `Stopped for the day after ${result.rows_written} rows. Run the same command again after midnight UTC.`)
    } finally {
      await db.close()
    }
  },
})
