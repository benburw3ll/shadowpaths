// Settings under `ai.`. Owned by the dig's lane after wave 1. `docs/adr/0006-the-dig.md`.
//
// No route in the API changes an `ai.` setting (hard rule 3): `PUT /api/v1/settings/:key` refuses
// every key that starts with `ai.`, and only a command on the owner's machine writes one.
import { z } from 'zod'
import { AiMode } from '../contracts/core.ts'
import { defineSettings, setting, settingWithoutDefault } from './define.ts'

/**
 * What one model costs, in dollars for a million tokens, and a search in dollars for a thousand. A
 * price of nothing is refused: it would settle every request at nothing, and the cap would never fill.
 */
export const ModelPrice = z.object({
  input_per_mtok_usd: z.number().positive(),
  output_per_mtok_usd: z.number().positive(),
  cache_read_per_mtok_usd: z.number().min(0).optional(),
  cache_write_per_mtok_usd: z.number().min(0).optional(),
  web_search_per_1000_usd: z.number().positive(),
})
export type ModelPrice = z.infer<typeof ModelPrice>

/** The prices, with the day they were read. A model with no row here is never called. */
export const AiPrices = z.object({
  read_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  models: z.record(z.string(), ModelPrice),
})
export type AiPrices = z.infer<typeof AiPrices>

const usd = z.number().min(0).max(1000)

export const aiSettings = defineSettings('ai', {
  // No default in code: the first migration seeds the row at 20, and without a readable row above
  // zero every dig is refused. Never raise it without the owner's OK.
  'ai.monthly_cap_usd': settingWithoutDefault(usd, 'The hard cap on model spend in a calendar month (UTC), in dollars.'),
  // No default either: a dig is refused while the provider's own limit is not recorded.
  'ai.provider_limit_usd': settingWithoutDefault(usd, "The monthly spend limit the owner set at the provider for this app's workspace."),
  'ai.dig_reserve_usd': setting(usd, 5, 'What one whole dig may cost. A dig starts only when this still fits under the cap.'),
  'ai.dig_mode': setting(AiMode, 'direct', 'How a dig calls the model: answered in minutes, or through the batch interface.'),
  'ai.dig_model': setting(z.string().min(1).max(100), 'claude-opus-5-6', "The model's id."),
  'ai.dig_effort': setting(z.enum(['low', 'medium', 'high']), 'medium', 'The effort the request asks for.'),
  'ai.dig_max_searches': setting(z.number().int().min(0).max(20), 6, 'The ceiling on web searches in one dig.'),
  'ai.dig_max_fetches': setting(z.number().int().min(0).max(20), 6, 'The ceiling on pages fetched in one dig.'),
  // Past 12 a dig could make more than the 50 outside calls the free plan gives it.
  'ai.dig_max_finds': setting(z.number().int().min(1).max(12), 8, 'The most finds one dig may return.'),
  'ai.dig_max_continues': setting(z.number().int().min(0).max(5), 2, 'How many times a paused turn is continued.'),
  'ai.dig_timeout_min': setting(z.number().int().min(1).max(120), 15, 'A dig not finished in this many minutes is marked failed.'),
  'ai.dig_region_grid_deg': setting(z.number().min(0.1).max(2), 0.5, "The rough region's edges are pushed outward to the next multiple of this many degrees."),
  // Sites whose terms ban automated reading, or whose terms have not been read (ADR 0004). Bare
  // domains only; the list goes on both research tools.
  'ai.dig_blocked_domains': setting(
    z.array(z.string().regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/)).max(100),
    ['atlasobscura.com', 'roadsideamerica.com', 'alltrails.com', 'geocaching.com', 'waymarking.com', 'traillink.com', 'abandonedrails.com', 'onlyinyourstate.com'],
    'Sites a dig may not read.',
  ),
  // From https://platform.claude.com/docs/en/about-claude/pricing. Nothing here asks for a cache, so
  // none should be written; if one is, the dearer of its two prices ($5 and $8) counts.
  'ai.prices': setting(
    AiPrices,
    {
      read_on: '2026-12-31',
      models: {
        'claude-opus-5-6': { input_per_mtok_usd: 4, output_per_mtok_usd: 20, cache_read_per_mtok_usd: 0.2, cache_write_per_mtok_usd: 8, web_search_per_1000_usd: 10 },
      },
    },
    'What each model costs, and the day the price list was read.',
  ),
})
