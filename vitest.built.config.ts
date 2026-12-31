// The tests of the built Worker (`pnpm test:built`). They read dist/, so they run after `pnpm build`
// and not with the rest.
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    name: 'built',
    environment: 'node',
    include: ['tests/built/**/*.test.ts'],
    setupFiles: ['./tests/setup/no-network.ts'],
  },
})
