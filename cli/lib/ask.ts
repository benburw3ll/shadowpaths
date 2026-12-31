// Asks the person at the terminal a question. A hidden answer is not shown as it is typed, and no
// answer is ever taken from an argument or a pipe. FROZEN after wave 1.
import type { ReadStream } from 'node:tty'

export interface AskOptions {
  /** Shows nothing as it is typed: for a secret or a passphrase. */
  hidden?: boolean
}

export type Ask = (question: string, options?: AskOptions) => Promise<string>

export class NoTerminal extends Error {}
export class Stopped extends Error {}

type Input = Pick<ReadStream, 'isTTY' | 'setRawMode' | 'on' | 'off' | 'resume' | 'pause'>

/** Reads one line, key by key, so that what is shown is up to us. */
export function askOn(input: Input, show: (text: string) => void): Ask {
  return (question, { hidden = false } = {}) =>
    new Promise((resolve, reject) => {
      if (!input.isTTY) {
        reject(new NoTerminal('This asks a question, so run it yourself in a terminal.'))
        return
      }
      let typed = ''
      const finish = (end: () => void) => {
        input.off('data', onData)
        input.setRawMode(false)
        input.pause()
        show('\n')
        end()
      }
      const onData = (chunk: Buffer | string) => {
        // The keys that move the cursor arrive as a code of several characters: they are left out.
        // eslint-disable-next-line no-control-regex -- a terminal's own codes
        for (const key of String(chunk).replace(/\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b[@-Z\\-_]/g, '')) {
          if (key === '\r' || key === '\n') return finish(() => resolve(typed.trim()))
          if (key === '\u0003' || key === '\u0004') return finish(() => reject(new Stopped('Stopped.')))
          if (key === '\u007f' || key === '\b') {
            if (typed !== '' && !hidden) show('\b \b')
            typed = [...typed].slice(0, -1).join('')
          } else if (key >= ' ') {
            typed += key
            if (!hidden) show(key)
          }
        }
      }
      show(question)
      input.setRawMode(true)
      input.on('data', onData)
      input.resume()
    })
}
