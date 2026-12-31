// Tests never reach the network (docs/adr/0005, decision 8). This file is the setup of every
// Vitest project: a call to any host that is not this machine fails at once, with a message that
// says why. Every outside service has a fake behind its seam; hand that in.

const realFetch = globalThis.fetch

type FetchInput = Parameters<typeof fetch>[0]
type FetchInit = Parameters<typeof fetch>[1]

/** Hosts a test may call: this machine, and nothing else. */
function isLocal(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '')
  return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.localhost')
}

function hostOf(input: FetchInput): string | undefined {
  try {
    if (typeof input === 'string') return new URL(input, 'http://localhost').hostname
    if (input instanceof URL) return input.hostname
    return new URL(input.url).hostname
  } catch {
    return undefined
  }
}

globalThis.fetch = function guardedFetch(input: FetchInput, init?: FetchInit): Promise<Response> {
  const host = hostOf(input)
  if (host === undefined || !isLocal(host)) {
    // The host alone: a path or a query can hold what a test typed.
    return Promise.reject(new Error(`Tests never reach the network: a test called ${host ?? 'an address that could not be read'}. Use the fake behind the seam.`))
  }
  return realFetch(input, init)
} as typeof fetch
