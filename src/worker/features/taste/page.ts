// The taste page: every signal there is, with what the cards say of it and what the owner said over
// that (docs/adr/0008, decision 9).
import { LAND_KINDS, PARKING_KINDS } from '../../../shared/contracts/core.ts'
import type { Lean, SignalView, TastePage } from '../../../shared/contracts/taste.ts'
import type { Env } from '../../env.ts'
import { type Taste, type TasteSignal, loadTaste } from './index.ts'

interface Tag {
  slug: string
  label: string
  active: 0 | 1
}

/** Every signal but the tags. A place can be nothing else. */
const FIXED = [
  ...['walk:short', 'walk:medium', 'walk:long'].map((key) => ({ key, group: 'walk' as const })),
  ...['isolated:yes', 'isolated:no'].map((key) => ({ key, group: 'isolated' as const })),
  ...LAND_KINDS.map((kind) => ({ key: `land:${kind}`, group: 'land' as const })),
  ...PARKING_KINDS.map((kind) => ({ key: `parking:${kind}`, group: 'parking' as const })),
]

const SILENT: TasteSignal = { value: 0, walks: 0, loved: 0, verdict: null }

/** Whether a key names something a place can be. */
export async function isSignal(env: Env, key: string): Promise<boolean> {
  if (FIXED.some((signal) => signal.key === key)) return true
  return key.startsWith('tag:') && (await env.DB.prepare('SELECT 1 AS yes FROM tags WHERE slug = ?').bind(key.slice('tag:'.length)).first()) !== null
}

export async function readTastePage(env: Env): Promise<TastePage> {
  const [taste, tags, cards] = await Promise.all([
    loadTaste(env),
    env.DB.prepare('SELECT slug, label, active FROM tags ORDER BY sort, slug').all<Tag>(),
    env.DB.prepare('SELECT count(*) AS n FROM cards').first<{ n: number }>(),
  ])
  const view = (key: string, group: SignalView['group'], label: string | null): SignalView => {
    const { value, walks, loved, verdict } = taste.signals.get(key) ?? SILENT
    return { key, group, label, value, walks, loved, verdict, lean: leanOf(value, taste) }
  }
  return {
    cards: cards!.n,
    signals: [
      // A tag that was taken off the list still shows while a card or a correction speaks of it.
      ...tags.results.filter((tag) => tag.active === 1 || taste.signals.has(`tag:${tag.slug}`)).map((tag) => view(`tag:${tag.slug}`, 'tag', tag.label)),
      ...FIXED.map(({ key, group }) => view(key, group, null)),
    ],
  }
}

function leanOf(value: number, { rules }: Taste): Lean {
  const { lean, strong_lean } = rules!
  if (Math.abs(value) < lean) return 'none'
  if (value > 0) return value >= strong_lean ? 'likes' : 'leans-to'
  return value <= -strong_lean ? 'avoids' : 'leans-away'
}
