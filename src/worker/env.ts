// What the Worker is handed by the runtime. FROZEN after wave 1: `wrangler.jsonc` declares the
// bindings and no lane edits it.

/**
 * The bindings of `wrangler.jsonc` and the secrets, by name. A secret is placed by the owner with
 * `pnpm sp secret <NAME>` and is never in a tracked file, a log line or an error. Each is optional
 * here because a Worker can be deployed before its secrets: code that needs one refuses without it.
 */
export interface Env {
  /** The one D1 database. Its shape changes only by a numbered file in `migrations/`. */
  DB: D1Database
  /** The built static files of the app. */
  ASSETS: Fetcher
  /** The dig's job. Only `POST /api/v1/digs` starts one. */
  DIG_WORKFLOW: Workflow

  /** Cloudflare Access: the team's domain, the application's audience tag and the owner's sign-in. */
  ACCESS_TEAM_DOMAIN?: string
  ACCESS_AUD?: string
  OWNER_EMAIL?: string
  /** The drive-time service's key. Without it every drive time is a marked estimate. */
  ORS_API_KEY?: string
  /** The model provider's key. Only the dig's model module reads it. */
  MODEL_API_KEY?: string
  /**
   * Local development only (`.dev.vars`): a comma-separated list of outside services to call for
   * real in place of their fakes, from `map`, `address`, `drive` and `model`.
   */
  REAL_SERVICES?: string
}

/** The types Hono carries through the chain. */
export interface AppEnv {
  Bindings: Env
}
