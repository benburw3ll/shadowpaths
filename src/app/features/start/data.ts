// What the start point screens read and write.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { StartPoint } from '../../../shared/contracts/core.ts'
import { LookupAnswer, MapSearchAnswer, type NewStartPoint, SUGGEST_FROM, StartPointsAnswer, SuggestAnswer } from '../../../shared/contracts/start.ts'
import { readsLikeAddress } from '../../../shared/map-search.ts'
import { api } from '../../lib/api.ts'
import { askTheMap } from '../../lib/map-search.ts'

const pointsKey = ['start', 'points'] as const

/** Home, or null on a fresh database, and the other start points, newest first. */
export function useStartPoints() {
  return useQuery({ queryKey: pointsKey, queryFn: () => api(StartPointsAnswer, '/start/points') })
}

/** One press, one lookup. The address goes in the body and is kept nowhere on the device. */
export function useLookup() {
  return useMutation({ mutationFn: (address: string) => api(LookupAnswer, '/start/lookup', { method: 'POST', body: { address } }), gcTime: 0 })
}

/** How long the typing must pause before the map is searched: long enough to ask once for a word. */
const PAUSE_MS = 300

const mapSearchKey = ['start', 'map-search'] as const
/** Where the search is and roughly where Home is: asked once in a while, not for each word. */
const MAP_SEARCH_FRESH_MS = 10 * 60_000

export interface SuggestionsFor {
  /**
   * The words are a start point's address. Nothing is asked until they read like a street address,
   * and then only the address lookup is, through the Worker: this device never sends them to the
   * map's search (docs/adr/0011).
   */
  addressesOnly?: boolean
}

/**
 * The real things on the map that the words typed so far may mean, asked once the typing pauses
 * (docs/adr/0010). This device asks the map's search itself, and the Worker says which of the
 * answers are in the list already (docs/adr/0011). The list stays up while the next one is on its
 * way.
 */
export function useSuggestions(text: string, { addressesOnly = false }: SuggestionsFor = {}) {
  const client = useQueryClient()
  const typed = text.trim()
  const [words, setWords] = useState(typed)
  useEffect(() => {
    const timer = setTimeout(() => setWords(typed), PAUSE_MS)
    return () => clearTimeout(timer)
  }, [typed])
  const asks = (of: string) => of.length >= SUGGEST_FROM && (!addressesOnly || readsLikeAddress(of))
  const wanted = asks(typed) && asks(words)
  const found = useQuery({
    // It says which of them are in the list already, so it is read again when a place changes.
    queryKey: ['places', 'on-the-map', words, addressesOnly],
    queryFn: async ({ signal }) => {
      if (addressesOnly) return api(SuggestAnswer, '/start/suggest', { method: 'POST', body: { text: words, addresses_only: true }, signal })
      // With no word of where the search is, as in tests and `pnpm dev`, the Worker asks it.
      const search = await client.fetchQuery({ queryKey: mapSearchKey, queryFn: () => api(MapSearchAnswer, '/start/map-search'), staleTime: MAP_SEARCH_FRESH_MS }).catch(() => null)
      const onMap = search?.url ? await askTheMap(search.url, words, search.near, signal) : undefined
      return api(SuggestAnswer, '/start/suggest', { method: 'POST', body: { text: words, on_map: onMap }, signal })
    },
    enabled: wanted,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    gcTime: 60_000,
    // The service is shared and free: a search that failed is not pressed on it again.
    retry: false,
  })
  return {
    matches: wanted ? (found.data?.matches ?? []) : [],
    /** The map has answered for the words as they stand. */
    answered: wanted && words === typed && found.isSuccess && !found.isPlaceholderData,
    failed: wanted && found.isError ? found.error : null,
  }
}

/** Sets Home or moves it. Everything measured from Home is read again. */
export function useSetHome() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (point: NewStartPoint) => api(StartPoint, '/start/home', { method: 'PUT', body: point }),
    onSuccess: (home) => {
      client.setQueryData<StartPointsAnswer>(pointsKey, (old) => ({ home, others: old?.others ?? [] }))
      void client.invalidateQueries()
    },
  })
}

/** Adds a start point for one trip. It answers with the point, so the ask can choose it at once. */
export function useAddStartPoint() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (point: NewStartPoint) => api(StartPoint, '/start/points', { method: 'POST', body: point }),
    onSuccess: () => client.invalidateQueries({ queryKey: pointsKey }),
  })
}
