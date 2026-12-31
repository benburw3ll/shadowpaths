// The Worker's config holds names and flags only, and leaves no second door open
// (docs/adr/0001, decisions 3, 6, 12 and 18).
import { describe, expect, it } from 'vitest'
import { parseJsonc, readRepoFile } from './repo.ts'

const text = readRepoFile('wrangler.jsonc')
interface WranglerConfig {
  assets: { binding: string; run_worker_first: boolean; not_found_handling: string }
  preview_urls: boolean
  triggers?: unknown
  observability: unknown
  d1_databases: unknown[]
  workflows: unknown[]
}

const config = parseJsonc(text) as WranglerConfig

/** Every key and every string value in the config, however deep. */
function walk(value: unknown, visit: (key: string | undefined, value: unknown) => void, key?: string): void {
  visit(key, value)
  if (Array.isArray(value)) for (const item of value) walk(item, visit)
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) walk(v, visit, k)
}

describe('docs/deploy.md', () => {
  it("holds no deployment value: no id, no address of the app or the team, no one's sign-in", () => {
    const doc = readRepoFile('docs/deploy.md')
    expect(doc.match(/[0-9a-f]{32}|[0-9a-f]{8}(-[0-9a-f]{4}){3}|[\w-]+\.workers\.dev|[\w-]+\.cloudflareaccess\.com|[\w.+-]+@[\w-]+\.\w+/gi)).toBeNull()
  })
})

describe('wrangler.jsonc', () => {
  it('runs the Worker before any file, and answers an unknown path with the app', () => {
    expect(config.assets.run_worker_first).toBe(true)
    expect(config.assets.not_found_handling).toBe('single-page-application')
    expect(config.assets.binding).toBe('ASSETS')
  })

  it('keeps version addresses off', () => {
    expect(config.preview_urls).toBe(false)
  })

  it('keeps the log lines of the Worker and none of the host for each request', () => {
    expect(config.observability).toEqual({ enabled: true, logs: { enabled: true, invocation_logs: false } })
  })

  it('has no scheduled trigger', () => {
    expect(config.triggers).toBeUndefined()
    expect(text).not.toMatch(/"crons"/)
  })

  it('binds the one database and the dig, by name only', () => {
    expect(config.d1_databases).toEqual([{ binding: 'DB', database_name: 'shadowpaths', migrations_dir: 'migrations' }])
    expect(config.workflows).toEqual([{ name: 'shadowpaths-dig', binding: 'DIG_WORKFLOW', class_name: 'DigWorkflow' }])
  })

  it('holds no account id, no database id and no host name', () => {
    const forbiddenKeys = ['account_id', 'database_id', 'preview_database_id', 'routes', 'route', 'zone_id', 'zone_name', 'vars', 'env', 'custom_domain', 'pattern']
    const found: string[] = []
    walk(config, (key, value) => {
      if (key && forbiddenKeys.includes(key)) found.push(`the key "${key}"`)
      if (typeof value !== 'string') return
      // An id of the host: 32 hex characters, or a UUID.
      if (/^[0-9a-f]{32}$/i.test(value) || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) found.push(`an id under "${key}"`)
      // A host name: something with a dot that ends like a domain. Paths in the repo are fine.
      if (/^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)*\.(com|net|org|dev|app|io|workers\.dev|cloudflareaccess\.com)(\/|$)/i.test(value)) found.push(`a host name under "${key}"`)
    })
    expect(found).toEqual([])
  })
})
