// The app's entry: the router, and one place that keeps what the API answered.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'
import './app.css'
import { ApiFailure } from './lib/api.ts'
import { createAppRouter } from './router.tsx'
import { registerServiceWorker } from './sw/register.ts'

const queryClient = new QueryClient({
  defaultOptions: {
    // Asked for even when the browser says it is offline: the request fails at once, and the screen
    // says so. Left to wait, a screen would load for ever, and a save would send itself later on.
    queries: {
      networkMode: 'always',
      refetchOnReconnect: true,
      // Asking again does not fix a refusal, an ended sign-in or no signal.
      retry: (count, error) => !(error instanceof ApiFailure) && count < 2,
      refetchOnWindowFocus: false,
      staleTime: 30_000,
    },
    mutations: { networkMode: 'always', retry: false },
  },
})

registerServiceWorker()

const root = document.getElementById('root')
if (!root) throw new Error('index.html has no #root')

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={createAppRouter()} />
    </QueryClientProvider>
  </StrictMode>,
)
