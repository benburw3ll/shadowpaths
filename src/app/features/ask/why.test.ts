import { describe, expect, it } from 'vitest'
import type { TasteReason } from '../../../shared/contracts/core.ts'
import { whyLine } from './PlaceCard.tsx'

describe('why a place is here', () => {
  const ask = { tags: ['ruins'], isolated: true, drive_min: 40 }
  const place = { role: 'pick' as const, reasons: [], unusual: null, tags: [{ slug: 'ruins', label: 'Ruins' }, { slug: 'water', label: 'Water' }], isolated: 'yes' as const, drive_min: 48 }
  const reason = { key: 'tag:ruins' } as TasteReason

  it('is what taste says, or else the part of the ask it answers, and a wildcard says it is one', () => {
    expect(whyLine({ ...place, reasons: [reason] }, ask, () => 'You loved two ruins.')).toBe('You loved two ruins.')
    // Two reasons are two lines: neither ends with a stop.
    expect(whyLine({ ...place, reasons: [reason, { key: 'walk:long' } as TasteReason] }, ask, ({ key }) => `Because of ${key}`)).toBe('Because of tag:ruins\nBecause of walk:long')
    // Taste may have no words for a reason.
    expect(whyLine({ ...place, reasons: [reason] }, ask, () => '')).toBe('New to you: ruins, as you asked.')
    expect(whyLine(place, { ...ask, tags: [] })).toBe('New to you, and likely quiet, as you asked.')
    expect(whyLine({ ...place, role: 'wildcard', unusual: { tag: 'water', label: 'Water', walks: 1 } }, ask)).toBe('Outside your usual: only 1 of your walks was at a place tagged water.')
    // A place already walked is never called new.
    expect(whyLine({ ...place, role: 'already-been' }, ask)).toBe('')
  })
})
