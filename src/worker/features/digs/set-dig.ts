// What a dig brings back in `pnpm dev` and in tests: the set dig of fixtures/digs. A build holds
// none of it (docs/adr/0006, decision 5: only the provider's client answers there).
import { SET_DIG_READ, setAssessments, setDigFinds } from '../../../../fixtures/digs/index.ts'
import type { Ask } from '../../../shared/contracts/core.ts'
import type { CheckDeps } from './checks.ts'
import type { FakeAnswer } from './model/fake.ts'
import type { ModelRequest } from './model/types.ts'

/** In `pnpm dev`, long enough for the wait to be seen. */
const WAIT_MS = import.meta.env.MODE === 'test' ? 0 : 6000

/** The set dig as the model would answer it, its finds of the first kind that was asked for. */
export async function setDigAnswer(request: ModelRequest): Promise<FakeAnswer> {
  await new Promise((done) => setTimeout(done, WAIT_MS))
  const kind = /kinds of place wanted: ([^,\n]+?)[,.\n]/.exec(request.question)?.[1] ?? ''
  return { json: { finds: setDigFinds(kind) }, read: SET_DIG_READ }
}

/** What the map says of the set dig's finds, each a drive that fits the ask. */
export const setDeps = (ask: Ask): CheckDeps => ({
  assess: (_env, points) => Promise.resolve(setAssessments(points)),
  drive: (_env, _start, points) => Promise.resolve(points.map(({ ref }) => ({ ref, drive_min: ask.drive_min, drive_m: null, method: 'estimate' }))),
  around: () => Promise.resolve([]),
})
