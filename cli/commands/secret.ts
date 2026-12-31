// `pnpm sp secret <NAME>`: places one Worker secret (docs/adr/0002, decision 8). The value is typed
// at the prompt.
import { CommandError, defineCommand } from '../lib/command.ts'
import { readDeployment } from '../lib/deployment.ts'
import { privateDir } from '../lib/private-dir.ts'
import { SECRETS, isSecretName, placeSecret } from '../lib/secrets.ts'

export const command = defineCommand({
  about: 'Place one Worker secret. It asks for the value and never shows it.',
  usage: `<${Object.keys(SECRETS).join(' | ')}>`,
  async run(args, io) {
    const [name, ...rest] = args
    // What was typed is not repeated: it may be the secret itself.
    if (rest.length > 0) throw new CommandError('Give the name alone. The value is typed at the prompt, never as an argument. If you typed a real one just now, replace it.')
    if (name === undefined || !isSecretName(name)) throw new CommandError(`Name one of these: ${Object.keys(SECRETS).join(', ')}.`)
    const dir = await privateDir(io)
    await placeSecret(io, dir, readDeployment(dir), name)
  },
})
