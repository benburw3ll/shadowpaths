// The two government sources, the public land and the historic register, answer from the same kind of
// service. A state is paged into a file in the private folder, one page of the answer to a line.
import { createReadStream } from 'node:fs'
import { appendFile } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { z } from 'zod'
import { CommandError } from '../lib/command.ts'
import { type Fetching, ask, kept } from './files.ts'

const PAGE = 2000

const Page = z.object({
  features: z.array(z.unknown()),
  /** Set when there is more: a page of big outlines can end before it has all its rows. */
  exceededTransferLimit: z.boolean().optional(),
  properties: z.object({ exceededTransferLimit: z.boolean().optional() }).nullish(),
})

function pageOf<F>(text: string, feature: z.ZodType<F>): z.infer<typeof Page> & { features: F[] } {
  try {
    const page = Page.parse(JSON.parse(text))
    return { ...page, features: page.features.map((row) => feature.parse(row)) }
  } catch {
    // A fault comes back as 200 with an `error` in place of `features`.
    throw new CommandError('The service sent something other than what was asked for. Nothing was changed. Try again later.')
  }
}

export interface Layer<F> {
  /** The layer's own address. */
  url: string
  /** Which rows. Worked out only when the file is not there. */
  where: () => string
  fields: readonly string[]
  feature: z.ZodType<F>
}

export async function fetchPages<F>(fetching: Fetching, name: string, { url, where, fields, feature }: Layer<F>): Promise<string> {
  return kept(fetching, name, async (part) => {
    const asked = { where: where(), outFields: fields.join(','), outSR: '4326', geometryPrecision: '6', resultRecordCount: String(PAGE), f: 'geojson' }
    for (let offset = 0; ; ) {
      const query = new URLSearchParams({ ...asked, resultOffset: String(offset) })
      const text = await (await ask(fetching, `${url}/query`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: query.toString() })).text()
      const page = pageOf(text, feature)
      const count = page.features.length
      if (count > 0) await appendFile(part, `${text.replaceAll('\n', ' ')}\n`)
      if (offset === 0 && count === 0) throw new CommandError('The service has nothing for that state. Nothing was changed.')
      offset += count
      if (count === 0 || (count < PAGE && !page.exceededTransferLimit && !page.properties?.exceededTransferLimit)) return
      fetching.io.out(`${offset} rows so far.`)
    }
  })
}

/** Line by line, so a big state never has to fit in one string. */
export async function* linesOf(path: string): AsyncGenerator<string> {
  for await (const line of createInterface({ input: createReadStream(path), crlfDelay: Infinity })) if (line.trim() !== '') yield line
}

export async function* readPages<F>(path: string, feature: z.ZodType<F>): AsyncGenerator<F> {
  for await (const line of linesOf(path)) yield* pageOf(line, feature).features
}
