// How numbers, days and points read on a screen, said the same way everywhere. FROZEN after wave 1.
//
// Metres and `YYYY-MM-DD` are what is stored. The words come from the device's own language and
// clock: no time zone is named or assumed.

const FEET_PER_METRE = 3.28084
const METRES_PER_MILE = 1609.344

/** A distance on foot or by road: "690 ft", "0.4 mi", "12 mi". */
export function distance(metres: number): string {
  const miles = metres / METRES_PER_MILE
  if (miles < 0.2) return `${Math.max(10, Math.round((metres * FEET_PER_METRE) / 10) * 10)} ft`
  return miles < 10 ? `${miles.toFixed(1)} mi` : `${Math.round(miles)} mi`
}

/** Minutes as they are said: "40 min", "1 h 10 min". */
export function minutes(total: number): string {
  const whole = Math.round(total)
  if (whole < 90) return `${whole} min`
  const rest = whole % 60
  return rest === 0 ? `${whole / 60} h` : `${Math.floor(whole / 60)} h ${rest} min`
}

/** A point as text, with the five decimal places a maps app needs. */
export function pointText(lat: number, lon: number): string {
  return `${lat.toFixed(5)}, ${lon.toFixed(5)}`
}

const twoDigits = (n: number) => String(n).padStart(2, '0')
const dayText = (date: Date) => `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`

/** A day read at noon, so no clock change can move it to the day beside it. */
function noon(day: string): Date {
  const [year = 1970, month = 1, date = 1] = day.split('-').map(Number)
  return new Date(year, month - 1, date, 12)
}

/** Today on this device, as `YYYY-MM-DD`. */
export function todayHere(now: Date = new Date()): string {
  return dayText(now)
}

export function addDays(day: string, days: number): string {
  const date = noon(day)
  date.setDate(date.getDate() + days)
  return dayText(date)
}

/** A day with its weekday: "Thu, Dec 31". The year shows when it is not this one. */
export function dayName(day: string, now: Date = new Date()): string {
  const date = noon(day)
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) }).format(date)
}

/** The day of a stored moment, with no weekday, for a fact's "checked" date: "Dec 12". */
export function momentDay(moment: string, now: Date = new Date()): string {
  const date = new Date(moment)
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) }).format(date)
}

/** How long ago a moment was: "just now", "2 hours ago", "3 days ago". */
export function ago(moment: string, now: Date = new Date()): string {
  const seconds = Math.round((now.getTime() - new Date(moment).getTime()) / 1000)
  if (seconds < 60) return 'just now'
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ['minute', 60],
    ['hour', 3600],
    ['day', 86_400],
    ['month', 2_629_800],
    ['year', 31_557_600],
  ]
  let [unit, size] = steps[0]!
  for (const step of steps) if (seconds >= step[1]) [unit, size] = step
  return new Intl.RelativeTimeFormat(undefined, { numeric: 'always' }).format(-Math.floor(seconds / size), unit)
}

/** When the day's free limits start again (midnight UTC), on this device's clock: "6:00 PM". */
export function limitResetTime(now: Date = new Date()): string {
  const reset = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1))
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(reset)
}
