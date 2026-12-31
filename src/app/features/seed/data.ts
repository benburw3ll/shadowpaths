// What the review of the places already known reads and writes.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { LatLon } from '../../../shared/contracts/core.ts'
import { SeedMatchesAnswer, type SeedPlace, SeedPlacesAnswer, type SetWalked, WalksWithoutPlaceAnswer } from '../../../shared/contracts/seed.ts'
import { api } from '../../lib/api.ts'
import { placesChanged } from '../places/data.ts'

const placesKey = ['seed', 'places'] as const
const walksKey = ['seed', 'walks'] as const

export function useSeedPlaces() {
  return useQuery({ queryKey: placesKey, queryFn: () => api(SeedPlacesAnswer, '/seed/places') })
}

export function useSeedMatches(placeId: string) {
  return useQuery({ queryKey: ['seed', 'matches', placeId], queryFn: () => api(SeedMatchesAnswer, `/seed/places/${placeId}/matches`), staleTime: 0 })
}

export function useWalksWithoutPlace() {
  return useQuery({ queryKey: walksKey, queryFn: () => api(WalksWithoutPlaceAnswer, '/seed/walks-without-place') })
}

/** What the list will say once a tick has landed, so the row answers at once. */
export function withTick(seed: SeedPlace, { walked, rating, walked_on }: SetWalked): SeedPlace {
  if (!walked) return { ...seed, tick: null }
  return { ...seed, tick: { walked_on: walked_on ?? seed.tick?.walked_on ?? null, rating: rating === undefined ? (seed.tick?.rating ?? null) : rating } }
}

/** Ticks, unticks and rates. The row changes at once, and goes back if it did not land. */
export function useSetWalked() {
  const client = useQueryClient()
  const change = (change: (seed: SeedPlace) => SeedPlace) => client.setQueryData<SeedPlacesAnswer>(placesKey, (old) => old && { places: old.places.map(change) })
  return useMutation({
    // One at a time, so a tick and the rating after it land in the order they were pressed.
    scope: { id: 'seed-walked' },
    mutationFn: ({ placeId, ...body }: SetWalked & { placeId: string }) => api(SeedPlacesAnswer, `/seed/places/${placeId}/walked`, { method: 'PUT', body }),
    onMutate: async ({ placeId, ...tick }) => {
      await client.cancelQueries({ queryKey: placesKey })
      change((seed) => (seed.place.id === placeId ? withTick(seed, tick) : seed))
    },
    onSuccess: ({ places }) => {
      const now = new Map(places.map((seed) => [seed.ref, seed]))
      change((seed) => {
        const answer = now.get(seed.ref)
        return answer ? { ...answer, matches: answer.matches ?? seed.matches } : seed
      })
    },
    onError: () => client.invalidateQueries({ queryKey: placesKey }),
    onSettled: () => {
      for (const key of ['places', 'walks', 'ask', 'taste']) void client.invalidateQueries({ queryKey: [key] })
      void client.invalidateQueries({ queryKey: walksKey })
    },
  })
}

/** "Same place" and "Not the same". */
export function useChooseMatch(placeId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ same, otherId }: { same: boolean; otherId: string }) => api(SeedPlacesAnswer, `/seed/places/${placeId}/${same ? 'accept' : 'refuse'}-match`, { method: 'POST', body: { place_id: otherId } }),
    onSuccess: () => placesChanged(client),
  })
}

export function usePinSeed(placeId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ lat, lon }: LatLon) => api(SeedPlacesAnswer, `/seed/places/${placeId}/location`, { method: 'PUT', body: { lat, lon } }),
    onSuccess: () => placesChanged(client),
  })
}

/** Ties a walk to a place, or with null takes it off again. */
export function useAttachWalk() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ walkId, placeId }: { walkId: string; placeId: string | null }) => api(WalksWithoutPlaceAnswer, `/seed/walks/${walkId}/place`, { method: 'PUT', body: { place_id: placeId } }),
    onSuccess: (answer) => {
      client.setQueryData(walksKey, answer)
      return placesChanged(client)
    },
  })
}
