// `pnpm sp export`: a sealed copy of the whole hosted database, in the private folder (docs/adr/0002,
// decision 7). It holds everything private, so it is made by hand, seldom, and never left in plain
// text. Nothing sends it anywhere.
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { CommandError, type CommandIo, defineCommand } from '../lib/command.ts'
import { devHome } from '../lib/d1.ts'
import { readDeployment, toolConfig } from '../lib/deployment.ts'
import { plainReason } from '../lib/hosted-d1.ts'
import { openWorkDir, pathInside, privateDir } from '../lib/private-dir.ts'
import { askNewPassphrase, seal, unseal } from '../lib/seal.ts'

export const command = defineCommand({
  about: 'Seal a copy of the hosted database into the private folder. With --local, of the local one.',
  usage: '[--local] [<file name>]',
  async run(args, io) {
    const local = args.includes('--local')
    const names = args.filter((arg) => arg !== '--local')
    if (names.length > 1 || names[0]?.startsWith('-')) throw new CommandError('export takes --local and one file name. The passphrase is typed at the prompt, never as an argument.')

    const dir = await privateDir(io)
    const file = pathInside(dir, names[0] ?? `export-${new Date().toISOString().replace(/\.\d+Z$/, 'Z').replaceAll(':', '')}.sealed`)
    if (existsSync(file)) throw new CommandError('There is a file of that name in the private folder already. Give another name.')
    const deployment = local ? undefined : readDeployment(dir)
    // Asked before anything is exported, so the plain copy is there for as short a time as it can be.
    const passphrase = await askNewPassphrase(io)

    const work = openWorkDir(dir)
    try {
      const config = join(work.path, 'wrangler.json')
      writeFileSync(config, toolConfig(deployment))
      if (local) copyLocalState(io, work.path)
      const plainFile = join(work.path, 'plain.sql')
      const run = await io.run('wrangler', ['d1', 'export', 'DB', local ? '--local' : '--remote', '--skip-confirmation', '--output', plainFile, '--config', config])
      if (run.code !== 0 || !existsSync(plainFile)) throw new CommandError(`The database was not exported. ${plainReason(`${run.stdout}\n${run.stderr}`)}`)
      const plain = readFileSync(plainFile)
      if (!plain.includes('CREATE TABLE')) throw new CommandError('The export came back empty. Nothing was kept.')
      const sealed = seal(plain, passphrase)
      // A copy that does not open is worse than none, so it is opened once before the plain one goes.
      if (!unseal(sealed, passphrase).equals(plain)) throw new CommandError('The sealed copy did not open. Nothing was kept.')
      writeFileSync(file, sealed, { flag: 'wx' })
    } finally {
      // It takes the plain copy with it, and fails loudly if it can't.
      work.close()
    }
    io.out(`Sealed into the private folder: ${file.slice(dir.length + 1)}`)
    io.out('Try it now and then with: node cli/index.ts restore-local <file name>')
  },
})

/** wrangler exports a local database only from a state folder beside its config, so it gets a copy there. */
function copyLocalState(io: CommandIo, work: string): void {
  const state = join(devHome(io), 'v3', 'd1')
  if (!existsSync(state)) throw new CommandError('There is no local database yet. Run `pnpm db:migrate:local` first.')
  const beside = join(work, '.wrangler', 'state', 'v3', 'd1')
  mkdirSync(beside, { recursive: true })
  cpSync(state, beside, { recursive: true })
}
