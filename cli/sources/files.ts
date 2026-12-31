// The files a pull reads. They are big and they are kept, in the private folder and never in a
// checkout (docs/adr/0004, decision 7). A file that is there is used; one that is not is fetched,
// into a `.part` file that takes its real name only when it is whole.
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { dirname } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream } from 'node:stream/web'
import { userAgent } from '../../src/worker/seams/map-data/user-agent.ts'
import { CommandError, type CommandIo } from '../lib/command.ts'
import { pathInside, privateDir } from '../lib/private-dir.ts'

export interface Fetching {
  io: CommandIo
  contact: string
  /** Fetches again even when the file is there. */
  fresh: boolean
}

/** Where a file is kept. A private folder inside a checkout is refused before anything is fetched. */
export async function keptAt(io: CommandIo, name: string): Promise<string> {
  const path = pathInside(await privateDir(io), `sources/${name}`)
  mkdirSync(dirname(path), { recursive: true })
  return path
}

/** Makes a file when it is not there: `fill` writes it, and a failure leaves nothing behind. */
export async function kept({ io, fresh }: Fetching, name: string, fill: (part: string) => Promise<void>): Promise<string> {
  const path = await keptAt(io, name)
  if (existsSync(path) && !fresh) {
    io.out(`Using ${name}, fetched ${statSync(path).mtime.toISOString().slice(0, 10)}.`)
    return path
  }
  const part = `${path}.part`
  try {
    await fill(part)
    renameSync(part, path)
  } finally {
    rmSync(part, { force: true, maxRetries: 10, retryDelay: 100 })
  }
  io.out(`Fetched ${name}, ${(statSync(path).size / 1e6).toFixed(1)} MB.`)
  return path
}

/** One request that names the app. Anything but a good answer stops the pull with one line. */
export async function ask({ io, contact }: Pick<Fetching, 'io' | 'contact'>, url: string, init: RequestInit = {}): Promise<Response> {
  const host = new URL(url).hostname
  let response: Response
  try {
    response = await io.fetch(url, { ...init, headers: { 'user-agent': userAgent(contact), ...init.headers } })
  } catch {
    throw new CommandError(`${host} did not answer. Nothing was changed. Try again later.`)
  }
  if (!response.ok) throw new CommandError(`${host} answered with an error (${response.status}). Nothing was changed. Try again later.`)
  return response
}

/** Fetches one file as it is, straight to disk. The address is worked out only when it is needed. */
export async function download(fetching: Fetching, address: () => string, name: string): Promise<string> {
  return kept(fetching, name, async (part) => {
    const url = address()
    fetching.io.out(`Fetching ${name}. A state's map is a few hundred megabytes.`)
    const { body } = await ask(fetching, url)
    if (!body) throw new CommandError(`${new URL(url).hostname} sent an empty file.`)
    await pipeline(Readable.fromWeb(body as ReadableStream), createWriteStream(part))
  })
}
