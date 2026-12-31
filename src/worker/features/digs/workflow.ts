// The dig's job on Cloudflare (docs/adr/0006, decision 9). `wrangler.jsonc` binds it as
// DIG_WORKFLOW and `src/worker/index.ts` exports it. Only POST /api/v1/digs starts one, and nothing
// runs it on a schedule. What it does is in job.ts.
import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from 'cloudflare:workers'
import type { Env } from '../../env.ts'
import { type Steps, runDig } from './job.ts'

/** What a run is started with: the id of the `digs` row it works on. */
export interface DigParams {
  digId: string
}

export class DigWorkflow extends WorkflowEntrypoint<Env, DigParams> {
  override async run(event: Readonly<WorkflowEvent<DigParams>>, step: WorkflowStep): Promise<void> {
    // A step's answer is plain data, which is what Cloudflare can keep. Its types can't be told so
    // for a type that is only named, hence the one cast.
    await runDig(this.env, event.payload.digId, step as unknown as Steps)
  }
}
