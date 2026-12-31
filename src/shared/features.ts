// The eleven features, by name. FROZEN after wave 1.
//
// A feature is one folder on each side: `src/worker/features/<name>/` (its API, mounted at
// `/api/v1/<name>`), `src/app/features/<name>/` (its screens and words) and
// `src/shared/contracts/<name>.ts` (the shapes both sides share). Both `features/index.ts` files
// list every name below exactly once, so a builder fills in its own feature's files and never
// edits a shared one.

export const FEATURE_NAMES = ['start', 'settings', 'walks', 'seed', 'places', 'check', 'sources', 'drive', 'ask', 'digs', 'taste'] as const

export type FeatureName = (typeof FEATURE_NAMES)[number]

/** Where the API lives. A change that breaks a caller gets a new version, not an edit. */
export const API_BASE = '/api/v1'
