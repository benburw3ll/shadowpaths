// Gate step: every coordinate written in the repo sits inside the invented region's box
// (docs/adr/0002, decisions 4 and 6; see lib/fixture-box.mjs). It needs nothing from the owner's
// machine, so it runs in CI too.
import { ALLOW_BOX_MARKER, BOX, scanFileForBox } from './lib/fixture-box.mjs'
import { git, read } from './lib/local.mjs'

const files = (git('ls-files', '-z', '--cached', '--others', '--exclude-standard') ?? '').split('\0').filter(Boolean)
const problems = files.flatMap((f) => {
  const text = read(f)
  return text === null ? [] : scanFileForBox(f, text)
})

if (problems.length > 0) {
  console.error(['Coordinates outside the invented region:', ...problems.map((p) => `  ${p}`)].join('\n'))
  console.error(
    `Fixtures, tests and docs use Sample County only: latitude ${BOX.latMin} to ${BOX.latMax}, longitude ${BOX.lonMin} to ${BOX.lonMax}. ` +
      `A number that is not a place may carry the marker ${ALLOW_BOX_MARKER} on its line.`,
  )
  process.exit(1)
}
console.log(`check-fixtures: ${files.length} files, every coordinate inside the box`)
