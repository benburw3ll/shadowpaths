// The same proof as tests/node/no-network.test.ts, inside the Workers runtime: the Worker's own
// code shares this isolate, so a seam that reached for a real service in a test fails here too.
import { describe, expect, it } from 'vitest'

describe('the test setup, in the Workers runtime', () => {
  it('fails a call to an outside host', async () => {
    await expect(fetch('https://outside.example/v1/thing')).rejects.toThrow('Tests never reach the network: a test called outside.example.')
  })
})
