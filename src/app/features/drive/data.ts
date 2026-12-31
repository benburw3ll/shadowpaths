// What the drive-time screens read, and the run that works drives out. The ask screen uses both.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { DriveBatchAnswer, DriveStatusAnswer } from '../../../shared/contracts/drive.ts'
import { api } from '../../lib/api.ts'

const statusKey = (startPointId: string | undefined) => ['drive', 'status', startPointId] as const

/** How many parking spots in reach of a start point have a drive, and how each is known. */
export function useDriveStatus(startPointId: string | undefined) {
  return useQuery({
    queryKey: statusKey(startPointId),
    queryFn: () => api(DriveStatusAnswer, `/drive/status?${new URLSearchParams({ start: startPointId! })}`),
    enabled: startPointId !== undefined,
  })
}

/** Whether a run would find anything better than what is there. */
export const worthARun = (status: DriveStatusAnswer) => status.todo > 0 || (status.service && status.estimated > 0)

export interface RunProgress {
  done: number
  of: number
}

/**
 * Works out drives a batch at a time until none are left. The service gets one chance to fail:
 * after that the rest of the run is estimates. A spot no road reaches is never done, so a batch
 * that did nothing ends the run too.
 */
export async function workOutDrives(startPointId: string, onProgress: (progress: RunProgress) => void, signal: AbortSignal): Promise<DriveBatchAnswer['service']> {
  let done = 0
  let service: DriveBatchAnswer['service'] = 'up'
  for (;;) {
    const answer: DriveBatchAnswer = await api(DriveBatchAnswer, '/drive/batch', { method: 'POST', body: { start_point_id: startPointId, estimate_only: service !== 'up' }, signal })
    service = answer.service
    done += answer.done
    onProgress({ done, of: done + answer.left })
    if (answer.left === 0 || answer.done === 0) return service
  }
}

interface RunState {
  running: boolean
  /** Null until the first batch has answered, and when no run is on. */
  progress: RunProgress | null
  /** How the last run ended: with the service up, down or off, or stopped by a failure. */
  ended: DriveBatchAnswer['service'] | 'failed' | null
}

export interface DriveRun extends RunState {
  start: () => void
}

const IDLE: RunState = { running: false, progress: null, ended: null }

/** A run for one start point. It stops when the screen goes: every batch it finished is kept. */
export function useDriveRun(startPointId: string | undefined): DriveRun {
  const client = useQueryClient()
  // Kept with the start point it is about: a run for another one says nothing here.
  const [state, setState] = useState<RunState & { about?: string }>(IDLE)
  const current = useRef<AbortController>(null)

  useEffect(
    () => () => {
      current.current?.abort()
      current.current = null
    },
    [startPointId],
  )

  const start = useCallback(() => {
    if (startPointId === undefined || current.current) return
    const run = new AbortController()
    current.current = run
    const say = (now: RunState) => {
      if (!run.signal.aborted) setState({ ...now, about: startPointId })
    }
    say({ running: true, progress: null, ended: null })
    void workOutDrives(startPointId, (progress) => say({ running: true, progress, ended: null }), run.signal)
      .catch(() => 'failed' as const)
      .then(async (ended) => {
        if (run.signal.aborted) return
        await client.invalidateQueries({ queryKey: statusKey(startPointId) })
        if (run.signal.aborted) return
        current.current = null
        say({ running: false, progress: null, ended })
      })
  }, [client, startPointId])

  return { start, ...(state.about === startPointId ? state : IDLE) }
}
