// Seals a file with a passphrase and opens it again (docs/adr/0002, decision 7): the key comes from
// the passphrase by scrypt, and AES-256-GCM both hides the bytes and shows any change to them. Both
// are Node's own. FROZEN after wave 1.
//
// A sealed file: the mark, scrypt's cost, a salt, a nonce, GCM's tag, then the sealed bytes. The
// mark and the cost are covered by the tag too.
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto'
import { CommandError, type CommandIo } from './command.ts'

const MARK = Buffer.from('SPSEAL1\n')
/** scrypt's cost: 2 to this power, about 128 MB and under a second for each guess. */
const COST = 17
const [SALT, NONCE, TAG] = [16, 12, 16]
const HEAD = MARK.length + 1

/** The fewest characters a passphrase may have. */
export const LEAST_PASSPHRASE = 12

function keyFrom(passphrase: string, salt: Buffer, cost: number): Buffer {
  return scryptSync(passphrase.normalize('NFC'), salt, 32, { N: 2 ** cost, r: 8, p: 1, maxmem: 256 * 2 ** cost * 8 })
}

export function seal(plain: Buffer, passphrase: string): Buffer {
  const head = Buffer.concat([MARK, Buffer.from([COST])])
  const salt = randomBytes(SALT)
  const nonce = randomBytes(NONCE)
  const cipher = createCipheriv('aes-256-gcm', keyFrom(passphrase, salt, COST), nonce).setAAD(head)
  const sealed = Buffer.concat([cipher.update(plain), cipher.final()])
  return Buffer.concat([head, salt, nonce, cipher.getAuthTag(), sealed])
}

/** The plain bytes. A wrong passphrase and a damaged file look the same, and both fail. */
export function unseal(file: Buffer, passphrase: string): Buffer {
  const cost = file[MARK.length]
  if (file.length < HEAD + SALT + NONCE + TAG || !file.subarray(0, MARK.length).equals(MARK) || cost === undefined || cost < 14 || cost > 20) {
    throw new CommandError('That is not a file made by `export`.')
  }
  let at = HEAD
  const take = (length: number) => file.subarray(at, (at += length))
  const [salt, nonce, tag] = [take(SALT), take(NONCE), take(TAG)]
  const decipher = createDecipheriv('aes-256-gcm', keyFrom(passphrase, salt, cost), nonce, { authTagLength: TAG }).setAAD(file.subarray(0, HEAD)).setAuthTag(tag)
  try {
    return Buffer.concat([decipher.update(file.subarray(at)), decipher.final()])
  } catch {
    throw new CommandError('The file did not open. The passphrase is wrong, or the file is damaged.')
  }
}

/** Asks for a new passphrase, twice. It is typed at the prompt and is stored nowhere. */
export async function askNewPassphrase(io: CommandIo): Promise<string> {
  const first = await io.ask(`A passphrase for this export (at least ${LEAST_PASSPHRASE} characters; if it is lost, so is the export): `, { hidden: true })
  if (first.length < LEAST_PASSPHRASE) throw new CommandError(`That passphrase is too short. Use at least ${LEAST_PASSPHRASE} characters.`)
  if ((await io.ask('The same passphrase again: ', { hidden: true })) !== first) throw new CommandError('The two passphrases differ. Nothing was exported.')
  return first
}
