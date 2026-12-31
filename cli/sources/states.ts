// The states by postal code: the services name them by their full names. Which of them are on is the
// owner's, and is never written here (docs/adr/0004, decision 8).
import { CommandError } from '../lib/command.ts'

const NAMES: Readonly<Record<string, string>> = Object.fromEntries(
  `al Alabama;ak Alaska;az Arizona;ar Arkansas;ca California;co Colorado;ct Connecticut;de Delaware;dc District of Columbia;fl Florida;ga Georgia;hi Hawaii;id Idaho;il Illinois;in Indiana;ia Iowa;ks Kansas;ky Kentucky;la Louisiana;me Maine;md Maryland;ma Massachusetts;mi Michigan;mn Minnesota;ms Mississippi;mo Missouri;mt Montana;ne Nebraska;nv Nevada;nh New Hampshire;nj New Jersey;nm New Mexico;ny New York;nc North Carolina;nd North Dakota;oh Ohio;ok Oklahoma;or Oregon;pa Pennsylvania;ri Rhode Island;sc South Carolina;sd South Dakota;tn Tennessee;tx Texas;ut Utah;vt Vermont;va Virginia;wa Washington;wv West Virginia;wi Wisconsin;wy Wyoming`
    .split(';')
    .map((entry) => [entry.slice(0, 2), entry.slice(3)]),
)

/** A state's full name. The invented state has none, so nothing can be asked about it. */
export function stateName(key: string): string {
  const name = NAMES[key]
  if (name === undefined) throw new CommandError(`No service knows a state called "${key}".`)
  return name
}
