// What the place screens read and write. A place's name is only ever sent in a body.
import { type QueryClient, keepPreviousData, useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { type PlaceSearch, PlaceSearchAnswer } from '../../../shared/contracts/places.ts'
import { api } from '../../lib/api.ts'

/** What shows places or is worked out from them. Whoever changes a place calls it. */
export function placesChanged(client: QueryClient): Promise<void> {
  const reads = new Set(['places', 'seed', 'walks', 'ask', 'taste'])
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

const FOUND_AT_MOST = 8

/** The first few places with these words in their name. */
export function useFindPlaces(text: string) {
  const words = text.trim()
  return useQuery({
    queryKey: ['places', 'find', words],
    queryFn: ({ signal }) => api(PlaceSearchAnswer, '/places/search', { method: 'POST', body: { text: words, limit: FOUND_AT_MOST } satisfies Partial<PlaceSearch>, signal }),
    enabled: words !== '',
    placeholderData: keepPreviousData,
  })
}
