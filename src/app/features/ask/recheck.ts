// What the device kept is a copy (docs/adr/0007, decision 6). While there is a signal it is checked
// each time the Ask tab opens: a place that may no longer be shown leaves the device, and one that
// has been walked since is an already been, and no longer the one the owner is going to. With no
// answer the copy stays as it is.
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { AskAnswer, type ShownPlace, type StoredAsk } from '../../../shared/contracts/ask.ts'
import { useToast } from '../../ui/Toast.tsx'
import { copy } from './copy.ts'
import { ChosenPick, dropKept, putKept, useChosenPick, useLastPicks, useStoredAsk } from './data.ts'

/** How long the kept places are held back for the check. A weak signal must not hide them for longer. */
const PATIENCE_MS = 1500

type Shown = StoredAsk['shown']

/** A place as it may be shown now, or null when it may not. */
function placeNow(place: ShownPlace, shown: Shown): ShownPlace | null {
  const role = shown.find((row) => row.place_id === place.place_id)?.role_now ?? null
  if (role === null) return null
  // The copy may say walkable of a place that is now only looked at from the road.
  return { ...place, role, access: role === 'extra' ? 'view-only' : place.access }
}

/** An answer with every place under the role it has now. */
function picksNow(answer: AskAnswer, shown: Shown): AskAnswer {
  const places = [...answer.picks, ...answer.wildcards, ...answer.already_been, ...answer.extras].flatMap((place) => placeNow(place, shown) ?? [])
  const as = (role: ShownPlace['role']) => places.filter((place) => place.role === role)
  return { ...answer, picks: as('pick'), wildcards: as('wildcard'), already_been: as('already-been'), extras: as('extra') }
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Checks both copies and puts them right. True while the first check is on its way. */
export function useRecheck(online: boolean): boolean {
  const client = useQueryClient()
  const toast = useToast()
  const last = useLastPicks().data
  const chosen = useChosenPick().data
  const lastAsk = useStoredAsk(online && last ? last.value.id : null, 'always')
  const chosenAsk = useStoredAsk(online && chosen ? chosen.value.ask_id : null, 'always')
  const [waited, setWaited] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), PATIENCE_MS)
    return () => clearTimeout(timer)
  }, [])

  // An answer from before is not a check: only one that has just come, and did not fail.
  const lastShown = lastAsk.isSuccess && !lastAsk.isFetching ? lastAsk.data.shown : undefined
  const chosenShown = chosenAsk.isSuccess && !chosenAsk.isFetching ? chosenAsk.data.shown : undefined

  useEffect(() => {
    if (!last || !lastShown) return
    const value = picksNow(last.value, lastShown)
    if (!same(value, last.value)) void putKept(client, 'last-picks', AskAnswer, { ...last, value })
  }, [client, last, lastShown])

  useEffect(() => {
    if (!chosen || !chosenShown) return
    const place = placeNow(chosen.value.place, chosenShown)
    if (place === null) {
      void dropKept(client, 'chosen-pick')
      toast({ text: copy.chosenGone(chosen.value.place.name), tone: 'problem' })
    } else if (place.role === 'already-been' && chosen.value.place.role !== 'already-been') {
      // Walked since it was chosen. One that was chosen to walk again had this role from the start.
      void dropKept(client, 'chosen-pick')
    } else if (!same(place, chosen.value.place)) {
      void putKept(client, 'chosen-pick', ChosenPick, { ...chosen, value: { ...chosen.value, place } })
    }
  }, [client, toast, chosen, chosenShown])

  return !waited && (lastAsk.isFetching || chosenAsk.isFetching)
}
