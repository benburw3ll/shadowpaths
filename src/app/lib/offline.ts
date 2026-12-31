// What is kept on this device, so the last picks read with no signal. FROZEN after wave 1.
//
// Two keys and no others (docs/adr/0002, decision 3). A new ask replaces `last-picks`; the
// `chosen-pick` stays until another pick is chosen. It is a copy and never the record: the browser
// may clear it, so anything read here can be missing.
import type { z } from 'zod'

export const DEVICE_KEYS = ['last-picks', 'chosen-pick'] as const
export type DeviceKey = (typeof DEVICE_KEYS)[number]

/** What was kept, and when. */
export interface Kept<T> {
  value: T
  /** ISO 8601 in UTC, for "Saved 2 hours ago". */
  savedAt: string
}

const DB_NAME = 'shadowpaths'
const STORE = 'kept'

function checkKey(key: string): asserts key is DeviceKey {
  if (!(DEVICE_KEYS as readonly string[]).includes(key)) throw new Error('Only the last picks and the chosen pick are kept on the device.')
}

function openStore(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('The device store did not open.'))
  })
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openStore()
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode)
      const request = work(transaction.objectStore(STORE))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onerror = () => reject(transaction.error ?? new Error('The device store refused.'))
      transaction.onabort = () => reject(transaction.error ?? new Error('The device store is full.'))
    })
  } finally {
    db.close()
  }
}

/**
 * Keeps a value under one of the two keys, in place of what was there. The value must pass
 * `schema`; what `schema` strips is not kept. A copy that is only put right names when it was first
 * kept, as `savedAt`.
 */
export async function keepOnDevice<T>(key: DeviceKey, schema: z.ZodType<T>, value: T, savedAt = new Date().toISOString()): Promise<void> {
  checkKey(key)
  const kept: Kept<T> = { value: schema.parse(value), savedAt }
  await run('readwrite', (store) => store.put(kept, key))
  // Asks the browser not to clear it when space runs short. A "no" changes nothing here.
  await navigator.storage?.persist?.().catch(() => false)
}

/** What was kept under a key, or null when there is nothing, or nothing that still has the shape. */
export async function readFromDevice<T>(key: DeviceKey, schema: z.ZodType<T>): Promise<Kept<T> | null> {
  checkKey(key)
  const kept = (await run('readonly', (store) => store.get(key))) as Partial<Kept<unknown>> | undefined
  if (!kept || typeof kept.savedAt !== 'string') return null
  const read = schema.safeParse(kept.value)
  return read.success ? { value: read.data, savedAt: kept.savedAt } : null
}

export async function clearFromDevice(key: DeviceKey): Promise<void> {
  checkKey(key)
  await run('readwrite', (store) => store.delete(key))
}
