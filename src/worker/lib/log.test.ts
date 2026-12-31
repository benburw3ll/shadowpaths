import { afterEach, describe, expect, it, vi } from 'vitest'
import { logLine, safeLogValue } from './log.ts'

describe('logLine', () => {
  afterEach(() => vi.restoreAllMocks())

  it('keeps ids, counts, times and short codes', () => {
    const written = vi.spyOn(console, 'log').mockImplementation(() => {})
    logLine('pull_done', { pull_id: '0198c2f0-7b1e-7c3a-9d2e-4f5a6b7c8d9e', rows: 42, ms: 12.5, ok: true, reason: 'not_found' })
    const line = JSON.parse(written.mock.calls[0]![0] as string)
    expect(line).toMatchObject({ event: 'pull_done', pull_id: '0198c2f0-7b1e-7c3a-9d2e-4f5a6b7c8d9e', rows: 42, ms: 12.5, ok: true, reason: 'not_found' })
    expect(line.at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  })

  it('withholds anything that reads like words, and anything under a private key', () => {
    expect(safeLogValue('detail', '1 Example Street, Sampletown')).toBe('[withheld]')
    expect(safeLogValue('detail', 'two words')).toBe('[withheld]')
    expect(safeLogValue('address', 'short')).toBe('[withheld]')
    expect(safeLogValue('start_lat', 30.5)).toBe('[withheld]')
    expect(safeLogValue('owner_email', 'x')).toBe('[withheld]')
    expect(safeLogValue('place_name', 'Mill')).toBe('[withheld]')
    expect(safeLogValue('api_key', 'abc')).toBe('[withheld]')
    expect(safeLogValue('count', Number.NaN)).toBeNull()
  })
})
