// What the taste page reads and writes.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { TasteVerdict } from '../../../shared/contracts/core.ts'
import { TastePage } from '../../../shared/contracts/taste.ts'
import { api } from '../../lib/api.ts'

const PAGE = ['taste', 'page'] as const
const always = { networkMode: 'always' } as const

export function useTaste() {
  return useQuery({ queryKey: PAGE, queryFn: () => api(TastePage, '/taste'), ...always })
}

/** The owner's word over one signal, or `null` to go back to what was learned. */
export function useCorrect() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ key, verdict }: { key: string; verdict: TasteVerdict | null }) =>
      api(TastePage, `/taste/corrections/${encodeURIComponent(key)}`, verdict === null ? { method: 'DELETE' } : { method: 'PUT', body: { verdict } }),
    scope: { id: 'taste' },
    // It shows at once. If it could not be saved, the page is read again as it stands.
    onMutate: ({ key, verdict }) => client.setQueryData<TastePage>(PAGE, (page) => page && { ...page, signals: page.signals.map((signal) => (signal.key === key ? { ...signal, verdict } : signal)) }),
    onSuccess: (page) => {
      client.setQueryData(PAGE, page)
      void client.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] !== 'taste' && queryKey[0] !== 'start', refetchType: 'none' })
    },
    onError: () => client.invalidateQueries({ queryKey: PAGE }),
    ...always,
  })
}
