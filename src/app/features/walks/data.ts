// What the walk log's screens read and write.
//
// With no signal a request here fails at once and says so (`networkMode: 'always'`): the screen
// keeps what was answered and offers to try again. Nothing waits on the device (docs/adr/0002).
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { z } from 'zod'
import { Id } from '../../../shared/contracts/core.ts'
import { PlaceSearchAnswer, WalkDeleted, type WalkInput, WalkList, WalkMap, WalkPlace, WalkSaved, WalkView } from '../../../shared/contracts/walks.ts'
import { api } from '../../lib/api.ts'
import { readFromDevice } from '../../lib/offline.ts'

const always = { networkMode: 'always' } as const

/**
 * What the ask keeps as the chosen pick is the ask's own shape. The walk form reads two ids out of
 * it, wherever they sit, and asks the API for the rest.
 */
const ChosenIds = z.looseObject({}).transform((kept, context) => {
  const at = (...path: string[]) => path.reduce<unknown>((value, key) => (typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[key] : undefined), kept)
  const first = (...found: unknown[]) => found.find((value): value is Id => Id.safeParse(value).success)
  const place = first(at('place_id'), at('place', 'id'), at('place', 'place_id'), at('pick', 'place_id'), at('id'))
  const spot = first(at('parking_spot_id'), at('parking_spot', 'id'), at('spot', 'id'), at('parking', 'id'), at('pick', 'parking_spot', 'id'), at('place', 'parking_spot', 'id'))
  if (place !== undefined) return { place, spot }
  context.addIssue({ code: 'custom', message: 'no place in it' })
  return z.NEVER
})

/** The place the owner last chose from their picks, while no walk there has been logged since. */
export function useChosenPick(wanted: boolean) {
  return useQuery({
    queryKey: ['walks', 'chosen-pick'],
    queryFn: async () => {
      const kept = await readFromDevice('chosen-pick', ChosenIds).catch(() => null)
      if (kept === null) return null
      const place = await api(WalkPlace, `/walks/places/${kept.value.place}`).catch(() => null)
      if (place === null || (place.last_logged_at !== null && place.last_logged_at > kept.savedAt)) return null
      return { place, spot: kept.value.spot }
    },
    enabled: wanted,
    staleTime: 0,
    ...always,
  })
}

/** One place by its id, for a link that brings it. */
export function useWalkPlace(id: string | null) {
  return useQuery({ queryKey: ['walks', 'place', id], queryFn: () => api(WalkPlace, `/walks/places/${id}`), enabled: id !== null, ...always })
}

const TYPING_MS = 220

/** The places a name may mean, asked for once the typing pauses. The name goes in the body. */
export function usePlaceSearch(text: string) {
  const name = text.trim()
  const [asked, setAsked] = useState(name)
  useEffect(() => {
    const timer = setTimeout(() => setAsked(name), TYPING_MS)
    return () => clearTimeout(timer)
  }, [name])
  return useQuery({
    queryKey: ['walks', 'place-search', asked],
    queryFn: ({ signal }) => api(PlaceSearchAnswer, '/walks/place-search', { method: 'POST', body: { name: asked }, signal }),
    enabled: asked !== '' && name !== '',
    placeholderData: keepPreviousData,
    gcTime: 0,
    ...always,
  })
}

/** The walks, newest first, a page at a time. */
export function useWalkList() {
  return useInfiniteQuery({
    queryKey: ['walks', 'list'],
    queryFn: ({ pageParam }) => api(WalkList, pageParam === null ? '/walks' : `/walks?after=${pageParam}`),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next,
    ...always,
  })
}

export function useWalkMap() {
  return useQuery({ queryKey: ['walks', 'map'], queryFn: () => api(WalkMap, '/walks/map'), ...always })
}

const walkKey = (id: string) => ['walks', 'one', id] as const

export function useWalk(id: string) {
  return useQuery({ queryKey: walkKey(id), queryFn: () => api(WalkView, `/walks/${id}`), ...always })
}

/** What a walk or its card changes: the log, the place, the picks and the taste. */
function useForgetRest() {
  const client = useQueryClient()
  return () => client.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] !== 'start' && queryKey[1] !== 'one', refetchType: 'none' })
}

/** What is done to one walk is done in turn, so the last tap is the one that stands. */
const inTurn = (id: string) => ({ id: `walk-${id}` })
const removeKey = (id: string) => ['walks', 'remove', id] as const

/** Whether a walk is gone or on its way out. A save after that would log it again. */
export function useIsTakenAway(id: string) {
  const client = useQueryClient()
  return () => client.getMutationCache().find({ mutationKey: removeKey(id), predicate: ({ state }) => state.status !== 'error' }) !== undefined
}

/** Saves the whole walk. */
export function useSaveWalk(id: string) {
  const client = useQueryClient()
  const forgetRest = useForgetRest()
  return useMutation({
    mutationFn: (walk: WalkInput) => api(WalkSaved, `/walks/${id}`, { method: 'PUT', body: walk }),
    scope: inTurn(id),
    onSuccess: ({ walk }) => {
      client.setQueryData(walkKey(id), walk)
      void forgetRest()
    },
    ...always,
  })
}

/** Brings back the place that a never again took out. */
export function useBringPlaceBack(id: string) {
  const client = useQueryClient()
  const forgetRest = useForgetRest()
  return useMutation({
    mutationFn: () => api(WalkSaved, `/walks/${id}/bring-place-back`, { method: 'POST' }),
    scope: inTurn(id),
    onSuccess: ({ walk }) => {
      client.setQueryData(walkKey(id), walk)
      void forgetRest()
    },
    ...always,
  })
}

/**
 * Takes a walk away, with what its card did to the place. Undo also brings the place back when this
 * walk is what took it out (`bringBack`). Deleting a walk later does not: that is asked for by itself.
 */
export function useRemoveWalk(id: string) {
  const client = useQueryClient()
  const forgetRest = useForgetRest()
  return useMutation({
    mutationKey: removeKey(id),
    mutationFn: ({ bringBack }: { bringBack: boolean }) => api(WalkDeleted, `/walks/${id}${bringBack ? '?bring_back=1' : ''}`, { method: 'DELETE' }),
    scope: inTurn(id),
    onSuccess: () => {
      client.removeQueries({ queryKey: walkKey(id) })
      void forgetRest()
    },
    ...always,
  })
}
