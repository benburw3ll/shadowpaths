// What other features ask of the check (docs/adr/0004, decision 6). The work is in ./run.ts and the
// recipe in ./recipe.ts; here the outside services and the settings are put behind it.
import type { AssessPoint, Assessment, CheckResult } from '../../../shared/contracts/core.ts'
import { DOG_RULES_ZZ } from '../../../../fixtures/check/index.ts'
import type { Env } from '../../env.ts'
import { loadSettings } from '../../lib/settings.ts'
import { driveTimeSeam } from '../../seams/drive-time/index.ts'
import { landDataSeam } from '../../seams/land-data/index.ts'
import { mapDataSeam } from '../../seams/map-data/index.ts'
import { callsForReal } from '../../seams/real.ts'
import { DOG_RULES } from './dogs.ts'
import { type KindRow, OSM_KINDS } from './kinds.ts'
import { type CheckParts, assessWith, checkWith } from './run.ts'

/**
 * What the check would find for points that need not be places yet, in the same order, and what
 * each lacks. It writes nothing. For all the points together it makes at most two map queries, and
 * for each one land query and two walking checks (docs/adr/0006, decision 9).
 *
 * `checked` is false for a point whose map or land could not be read: it is "not checked", never
 * "fine".
 */
export async function assessPlaces(env: Env, points: readonly AssessPoint[]): Promise<Assessment[]> {
  return points.length === 0 ? [] : assessWith(await partsOf(env), points)
}

/**
 * Checks one place, writes each fact with its evidence, and answers its state and what it still
 * lacks. Null when there is no such place. The owner's word and a card's are never written over.
 */
export async function checkOnePlace(env: Env, placeId: string): Promise<CheckResult | null> {
  return checkWith(await partsOf(env), env.DB, placeId, new Date().toISOString())
}

async function partsOf(env: Env): Promise<CheckParts> {
  const [settings, kinds] = await Promise.all([loadSettings(env.DB), env.DB.prepare("SELECT kind, tag_slug FROM source_kinds WHERE source = 'osm'").bind().all<KindRow>()])
  return {
    map: mapDataSeam(env),
    land: landDataSeam(env),
    foot: driveTimeSeam(env),
    pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    settings: {
      states: settings['sources.states'],
      parking_search_m: settings['sources.parking_search_m'],
      parking_walk_max_m: settings['sources.parking_walk_max_m'],
      view_only_max_m: settings['sources.view_only_max_m'],
    },
    // Before the first pull the table is empty, and the defaults are what a pull would put there.
    kinds: kinds.results.length > 0 ? kinds.results : OSM_KINDS,
    // The invented state has rules of its own, which only the fakes' map can lead to.
    dogs: import.meta.env.DEV && !callsForReal(env, 'map') ? [...DOG_RULES, ...DOG_RULES_ZZ] : DOG_RULES,
  }
}
