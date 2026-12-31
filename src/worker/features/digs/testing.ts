// What the dig's tests share. For tests only.
import { env, rowsOf } from '../../../../tests/worker/db.ts'
import { SAMPLE_HOME } from '../../../../fixtures/sample-county/index.ts'
import type { Ask, DigStatus } from '../../../shared/contracts/core.ts'
import { newId } from '../../../shared/ids.ts'
import type { SettingKey, SettingValue } from '../../../shared/settings/index.ts'
import { type NewRowOf, type RowOf, applyWrites, insertRow } from '../../core/writes.ts'
import { settingWrite } from '../../lib/settings.ts'
import type { ModelRequest } from './model/types.ts'

export const AT = '2026-12-31T12:00:00.000Z'

/** An ask from the invented Home. */
export const SAMPLE_ASK: Ask = { version: 1, start_point_id: SAMPLE_HOME.id, drive_min: 45, walk_min: 60, tags: ['ruins', 'industrial'], isolated: true }

export async function setSetting<K extends SettingKey>(key: K, value: SettingValue<K>): Promise<void> {
  await applyWrites(env.DB, [settingWrite(key, value, AT)])
}

/** What the owner does once: the provider's limit is recorded, at the cap. */
export const recordProviderLimit = () => setSetting('ai.provider_limit_usd', 20)

/** A row in `digs`, and its id. */
export async function addDig(status: DigStatus = 'done', more: Partial<NewRowOf<'digs'>> = {}): Promise<string> {
  const id = newId()
  await applyWrites(env.DB, [insertRow('digs', { id, ask_json: JSON.stringify(SAMPLE_ASK), region_json: '{}', status, mode: 'direct', model: 'claude-opus-5-6', created_at: AT, ...more })])
  return id
}

/** What a dig has cost already, as a settled row. */
export async function addSpend(digId: string, cost_usd: number, more: Partial<NewRowOf<'ai_ledger'>> = {}): Promise<void> {
  await applyWrites(env.DB, [
    insertRow('ai_ledger', { id: newId(), dig_id: digId, month: '2026-12', model: 'claude-opus-5-6', mode: 'direct', state: 'settled', cost_micro_usd: Math.round(cost_usd * 1_000_000), called_at: AT, ...more }),
  ])
}

export const ledger = () => rowsOf<RowOf<'ai_ledger'>>('SELECT * FROM ai_ledger ORDER BY id')

export const SAMPLE_REQUEST: ModelRequest = {
  model: 'claude-opus-5-6',
  mode: 'direct',
  effort: 'medium',
  max_output_tokens: 16_000,
  instructions: 'Find odd places.',
  question: 'Inside this box.',
  answer_schema: { type: 'object', properties: {}, required: [], additionalProperties: false },
  tools: { max_searches: 6, max_fetches: 6, max_page_tokens: 15_000, blocked_domains: ['blocked.example.com'] },
  paused: [],
}
