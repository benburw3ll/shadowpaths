// `pnpm sp ai-set <key> <value> [--remote]`: the only way a setting under `ai.` changes (hard rule 3;
// docs/adr/0006, decision 5). The API refuses every one of them, so the cap, the reserve, the model
// and the prices move by the owner's hand, on the owner's machine, and by nothing else.
import { type SettingKey, SETTING_KEYS, isAiKey, isSettingKey, settingDef } from '../../src/shared/settings/index.ts'
import { applyWrites } from '../../src/worker/core/writes.ts'
import { loadSetting, settingWrite } from '../../src/worker/lib/settings.ts'
import { CommandError, defineCommand } from '../lib/command.ts'
import { openDatabase } from '../lib/d1.ts'

export const command = defineCommand({
  about: 'Change one setting of the dig, such as its monthly cap. Local, or the live app with --remote.',
  usage: '<ai.key> <value> [--remote]',
  async run(args, io) {
    const remote = args.includes('--remote')
    const [key, text, ...rest] = args.filter((arg) => arg !== '--remote')
    if (key === undefined || !isAiKey(key) || !isSettingKey(key)) throw new CommandError(`Name one of these:\n${aiKeys().join('\n')}`)
    if (text === undefined || rest.length > 0) throw new CommandError('Give one value after the key. Put quotes round a value that has spaces.')
    const value = settingDef(key).schema.safeParse(read(text))
    if (!value.success) throw new CommandError(`${key} can not be that. ${value.error.issues.map((issue) => issue.message).join('. ')}.`)

    const db = await openDatabase(io, { remote })
    try {
      const before = await loadSetting(db, key)
      await applyWrites(db, [settingWrite(key, value.data as never, new Date().toISOString())])
      const now = await loadSetting(db, key)
      io.out(`${key} was ${show(before)} and is now ${show(now)}, in the ${db.where} database.`)
    } finally {
      await db.close()
    }
  },
})

const aiKeys = (): string[] => SETTING_KEYS.filter(isAiKey).map((key: SettingKey) => `  ${key.padEnd(24)}  ${settingDef(key).about}`)

/** A number, a list or an object is given as JSON. Anything else is a word. */
function read(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

const show = (value: unknown): string => (value === undefined ? 'not set' : typeof value === 'string' ? value : JSON.stringify(value))
