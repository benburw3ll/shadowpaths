import { EventEmitter } from 'node:events'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { askOn } from './ask.ts'
import { findPnpm } from './run.ts'

/** A terminal somebody types at. */
function terminal(isTTY = true) {
  const input = Object.assign(new EventEmitter(), { isTTY, raw: false, setRawMode: (on: boolean) => ((input.raw = on), input), resume: () => input, pause: () => input })
  let shown = ''
  const ask = askOn(input as unknown as Parameters<typeof askOn>[0], (text) => (shown += text))
  return { ask, input, type: (keys: string) => input.emit('data', Buffer.from(keys)), shown: () => shown }
}

describe('a question at the terminal', () => {
  it('shows nothing of a hidden answer, typed or pasted, and takes back a wrong key', async () => {
    const { ask, input, type, shown } = terminal()
    const answer = ask('Secret: ', { hidden: true })
    expect(input.raw).toBe(true)
    type('abx')
    type('\u007f')
    type('\u001b[200~cd\u001b[201~\r')
    expect(await answer).toBe('abcd')
    expect(shown()).toBe('Secret: \n')
    expect(input.raw).toBe(false)
  })

  it('stops on Ctrl+C, and never reads an answer from a pipe', async () => {
    const { ask, input, type } = terminal()
    const answer = ask('Name: ')
    type('ab\u0003')
    await expect(answer).rejects.toThrow('Stopped')
    expect(input.raw).toBe(false)
    await expect(terminal(false).ask('Name: ')).rejects.toThrow('in a terminal')
  })
})

describe('finding pnpm', () => {
  it('looks where npm puts it when it is not on the path', () => {
    const there = join('apps', 'npm', 'node_modules', 'pnpm', 'bin', 'pnpm.mjs')
    expect(findPnpm({ PATH: '', APPDATA: 'apps' }, (path) => path === there)).toMatchObject({ file: process.execPath, first: [there] })
    expect(findPnpm({ PATH: '', npm_execpath: join('x', 'npm-cli.js') }, () => true)).toBeNull()
  })
})
