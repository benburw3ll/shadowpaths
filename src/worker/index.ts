// The Worker's entry. FROZEN after wave 1.
//
// One Worker serves the app's files and its API (docs/adr/0001). Nothing runs on a schedule, so
// there is a `fetch` handler and no other.
import { createApp } from './app.ts'
import type { Env } from './env.ts'

export { DigWorkflow } from './features/digs/workflow.ts'

const app = createApp()

export default {
  fetch: (request, env, ctx) => app.fetch(request, env, ctx),
} satisfies ExportedHandler<Env>
