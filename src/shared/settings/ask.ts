// Settings under `ask.`. Owned by the ask's lane after wave 1: new keys (such as the `ask.rank_`
// weights) are added here. `docs/adr/0003-place-model.md` decision 11, `docs/adr/0005` decision 4.
import { z } from 'zod'
import { defineSettings, setting } from './define.ts'

export const askSettings = defineSettings('ask', {
  'ask.flex_prefer_min': setting(z.number().int().min(0).max(60), 5, 'A drive within this many minutes of the ask is preferred.'),
  'ask.flex_accept_min': setting(z.number().int().min(0).max(60), 10, 'A drive within this many minutes of the ask is accepted. The band is never widened.'),
  'ask.max_drive_min': setting(z.number().int().min(10).max(600), 120, 'The longest drive an ask may name.'),
  'ask.walk_pace_m_per_min': setting(z.number().min(20).max(150), 70, 'Metres walked in a minute, to turn a walk length in minutes into metres.'),
  'ask.walk_fit_ratio': setting(z.number().min(0).max(1), 0.6, 'A place fits when it holds at least this share of the walking asked for.'),
  'ask.picks': setting(z.number().int().min(1).max(10), 3, 'How many picks an ask answers with.'),
  'ask.wildcards': setting(z.number().int().min(0).max(3), 1, 'How many wildcards an ask adds: a pick from outside the usual.'),
  'ask.already_been_max': setting(z.number().int().min(0).max(10), 3, 'How many walked places may show beside the picks.'),
  'ask.extras_max': setting(z.number().int().min(0).max(3), 1, 'How many standout places to look at from the road may show.'),
})
