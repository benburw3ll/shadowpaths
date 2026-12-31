// Settings under `taste.`: the votes, the shrink, the edges of a short and a long walk, and how much
// a lean has to be to count (docs/adr/0008). A signal's value is between -1 and 1.
import { z } from 'zod'
import { defineSettings, setting } from './define.ts'

const Vote = z.number().min(-1).max(1)
const Share = z.number().min(0).max(1)
const Metres = z.number().int().min(0)

export const tasteSettings = defineSettings('taste', {
  'taste.vote_loved': setting(Vote, 0.7, 'What a card rated loved says of everything its place is.'),
  'taste.vote_fine': setting(Vote, 0.15, 'What a card rated fine says.'),
  'taste.vote_never_again': setting(Vote, -0.7, 'What a card rated never again says.'),
  'taste.vote_come_back_yes': setting(Vote, 0.3, 'Added when the owner would come back.'),
  'taste.vote_come_back_no': setting(Vote, -0.3, 'Added when the owner would not come back.'),
  'taste.shrink': setting(z.number().min(0).max(50), 3, 'How many silent cards stand beside the real ones, so one card says little and several say more.'),
  'taste.short_walk_m': setting(Metres, 1600, 'A place with less walking than this is a short walk, in metres.'),
  'taste.long_walk_m': setting(Metres, 5000, 'A place with more walking than this is a long walk, in metres.'),
  'taste.correction': setting(Share, 0.8, 'The value a correction of more or less sets, up or down.'),
  'taste.lean': setting(Share, 0.1, 'The least a signal must lean before it is a reason, or a view on the taste page.'),
  'taste.strong_lean': setting(Share, 0.3, 'From here on the taste page says likes or avoids, not leans.'),
})
