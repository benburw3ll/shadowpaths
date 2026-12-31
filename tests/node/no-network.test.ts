// The setup of every Vitest project refuses a call to any outside host. The same proof runs in
// the Workers runtime (tests/worker/no-network.test.ts) and in the app's page (src/app/lib/).
import { describe, expect, it } from 'vitest'

describe('the test setup', () => {
  it('fails a call to an outside host, and names the host alone', async () => {
    await expect(fetch('https://outside.example/v1/thing?q=what-was-typed')).rejects.toThrow('Tests never reach the network: a test called outside.example.')
  })

  it('fails a call made with a Request or a URL too', async () => {
    await expect(fetch(new URL('https://outside.example/'))).rejects.toThrow(/never reach the network/)
    await expect(fetch(new Request('https://outside.example/'))).rejects.toThrow(/never reach the network/)
  })
})
