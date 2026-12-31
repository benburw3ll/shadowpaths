// The one way the Worker writes a log line. FROZEN after wave 1.
//
// Log lines hold ids, counts and times only (docs/adr/0001, decision 14). Nothing the owner typed,
// no place name, no address, no start point, no coordinates, no key and no outside service's raw
// answer is ever logged. `logLine` enforces it: a value that is not a number, a yes or no, an id or
// a short code is written as "[withheld]", and so is anything under a key that names such a thing.

/** A value that may be logged. A string must be an id or a short code such as `not_found`. */
export type LogValue = number | boolean | null | undefined | string

export type LogFacts = Record<string, LogValue>

const WITHHELD = '[withheld]'

/** An id (UUID) or a short code: lower-case letters, digits, and `_ . : -`, 64 characters at most. */
const SAFE_TEXT = /^[A-Za-z0-9_.:-]{1,64}$/

/** Keys whose values are the owner's, whatever they hold. */
const PRIVATE_KEY = /(^|_)(lat|lon|lng|latitude|longitude|address|email|name|label|note|memo|text|query|token|key|secret|url|body|message)(_|$)/i

/** What `logLine` would write for one value. Exported for the test. */
export function safeLogValue(key: string, value: LogValue): number | boolean | null | string {
  if (value === undefined || value === null) return null
  if (PRIVATE_KEY.test(key)) return WITHHELD
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  return SAFE_TEXT.test(value) ? value : WITHHELD
}

/** Writes one line of JSON: the event's name, the time, and the facts that are safe to keep. */
export function logLine(event: string, facts: LogFacts = {}): void {
  const line: Record<string, number | boolean | null | string> = {
    event: SAFE_TEXT.test(event) ? event : 'event',
    at: new Date().toISOString(),
  }
  for (const [key, value] of Object.entries(facts)) {
    if (key === 'event' || key === 'at') continue
    line[key] = safeLogValue(key, value)
  }
  // The one console call in the Worker (the lint rule allows it here only).
  console.log(JSON.stringify(line))
}
