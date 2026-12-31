// `pnpm sp seed-terms <path>`: adds every name in a seed file to the list of place names the hooks
// refuse (docs/adr/0002, decision 5). The list is place-terms.txt in the private folder, one term a
// line. It prints counts, never a name.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { CommandError, REPO_ROOT, defineCommand } from '../lib/command.ts'
import { pathInside, privateDir } from '../lib/private-dir.ts'

/** What this uses of scripts/lib/place-terms.mjs, so both ends fold a name the same way. */
interface PlaceTerms {
  TERMS_FILE: string
  foldText: (text: string) => string
  parseTerms: (text: string) => { folded: string }[]
}

export const command = defineCommand({
  about: 'Add the names in a seed file to the private list of place names the hooks refuse.',
  usage: '<path>',
  async run(args, io) {
    const [path, ...rest] = args
    if (path?.startsWith('--') || rest.length > 0) throw new CommandError('seed-terms takes one path. Put quotes round a path with a space in it.')
    const { namesIn, readSeedFile, seedPath } = await import('../seed/read.ts')
    const names = namesIn(readSeedFile(await seedPath(io, path)))
    const { pathToFileURL } = await import('node:url')
    const { TERMS_FILE, foldText, parseTerms } = (await import(/* @vite-ignore */ pathToFileURL(`${REPO_ROOT}/scripts/lib/place-terms.mjs`).href)) as PlaceTerms

    const file = pathInside(await privateDir(io), TERMS_FILE)
    const list = existsSync(file) ? readFileSync(file, 'utf8') : ''
    const known = new Set(parseTerms(list).map((term) => term.folded))
    const terms: string[] = []
    let already = 0
    for (const name of names) {
      const folded = foldText(name)
      // A name of marks alone can't be looked for.
      if (folded.trim() === '') continue
      if (known.has(folded)) {
        already++
        continue
      }
      known.add(folded)
      // A line that starts with # is a comment in the list. Punctuation counts for nothing in a match.
      terms.push(name.replace(/^[#\s]+/, ''))
    }
    // Added at the end: what is in the list already keeps its line number, which is how a hit is named.
    if (terms.length > 0) writeFileSync(file, `${list}${list === '' || list.endsWith('\n') ? '' : '\n'}${terms.join('\n')}\n`)

    io.out(`${terms.length} names added to the list of place names, ${already} there already.`)
    const single = terms.filter((term) => !foldText(term).trim().includes(' ')).length
    if (single > 0) io.out(`${single} of those added are a single word, which is refused wherever it stands in a commit. If one gets in the way, take its line out of ${TERMS_FILE}.`)
  },
})
