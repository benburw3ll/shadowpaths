// What the dig's screens read and write.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { type Dig, DigAnswer, DigBudget, DigStarted, type NewDig } from '../../../shared/contracts/digs.ts'
import { api } from '../../lib/api.ts'
import { placesChanged } from '../places/data.ts'

const budgetKey = ['digs', 'budget'] as const

/** How often the screen asks how a dig is going. It stops while the screen is hidden. */
export const ASK_EVERY_MS = 5000

export const isUnderWay = (dig: Pick<Dig, 'status'>): boolean => dig.status === 'queued' || dig.status === 'running' || dig.status === 'checking'

/** What is left of the month's money, and whether a dig would start. Read again each time it shows. */
export function useBudget() {
  return useQuery({ queryKey: budgetKey, queryFn: () => api(DigBudget, '/digs/budget'), refetchOnMount: 'always' })
}

/** One dig by its id, or the last one as `latest`. While it is under way it is asked for again and again. */
export function useDig(id: string) {
  const client = useQueryClient()
  const dig = useQuery({
    queryKey: ['digs', id],
    queryFn: () => api(DigAnswer, `/digs/${encodeURIComponent(id)}`),
    refetchOnMount: 'always',
    refetchInterval: ({ state }) => (state.data?.dig && isUnderWay(state.data.dig) ? ASK_EVERY_MS : false),
  })
  // A dig that has ended may have added places, whenever that was: what is worked out from them is read again.
  const ended = dig.data?.dig?.status === 'done' ? dig.data.dig.id : null
  useEffect(() => {
    if (ended !== null) void placesChanged(client)
  }, [client, ended])
  return dig
}

/** The press. It answers with the dig, or with why none started. */
export function useStartDig() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (dig: NewDig) => api(DigStarted, '/digs', { method: 'POST', body: dig }),
    onSettled: () => client.invalidateQueries({ queryKey: ['digs'] }),
  })
}

/** Millionths of a dollar, as money. */
export const dollars = (micro_usd: number): string => `$${(micro_usd / 1_000_000).toFixed(2)}`
