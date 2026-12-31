// A feature appears by its own `feature` alone: this hands the shell one more feature than it has,
// and no shared file changes.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { defineFeature } from './feature.ts'
import { FEATURES } from './features/index.ts'
import { api } from './lib/api.ts'
import { buildRoutes } from './router.tsx'

const throwaway = defineFeature({
  name: 'digs',
  routes: [
    { path: '/throwaway', Component: () => <h1>A screen of its own</h1> },
    { path: '/throwaway/one-job', Component: () => <h1>One job</h1>, handle: { focus: true } },
  ],
  settingsSections: [{ id: 'throwaway', title: 'Throwaway section', order: 1, Component: () => <p>Its own words</p> }],
  links: [{ to: '/throwaway', label: 'Throwaway link', about: 'Where it goes' }],
})

/** With no answer from the app nobody can say whether there is a Home, and every screen opens. */
function open(path: string, answer: () => Promise<Response> = () => Promise.reject(new TypeError('Failed to fetch'))) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(answer)
  const router = createMemoryRouter(buildRoutes([...FEATURES, throwaway]), { initialEntries: [path] })
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

describe('the shell', () => {
  afterEach(() => vi.restoreAllMocks())

  it("shows a new feature's screen, its settings section and its link", async () => {
    open('/settings')
    expect(await screen.findByRole('heading', { name: 'Throwaway section' })).toBeTruthy()
    expect(screen.getByText('Its own words')).toBeTruthy()
    await userEvent.click(screen.getByRole('link', { name: /Throwaway link/ }))
    expect(await screen.findByRole('heading', { name: 'A screen of its own' })).toBeTruthy()
    expect(screen.getByRole('navigation')).toBeTruthy()
  })

  it('shows Set Home in place of any screen while there is no Home', async () => {
    open('/throwaway', () => Promise.resolve(Response.json({ home: null, others: [] })))
    expect(await screen.findByRole('heading', { name: 'Where is Home?' })).toBeTruthy()
    expect(screen.queryByRole('navigation')).toBeNull()
    expect(screen.queryByRole('heading', { name: 'A screen of its own' })).toBeNull()
  })

  it('hides the tabs on a screen that is one job', async () => {
    open('/throwaway/one-job')
    expect(await screen.findByRole('heading', { name: 'One job' })).toBeTruthy()
    expect(screen.queryByRole('navigation')).toBeNull()
  })

  it('says so when a path is not the app', async () => {
    open('/no-such-page')
    expect(await screen.findByRole('heading', { name: 'Nothing here' })).toBeTruthy()
  })

  it('asks for the sign-in over the screen, and leaves the screen as it was', async () => {
    open('/throwaway')
    await screen.findByRole('heading', { name: 'A screen of its own' })
    vi.mocked(globalThis.fetch).mockResolvedValue(new Response(null, { status: 403 }))
    await act(() => api(z.unknown(), '/anything').catch(() => undefined))
    expect(await screen.findByRole('button', { name: 'Sign in again' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'A screen of its own', hidden: true })).toBeTruthy()
  })
})
