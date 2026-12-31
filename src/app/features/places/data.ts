// What the place screens read and write. A place's name is only ever sent in a body.
import { type QueryClient, keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import type { z } from 'zod'
import { CheckResult } from '../../../shared/contracts/core.ts'
import { type EditPlace, type EditSpot, type NewPlaceBody, type NewSpotBody, PlaceCounts, type PlaceSearch, PlaceSearchAnswer, PlaceView, type RetirePlace } from '../../../shared/contracts/places.ts'
import { api } from '../../lib/api.ts'

/** What shows places or is worked out from them. Whoever changes a place calls it. */
export function placesChanged(client: QueryClient): Promise<void> {
  const reads = new Set(['places', 'seed', 'walks', 'drive', 'ask', 'taste'])
  return client.invalidateQueries({ predicate: ({ queryKey }) => reads.has(String(queryKey[0])) })
}

/** The value once it has stood still for a moment, so that a search waits for the typing to stop. */
export function useSettled<T>(value: T, ms = 250): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return settled
}

const search = (body: Partial<PlaceSearch>, signal: AbortSignal) => api(PlaceSearchAnswer, '/places/search', { method: 'POST', body, signal })

const FOUND_AT_MOST = 8

/** The first few places with these words in their name. */
export function useFindPlaces(text: string) {
  const words = text.trim()
  return useQuery({
    queryKey: ['places', 'find', words],
    queryFn: ({ signal }) => search({ text: words, limit: FOUND_AT_MOST }, signal),
    enabled: words !== '',
    placeholderData: keepPreviousData,
  })
}

/** What narrows the list. */
export type PlaceFilters = Pick<PlaceSearch, 'text' | 'states' | 'tags' | 'sources' | 'walked' | 'doubles'>
export const NO_FILTERS: PlaceFilters = { text: '', states: [], tags: [], sources: [], walked: null, doubles: false }

export function usePlaceList(filters: PlaceFilters) {
  return useInfiniteQuery({
    queryKey: ['places', 'list', filters],
    queryFn: ({ pageParam, signal }) => search({ ...filters, cursor: pageParam }, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next,
    placeholderData: keepPreviousData,
  })
}

/** Counting passes over the whole list, so it is not done again on every visit. */
export function usePlaceCounts() {
  return useQuery({ queryKey: ['places', 'counts'], queryFn: () => api(PlaceCounts, '/places/counts'), staleTime: 5 * 60_000 })
}

export const placeKey = (id: string) => ['places', 'one', id] as const

export function usePlace(id: string) {
  return useQuery({ queryKey: placeKey(id), queryFn: () => api(PlaceView, `/places/${id}`) })
}

/** Shows a place as an answer just gave it, and has everything worked out from it read again. */
function placeAnswered(client: QueryClient, place: PlaceView): void {
  client.setQueryData(placeKey(place.id), place)
  void placesChanged(client)
}

export function useAddPlace() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: z.input<typeof NewPlaceBody>) => api(PlaceView, '/places', { method: 'POST', body }),
    onSuccess: (place) => placeAnswered(client, place),
  })
}

/** One change of the owner's to a place, as the request it is. */
export interface PlaceChange {
  method: 'POST' | 'PATCH'
  path: string
  body: unknown
}

export const changes = {
  edit: (body: z.input<typeof EditPlace>): PlaceChange => ({ method: 'PATCH', path: '', body }),
  addSpot: (body: z.input<typeof NewSpotBody>): PlaceChange => ({ method: 'POST', path: '/parking-spots', body }),
  spot: (id: string, body: z.input<typeof EditSpot>): PlaceChange => ({ method: 'PATCH', path: `/parking-spots/${id}`, body }),
  retire: (body: z.input<typeof RetirePlace>): PlaceChange => ({ method: 'POST', path: '/retire', body }),
  bringBack: (): PlaceChange => ({ method: 'POST', path: '/bring-back', body: {} }),
}

export function useChangePlace(id: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ method, path, body }: PlaceChange) => api(PlaceView, `/places/${id}${path}`, { method, body }),
    onSuccess: (place) => placeAnswered(client, place),
  })
}

/** "Check it now": looks the place up in the map and the land data. */
export function useCheckPlace(id: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api(CheckResult, `/check/places/${id}`, { method: 'POST' }),
    onSuccess: () => void placesChanged(client),
  })
}
