// The built Worker calls the outside services, never their fakes (src/worker/seams/real.ts): the
// build writes the answer in, so the switch that development uses is not there to be read.
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { expect, it } from 'vitest'

it('holds no switch to the fakes', () => {
  const code = readFileSync(join(resolve(import.meta.dirname, '..', '..'), 'dist', 'shadowpaths', 'index.js'), 'utf8')
  expect(code).toContain('geocoding.geo.census.gov')
  expect(code).not.toContain('env.REAL_SERVICES')
  expect(code).not.toContain('req_fake')
})
