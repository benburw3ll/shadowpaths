// Taste: every word its screens show. There is one language, and the words more than one
// feature shows (badges, states) are in src/app/ui/copy.ts.
import type { TasteReason } from '../../../shared/contracts/core.ts'
import type { NamedTasteReason } from '../../../shared/contracts/taste.ts'

export const copy = {
  /** Each signal that is not a tag, as it reads within a sentence. A tag has its own label. */
  signals: {
    'walk:short': 'short walks',
    'walk:medium': 'medium walks',
    'walk:long': 'long walks',
    'isolated:yes': 'nobody around',
    'isolated:no': 'people around',
    'parking:lot': 'parking in a lot',
    'parking:street': 'parking on the street',
    'parking:pull-off': 'parking at a pull-off',
    'land:state-park': 'state park land',
    'land:state-forest': 'state forest land',
    'land:state-wildlife-area': 'state wildlife land',
    'land:state-natural-area': 'state natural areas',
    'land:state-trail': 'state trails',
    'land:national-forest': 'national forest land',
    'land:army-corps': 'Army Corps land',
    'land:national-park': 'national park land',
    'land:national-wildlife-refuge': 'national wildlife refuges',
    'land:county-park': 'county park land',
    'land:city-park': 'city park land',
    'land:regional-park': 'regional park land',
    'land:public-way': 'public rights of way',
    'land:other': 'other land',
  } as Readonly<Record<string, string>>,
} as const

/** A signal within a sentence: "ruins", "long walks", "nobody around". */
export function signalName(key: string, label?: string | null): string {
  return copy.signals[key] ?? label?.toLowerCase() ?? key.slice(key.indexOf(':') + 1).replaceAll('-', ' ')
}

/** How a walk is said to have a signal: "tagged ruins", "with nobody around", "on state forest land". */
const JOINS: Readonly<Record<string, string>> = { tag: 'tagged', isolated: 'with', parking: 'with', land: 'on' }

/**
 * A reason as one line, for a pick's card. It names a real walk when the reason brings one, and
 * counts walks: never a score, and never a share of anything.
 */
export function reasonLine(reason: TasteReason | NamedTasteReason): string {
  const { key, from, loved } = reason
  const example = 'example' in reason ? reason.example : undefined
  const name = signalName(key)
  if (from === 'correction') return `You asked for more: ${name}`

  const [group = ''] = key.split(':')
  const join = JOINS[group]
  // A walk's length says what kind of walk it was. Everything else is said after it.
  const [before, after] = join === undefined ? [`${name.replace(/ walks$/, '')} `, ''] : ['', ` ${join} ${name}`]
  if (loved === 1) return example ? `Because you loved ${example}, also${after || ` a ${before}walk`}` : `Because you loved a ${before}walk${after}`
  return `Because you loved ${loved} ${before}walks${after}${example ? `, like ${example}` : ''}`
}
