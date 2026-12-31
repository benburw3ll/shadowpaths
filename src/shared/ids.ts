// Ids: UUID version 7 in lower case, made by whoever creates the row: the phone for a walk and its
// card, the Worker or a command for the rest (docs/adr/0003, decision 1). They sort by the time
// they were made. FROZEN after wave 1.

let lastMs = 0
let sequence = 0

const hex = (n: number, width: number) => n.toString(16).padStart(width, '0')

/** A new id. Two made in the same millisecond still sort in the order they were made. */
export function newId(now: number = Date.now()): string {
  const random = new Uint8Array(10)
  crypto.getRandomValues(random)
  if (now > lastMs) {
    lastMs = now
    // Start low in the 12 bits, so there is room to count up within one millisecond.
    sequence = ((random[0]! << 8) | random[1]!) & 0x3ff
  } else if (++sequence > 0xfff) {
    lastMs++
    sequence = 0
  }
  const time = hex(lastMs, 12)
  const variant = hex(0x80 | (random[2]! & 0x3f), 2)
  const rest = Array.from(random.subarray(3), (byte) => hex(byte, 2)).join('')
  return `${time.slice(0, 8)}-${time.slice(8)}-7${hex(sequence, 3)}-${variant}${rest.slice(0, 2)}-${rest.slice(2)}`
}
