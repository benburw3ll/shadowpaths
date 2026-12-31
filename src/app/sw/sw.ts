// The service worker: it keeps the app's own files on the device, so the app opens with no signal.
// The build writes it to `/sw.js` and puts the list of files in place of `__SW_FILES__`
// (vite.config.ts). It is not used by `pnpm dev`.
import { networkFirst, PAGE, planFor, whyNotKept } from './strategy.ts'

declare const __SW_FILES__: string[]
declare const __SW_VERSION__: string

interface ExtendableEvent extends Event {
  waitUntil(work: Promise<unknown>): void
}
interface FetchEvent extends ExtendableEvent {
  readonly request: Request
  respondWith(answer: Promise<Response>): void
}
interface WorkerScope {
  readonly location: Location
  readonly caches: CacheStorage
  addEventListener(type: 'install' | 'activate', listener: (event: ExtendableEvent) => void): void
  addEventListener(type: 'fetch', listener: (event: FetchEvent) => void): void
}
const worker = self as unknown as WorkerScope

const PREFIX = 'shadowpaths-files-'
const NAME = PREFIX + __SW_VERSION__
const files = new Set(__SW_FILES__)

async function keepFiles(): Promise<void> {
  const cache = await worker.caches.open(NAME)
  await Promise.all(
    __SW_FILES__.map(async (path) => {
      const response = await fetch(new Request(path, { cache: 'reload' }))
      // One file missing means the set is not whole: this version is not used, and the last one stays.
      const why = await whyNotKept(path, response, files)
      if (why) throw new Error(why)
      await cache.put(path, response)
    }),
  )
}

async function dropOldFiles(): Promise<void> {
  const names = await worker.caches.keys()
  await Promise.all(names.filter((name) => name.startsWith(PREFIX) && name !== NAME).map((name) => worker.caches.delete(name)))
}

const kept = async (path: string) => (await worker.caches.open(NAME)).match(path)

worker.addEventListener('install', (event) => event.waitUntil(keepFiles()))
worker.addEventListener('activate', (event) => event.waitUntil(dropOldFiles()))
worker.addEventListener('fetch', (event) => {
  const { request } = event
  const plan = planFor(request, worker.location.origin, files)
  if (plan === 'page') event.respondWith(networkFirst(() => fetch(request), () => kept(PAGE)))
  if (plan === 'file') event.respondWith(kept(new URL(request.url).pathname).then((file) => file ?? fetch(request)))
})
