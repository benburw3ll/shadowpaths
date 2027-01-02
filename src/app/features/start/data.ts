// What the start point screens read and write.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { StartPoint } from '../../../shared/contracts/core.ts'
import { LookupAnswer, type NewStartPoint, SUGGEST_FROM, StartPointsAnswer, SuggestAnswer } from '../../../shared/contracts/start.ts'
import { api } from '../../lib/api.ts'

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

/**
 * The real things on the map that the words typed so far may mean, asked once the typing pauses
 * (docs/adr/0010). The words go in the body. The list stays up while the next one is on its way.
 */
export function useSuggestions(text: string) {
  const typed = text.trim()
  const [words, setWords] = useState(typed)
  useEffect(() => {
    const timer = setTimeout(() => setWords(typed), PAUSE_MS)
    return () => clearTimeout(timer)
  }, [typed])
  const wanted = typed.length >= SUGGEST_FROM && words.length >= SUGGEST_FROM
  const found = useQuery({
    // It says which of them are in the list already, so it is read again when a place changes.
    queryKey: ['places', 'on-the-map', words],
    queryFn: ({ signal }) => api(SuggestAnswer, '/start/suggest', { method: 'POST', body: { text: words }, signal }),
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
