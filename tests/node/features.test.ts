// Every feature has its four files and is listed once in each `features/index.ts`, so a builder
// fills in its own feature and never edits a shared file.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { FEATURE_NAMES } from '../../src/shared/features.ts'
import { REPO_ROOT, readRepoFile } from './repo.ts'

const count = (text: string, part: string) => text.split(part).length - 1

describe('the eleven features', () => {
  it.each(FEATURE_NAMES)('%s has its four files', (name) => {
    for (const file of [`src/worker/features/${name}/routes.ts`, `src/app/features/${name}/index.ts`, `src/app/features/${name}/copy.ts`, `src/shared/contracts/${name}.ts`]) {
      expect(existsSync(join(REPO_ROOT, file)), file).toBe(true)
    }
  })

  it.each(FEATURE_NAMES)("%s is listed once in the API's index and once in the app's", (name) => {
    expect(count(readRepoFile('src/worker/features/index.ts'), `from './${name}/routes.ts'`)).toBe(1)
    expect(count(readRepoFile('src/app/features/index.ts'), `from './${name}/index.ts'`)).toBe(1)
  })

  it('names each feature once', () => {
    expect(new Set(FEATURE_NAMES).size).toBe(FEATURE_NAMES.length)
    expect(FEATURE_NAMES).toHaveLength(11)
  })
})
