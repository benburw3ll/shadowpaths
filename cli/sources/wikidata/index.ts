// A finder: Wikidata's items of the odd kinds (docs/adr/0004, decision 1). It keeps an item's id, its
// name, its point and its one-line description, all of which are free to copy. Of its encyclopedia
// article it keeps the address and never a word.
import { appendFile } from 'node:fs/promises'
import { z } from 'zod'
import { CommandError } from '../../lib/command.ts'
import { linesOf } from '../arcgis.ts'
import { type Fetching, ask, kept } from '../files.ts'
import { listingRef } from '../nrhp/index.ts'
import type { Skipped, SourceRecord } from '../record.ts'

const SERVICE = 'https://query.wikidata.org/sparql'

const Text = z.object({ value: z.string() })
const Row = z.object({ item: Text, itemLabel: Text.optional(), itemDescription: Text.optional(), point: Text, article: Text.optional(), listing: Text.optional() })
const Answer = z.object({ results: z.object({ bindings: z.array(Row) }) })
const Line = z.object({ kind: z.string(), rows: z.array(Row) })

/** Every item of one kind, or of a kind of that kind, in one state. */
export const queryFor = (kind: string, state: string): string => `SELECT DISTINCT ?item ?itemLabel ?itemDescription ?point ?article ?listing WHERE {
  ?state wdt:P300 "US-${state.toUpperCase()}" .
  ?item wdt:P31/wdt:P279* wd:${kind} ; wdt:P131* ?state ; wdt:P625 ?point .
  OPTIONAL { ?item wdt:P649 ?listing }
  OPTIONAL { ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul" }
}`

/** One kind after another, never two at once: the service is shared by everyone. */
export async function fetchItems(fetching: Fetching, state: string, kinds: readonly string[]): Promise<string> {
  return kept(fetching, `wikidata-${state}.ndjson`, async (part) => {
    for (const kind of kinds) {
      const response = await ask(fetching, SERVICE, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/sparql-results+json' },
        body: new URLSearchParams({ query: queryFor(kind, state) }).toString(),
      })
      const answer = Answer.safeParse(await response.json().catch(() => null))
      // A query that ran out of its minute answers with half a page and no error.
      if (!answer.success) throw new CommandError('Wikidata sent a broken answer, which it does when a query takes too long. Nothing was changed. Try again later.')
      await appendFile(part, `${JSON.stringify({ kind, rows: answer.data.results.bindings })}\n`)
    }
  })
}

const idOf = (url: string) => /\/(Q\d+)$/.exec(url)?.[1] ?? null
function pointOf(text: string): SourceRecord['at'] | null {
  const [, lon, lat] = /^Point\((-?[\d.]+) (-?[\d.]+)\)$/i.exec(text) ?? []
  return lat === undefined ? null : { lat: Number(lat), lon: Number(lon) }
}

export async function itemRecords(path: string, tagOf: (kind: string) => string | undefined): Promise<{ records: SourceRecord[]; skipped: Skipped }> {
  const records = new Map<string, SourceRecord>()
  const nameless = new Set<string>()
  for await (const line of linesOf(path)) {
    const { kind, rows } = Line.parse(JSON.parse(line))
    const tag = tagOf(kind)
    if (tag === undefined) continue
    for (const row of rows) {
      const id = idOf(row.item.value)
      const at = pointOf(row.point.value)
      if (id === null || at === null) continue
      const name = row.itemLabel?.value.trim()
      // An item with no name in English answers with its own id.
      if (!name || name === id) {
        nameless.add(id)
        continue
      }
      const listing = row.listing ? listingRef(row.listing.value) : null
      const also = listing === null ? [] : [{ source: 'nrhp', source_ref: listing, url: null }]
      const known = records.get(id)
      // An item of two kinds, or with two numbers, comes back once for each.
      records.set(
        id,
        known
          ? { ...known, tags: [...new Set([...known.tags, tag])], also: [...known.also, ...also.filter((ref) => known.also.every((other) => other.source_ref !== ref.source_ref))] }
          : { source: 'wikidata', source_ref: id, name, url: row.article?.value ?? `https://www.wikidata.org/wiki/${id}`, at, summary: row.itemDescription?.value.trim() || null, tags: [tag], also, was: [], unit: null, or_at: [] },
      )
    }
  }
  return { records: [...records.values()], skipped: { nameless: nameless.size, private: 0 } }
}
