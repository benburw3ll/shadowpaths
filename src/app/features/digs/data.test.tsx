import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import type { Dig } from '../../../shared/contracts/digs.ts'
import { ASK_EVERY_MS, useDig } from './data.ts'

const ID = '01930000-0009-7000-8000-000000000001'
const RUNNING: Dig = { id: ID, ask_id: null, status: 'running', failure: null, created_at: '2026-12-31T12:00:00.000Z', finished_at: null, cost_micro_usd: 0, checked: [], candidates: [], known: 0, dropped: [], fits: false }

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('asks how a dig is going every 5 seconds while it runs, and no more once it has ended', async () => {
  expect(ASK_EVERY_MS).toBe(5000)
  vi.useFakeTimers()
  let dig = RUNNING
  const asked = vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(Response.json({ dig })))
  const client = new QueryClient()
  const { result } = renderHook(() => useDig(ID), { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> })
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

  await pass(100)
  expect(result.current.data?.dig?.status).toBe('running')
  expect(asked).toHaveBeenCalledTimes(1)
  await pass(4800)
  expect(asked).toHaveBeenCalledTimes(1)
  await pass(200)
  expect(asked).toHaveBeenCalledTimes(2)

  dig = { ...RUNNING, status: 'done', finished_at: '2026-12-31T12:04:00.000Z' }
  await pass(5000)
  expect(asked).toHaveBeenCalledTimes(3)
  expect(result.current.data?.dig?.status).toBe('done')
  await pass(60_000)
  expect(asked).toHaveBeenCalledTimes(3)
})
