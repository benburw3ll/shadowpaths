// What the start point screens read and write.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { StartPoint } from '../../../shared/contracts/core.ts'
import { LookupAnswer, type NewStartPoint, StartPointsAnswer } from '../../../shared/contracts/start.ts'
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
