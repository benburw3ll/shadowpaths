// The dig's job (docs/adr/0006, decision 9). A stub until the dig is built: it does nothing and
// ends. `wrangler.jsonc` already binds it as DIG_WORKFLOW, and `src/worker/index.ts` exports it.
import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from 'cloudflare:workers'
import type { Env } from '../../env.ts'

/** What a run is started with: the id of the `digs` row it works on. */
export interface DigParams {
  digId: string
}

export class DigWorkflow extends WorkflowEntrypoint<Env, DigParams> {
  override async run(_event: Readonly<WorkflowEvent<DigParams>>, _step: WorkflowStep): Promise<void> {
    // Nothing is built here yet. Only POST /api/v1/digs may start a run, and it does not exist.
  }
}
