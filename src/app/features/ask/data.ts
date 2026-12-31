// What the ask screens read, write and keep on the device.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import { z } from 'zod'
import { AskAnswer, AskFormAnswer, type AskPreset, ChoosePlace, PresetsAnswer, ShownPlace, StoredAsk } from '../../../shared/contracts/ask.ts'
import { Ask, Id } from '../../../shared/contracts/core.ts'
import { newId } from '../../../shared/ids.ts'
import { api } from '../../lib/api.ts'
import { type DeviceKey, type Kept, clearFromDevice, keepOnDevice, readFromDevice } from '../../lib/offline.ts'

const formKey = ['ask', 'form'] as const
const keptKey = (key: DeviceKey) => ['kept', key] as const

/** With no signal a request is made and fails at once, so the screen can show what it kept. */
const failFast = { networkMode: 'always' } as const

/** Whether the device says it has a signal. */
export function useOnline(): boolean {
  return useSyncExternalStore(
    (changed) => {
      window.addEventListener('online', changed)
      window.addEventListener('offline', changed)
      return () => {
        window.removeEventListener('online', changed)
        window.removeEventListener('offline', changed)
      }
    },
    () => navigator.onLine,
  )
}

/** The tags, the limits, the last ask and the presets. */
export function useAskForm() {
  return useQuery({ queryKey: formKey, queryFn: () => api(AskFormAnswer, '/ask/form'), ...failFast })
}

/** An ask as it was made, for a link that asks it again. */
export function useStoredAsk(id: string | null) {
  return useQuery({ queryKey: ['ask', 'stored', id], queryFn: () => api(StoredAsk, `/ask/${encodeURIComponent(id!)}`), enabled: id !== null, ...failFast })
}

// ---------------------------------------------------------------------------------------------
// The two things kept on the device (docs/adr/0002, decision 3)
// ---------------------------------------------------------------------------------------------

/** The place the owner is going to, with the ask it came from. */
export const ChosenPick = z.object({ ask_id: Id, ask: Ask, place: ShownPlace })
export type ChosenPick = z.infer<typeof ChosenPick>

function useKept<T>(key: DeviceKey, schema: z.ZodType<T>) {
  return useQuery({ queryKey: keptKey(key), queryFn: () => readFromDevice(key, schema).catch(() => null), staleTime: Infinity, gcTime: Infinity, ...failFast })
}

export const useLastPicks = () => useKept('last-picks', AskAnswer)
export const useChosenPick = () => useKept('chosen-pick', ChosenPick)

// ---------------------------------------------------------------------------------------------
// Asking and choosing
// ---------------------------------------------------------------------------------------------

/** Makes an ask. Its answer takes the place of the last picks, here and on the device. */
export function useRunAsk() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (ask: Ask) => api(AskAnswer, '/ask', { method: 'POST', body: { id: newId(), ask } }),
    onSuccess: async (answer) => {
      client.setQueryData<Kept<AskAnswer>>(keptKey('last-picks'), { value: answer, savedAt: new Date().toISOString() })
      client.setQueryData<AskFormAnswer>(formKey, (form) => form && { ...form, last: answer.ask })
      // The picks are on the screen whether or not the device could keep them.
      await keepOnDevice('last-picks', AskAnswer, answer).catch(() => undefined)
    },
    ...failFast,
  })
}

/** Keeps the chosen place on the device first, since that is what has to work with no signal. */
export function useChoose() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (pick: ChosenPick): Promise<{ kept: boolean }> => {
      client.setQueryData<Kept<ChosenPick>>(keptKey('chosen-pick'), { value: pick, savedAt: new Date().toISOString() })
      const kept = await keepOnDevice('chosen-pick', ChosenPick, pick).then(
        () => true,
        () => false,
      )
      // The record of it is only for later. With no signal the choice still stands.
      await api(ChoosePlace, `/ask/${pick.ask_id}/chosen`, { method: 'PUT', body: { place_id: pick.place.place_id } }).catch(() => undefined)
      return { kept }
    },
    ...failFast,
  })
}

/** Takes the chosen place off the device, and answers with the way to put it back. */
export function useForget() {
  const client = useQueryClient()
  return async (pick: Kept<ChosenPick>): Promise<() => void> => {
    client.setQueryData(keptKey('chosen-pick'), null)
    await clearFromDevice('chosen-pick').catch(() => undefined)
    return () => {
      client.setQueryData(keptKey('chosen-pick'), pick)
      void keepOnDevice('chosen-pick', ChosenPick, pick.value).catch(() => undefined)
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Presets
// ---------------------------------------------------------------------------------------------

function usePresetWrite<T>(write: (input: T) => Promise<PresetsAnswer>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: write,
    onSuccess: ({ presets }) => client.setQueryData<AskFormAnswer>(formKey, (form) => form && { ...form, presets }),
    ...failFast,
  })
}

export const useSavePreset = () => usePresetWrite((preset: AskPreset) => api(PresetsAnswer, '/ask/presets', { method: 'PUT', body: preset }))
export const useRemovePreset = () => usePresetWrite((id: string) => api(PresetsAnswer, `/ask/presets/${id}`, { method: 'DELETE' }))
