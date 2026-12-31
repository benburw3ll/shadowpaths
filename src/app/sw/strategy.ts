// What the service worker does with a request. Kept apart from `sw.ts` so a test can run it.
//
// Three rules (docs/adr/0001, decision 13):
//   - an answer from the API is never kept, and never even looked at;
//   - a page load goes to the network first, so an ended sign-in reaches the sign-in page, and
//     opens from the kept copy only when the network does not answer;
//   - the app's own files, whose names change when their content does, come from the kept copy.

export type Plan = 'leave' | 'page' | 'file'

export interface SeenRequest {
  method: string
  url: string
  mode: string
}

/** What to do with a request. `leave` is the browser's own way, as if there were no worker. */
export function planFor(request: SeenRequest, origin: string, files: ReadonlySet<string>): Plan {
  if (request.method !== 'GET') return 'leave'
  const url = new URL(request.url)
  if (url.origin !== origin) return 'leave'
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return 'leave'
  if (request.mode === 'navigate') return 'page'
  return files.has(url.pathname) ? 'file' : 'leave'
}

/** How long a page load waits on a weak signal before the kept copy opens. */
export const PATIENCE_MS = 6000

/**
 * The network's answer, whatever it is: a page, a redirect to the sign-in page, a refusal. The
 * kept page opens only when no answer came, or none came in time.
 */
export async function networkFirst(load: () => Promise<Response>, kept: () => Promise<Response | undefined>, patienceMs: number = PATIENCE_MS): Promise<Response> {
  const network = load()
  let timer: ReturnType<typeof setTimeout> | undefined
  const waited = new Promise<'waited'>((resolve) => {
    timer = setTimeout(() => resolve('waited'), patienceMs)
  })
  try {
    const first = await Promise.race([network, waited])
    if (first !== 'waited') return first
    return (await kept()) ?? (await network)
  } catch (error) {
    const page = await kept()
    if (page) return page
    throw error
  } finally {
    clearTimeout(timer)
  }
}

/** The page of the app, as the list of files names it. */
export const PAGE = '/'

/**
 * Why an answer may not be kept as the file at `path`, or nothing when it may.
 *
 * The app answers any path it has no file for with its page, and a 200. So while a new version goes
 * up, a script of the old one can come back as the page: kept, it would leave the app blank, with a
 * signal too. And the page of the new one would ask for scripts this version does not hold.
 */
export async function whyNotKept(path: string, response: Response, files: ReadonlySet<string>): Promise<string | undefined> {
  if (!mayKeep(response)) return 'A file of the app did not load.'
  const isPage = (response.headers.get('content-type') ?? '').toLowerCase().startsWith('text/html')
  if (isPage !== (path === PAGE)) return isPage ? 'A file of the app is not there.' : 'The page is not a page.'
  if (!isPage) return undefined
  const built = (await response.clone().text()).match(/\/assets\/[^"'\s?#<>]+/g) ?? []
  return built.length > 0 && built.every((file) => files.has(file)) ? undefined : 'The page is from another build.'
}

/**
 * Whether an answer may be kept as one of the app's files. A redirect or a refusal means the
 * sign-in has ended, and keeping it would put the wrong page in the app's place for good.
 */
export function mayKeep(response: Pick<Response, 'ok' | 'redirected' | 'type'>): boolean {
  return response.ok && !response.redirected && (response.type === 'basic' || response.type === 'default')
}
