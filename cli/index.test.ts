import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { commandNames, main } from './index.ts'
import type { CommandIo } from './lib/command.ts'

function capture(root: string): { io: CommandIo; out: string[]; err: string[] } {
  const out: string[] = []
  const err: string[] = []
  return { io: { out: (line) => out.push(line), err: (line) => err.push(line), root, env: {} }, out, err }
}

describe('pnpm sp', () => {
  let dir: string

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'sp-cli-'))
    writeFileSync(join(dir, 'say-hello.ts'), `export const command = { about: 'Says hello.', usage: '<who>', async run(args, io) { io.out('hello ' + args[0]) } }\n`)
    writeFileSync(join(dir, 'fail.ts'), `export const command = { about: 'Fails.', async run() { return 3 } }\n`)
    writeFileSync(join(dir, 'say-hello.test.ts'), `throw new Error('a test file is not a command')\n`)
    mkdirSync(join(dir, 'lib'))
  })

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  it('lists the commands found in the folder when no name is given', async () => {
    const { io, out } = capture(dir)
    expect(await main([], io, dir)).toBe(0)
    expect(commandNames(dir)).toEqual(['fail', 'say-hello'])
    expect(out.join('\n')).toContain('say-hello  Says hello.')
    expect(out.join('\n')).toContain('pnpm sp say-hello <who>')
    expect(out.join('\n')).toContain('fail       Fails.')
  })

  it('runs a command by its file name and hands it the arguments', async () => {
    const { io, out } = capture(dir)
    expect(await main(['say-hello', 'there'], io, dir)).toBe(0)
    expect(out).toEqual(['hello there'])
  })

  it("answers with the command's own exit code", async () => {
    const { io } = capture(dir)
    expect(await main(['fail'], io, dir)).toBe(3)
  })

  it('refuses a name that is not a command, and a name that is a path', async () => {
    for (const name of ['nope', '../index', 'say-hello.test']) {
      const { io, err } = capture(dir)
      expect(await main([name], io, dir)).toBe(1)
      expect(err[0]).toBe(`There is no command named "${name}".`)
    }
  })

  it('finds the commands of this repo', () => {
    expect(commandNames()).toContain('dev-reset')
  })
})
