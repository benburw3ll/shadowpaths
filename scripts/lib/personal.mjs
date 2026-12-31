// Finds personal values in the repo. The owner's details belong in settings, secrets or a data home
// outside the repo, never in it: no text file may name a Windows user folder or the owner, and code
// may not hard-code a time zone outside tests.

const TEXT = /\.(md|txt|ts|tsx|js|mjs|cjs|json|jsonc|yml|yaml|toml|css|html|sh|ps1|rs|py)$/i
const CODE = /\.(ts|tsx|js|mjs|cjs|rs|py|ps1|sh)$/i
const TEST = /(^|\/)(test|tests|e2e|__tests__)\/|\.(test|spec)\.[cm]?[jt]sx?$/
const SKIP = /(^|\/)(LICENSE[^/]*|pnpm-lock\.yaml|package-lock\.json)$/

const USER_PATH = /\b[A-Za-z]:[\\/]{1,2}Users[\\/]{1,2}(?!Public\b)[\w.-]+/i
const TIME_ZONE = /\b(?:Africa|America|Antarctica|Asia|Atlantic|Australia|Europe|Indian|Pacific)\/[A-Z][A-Za-z_]+/

/** The words of a name long enough to search for. */
export function nameWords(name) {
  if (typeof name !== 'string') return []
  return name.split(/\s+/).filter((w) => /^[\p{L}'-]{3,}$/u.test(w))
}

/** The owner's name from profile.local.json's "name" (gitignored), or [] without one. */
export function ownerNameWords(profileJson) {
  if (profileJson === null) return []
  const text = profileJson.charCodeAt(0) === 0xfeff ? profileJson.slice(1) : profileJson
  try {
    return nameWords(JSON.parse(text).name)
  } catch {
    return []
  }
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Findings for one file: { file, line, kind } with kind user-path, time-zone or owner-name. */
export function scanFile(file, text, ownerNames) {
  if (SKIP.test(file) || !TEXT.test(file)) return []
  const timeZones = CODE.test(file) && !TEST.test(file)
  const names = ownerNames.map((n) => new RegExp(`(?<![\\p{L}])${escape(n)}(?![\\p{L}])`, 'iu'))
  const findings = []
  text.split('\n').forEach((content, i) => {
    const found = (kind) => findings.push({ file, line: i + 1, kind })
    if (USER_PATH.test(content)) found('user-path')
    if (timeZones && TIME_ZONE.test(content)) found('time-zone')
    if (names.some((re) => re.test(content))) found('owner-name')
  })
  return findings
}
