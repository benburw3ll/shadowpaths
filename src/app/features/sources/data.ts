// What the Sources page and the States section read and write.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { StateKey } from '../../../shared/contracts/core.ts'
import { SettingView, SettingsAnswer } from '../../../shared/contracts/settings.ts'
import { SourcesAnswer } from '../../../shared/contracts/sources.ts'
import { api } from '../../lib/api.ts'

export function useSources() {
  return useQuery({ queryKey: ['sources'], queryFn: () => api(SourcesAnswer, '/sources') })
}

const statesKey = ['settings', 'sources.states'] as const
const statesOf = (value: unknown): string[] => z.array(StateKey).catch([]).parse(value)

/** The states that are on, as lower-case keys. */
export function useStates() {
  return useQuery({
    queryKey: statesKey,
    queryFn: async () => statesOf((await api(SettingsAnswer, '/settings')).settings.find((setting) => setting.key === 'sources.states')?.value),
  })
}

/** Sets the whole list. It shows at once, and goes back to what is stored if it did not land. */
export function useSetStates() {
  const client = useQueryClient()
  return useMutation({
    scope: { id: 'sources.states' },
    mutationFn: (states: readonly string[]) => api(SettingView, '/settings/sources.states', { method: 'PUT', body: { value: states } }),
    onMutate: async (states) => {
      await client.cancelQueries({ queryKey: statesKey })
      client.setQueryData(statesKey, [...states])
    },
    onError: () => client.invalidateQueries({ queryKey: statesKey }),
  })
}
