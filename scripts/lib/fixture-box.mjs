// The guard for coordinates (docs/adr/0002, decisions 4 and 6). Every fixture, test, screenshot and
// doc uses one invented region, Sample County, which lies in open ocean. A latitude or longitude
// written anywhere in the repo has to fall inside its box, so a real spot can't slip in as an
// example. These are pure functions over text; scripts/check-fixtures.mjs runs them in the gate.

/** Sample County's box. A coordinate on an edge is inside. */
export const BOX = Object.freeze({ latMin: 30, latMax: 31, lonMin: -40, lonMax: -39 })

/**
 * A line that carries this marker is not checked, and neither is a JSON object with the property
 * "box:allow": true. Use it only for a number that is not a place: a limit, a default view of a
 * whole country, the edge of a rough region around the invented county.
 */
export const ALLOW_BOX_MARKER = 'box:allow'

const TEXT = /\.(json|jsonc|geojson|ts|tsx|js|mjs|cjs|md|sql|csv|tsv|txt|yml|yaml|toml|html)$/i
const SKIP = /(^|\/)(pnpm-lock\.yaml|package-lock\.json)$/
const JSON_FILE = /\.(json|geojson)$/i

const LAT_WORDS = new Set(['lat', 'lats', 'latitude', 'minlat', 'maxlat'])
const LON_WORDS = new Set(['lon', 'lons', 'lng', 'longitude', 'minlon', 'maxlon', 'minlng', 'maxlng'])

/** The words of a key: `entrance_lat`, `entranceLat` and `entrance-lat` all give entrance, lat. */
function keyWords(key) {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w.toLowerCase())
}

/** Which axis a key names: 'lat', 'lon' or null. */
export function axisOf(key) {
  const words = keyWords(String(key))
  const lat = words.some((w) => LAT_WORDS.has(w))
  const lon = words.some((w) => LON_WORDS.has(w))
  if (lat === lon) return null
  return lat ? 'lat' : 'lon'
}

export const latInBox = (n) => n >= BOX.latMin && n <= BOX.latMax
export const lonInBox = (n) => n >= BOX.lonMin && n <= BOX.lonMax
const inBox = (axis, n) => (axis === 'lat' ? latInBox(n) : lonInBox(n))
const AXIS_NAME = { lat: 'latitude', lon: 'longitude' }

const isNumber = (v) => typeof v === 'number' && Number.isFinite(v)

/** Keys whose arrays hold points as [lon, lat], the order GeoJSON and the routing service use. */
const LON_LAT_ARRAY_KEYS = new Set(['coordinates', 'locations', 'location'])
/** Keys whose objects hold a point as { x: lon, y: lat }. */
const XY_OBJECT_KEYS = new Set(['coordinates', 'geometry'])
const WKT_POINT = /point\s*\(\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s*\)/gi

/** Findings for a parsed JSON value: { path, what } for each coordinate outside the box. */
export function scanJsonValue(value) {
  const findings = []
  const bad = (path, axis) => findings.push({ path, what: `a ${AXIS_NAME[axis]} outside the invented region's box` })

  const lonLatArrays = (node, path) => {
    if (!Array.isArray(node)) return
    if (node.length >= 2 && isNumber(node[0]) && isNumber(node[1])) {
      if (!lonInBox(node[0])) bad(`${path}[0]`, 'lon')
      if (!latInBox(node[1])) bad(`${path}[1]`, 'lat')
      return
    }
    node.forEach((child, i) => lonLatArrays(child, `${path}[${i}]`))
  }

  const walk = (node, path) => {
    if (typeof node === 'string') {
      for (const m of node.matchAll(WKT_POINT)) {
        if (!lonInBox(Number(m[1]))) bad(path, 'lon')
        if (!latInBox(Number(m[2]))) bad(path, 'lat')
      }
      return
    }
    if (Array.isArray(node)) {
      node.forEach((child, i) => walk(child, `${path}[${i}]`))
      return
    }
    if (node === null || typeof node !== 'object') return
    if (node[ALLOW_BOX_MARKER] === true) return
    for (const [key, child] of Object.entries(node)) {
      const here = path === '' ? key : `${path}.${key}`
      const axis = axisOf(key)
      if (axis !== null && isNumber(child)) {
        if (!inBox(axis, child)) bad(here, axis)
        continue
      }
      const lower = key.toLowerCase()
      if (LON_LAT_ARRAY_KEYS.has(lower) && Array.isArray(child)) {
        lonLatArrays(child, here)
        continue
      }
      if (XY_OBJECT_KEYS.has(lower) && child !== null && typeof child === 'object' && isNumber(child.x) && isNumber(child.y)) {
        if (!lonInBox(child.x)) bad(`${here}.x`, 'lon')
        if (!latInBox(child.y)) bad(`${here}.y`, 'lat')
        continue
      }
      if (lower === 'bbox' && Array.isArray(child) && child.length === 4 && child.every(isNumber)) {
        if (!lonInBox(child[0]) || !lonInBox(child[2])) bad(here, 'lon')
        if (!latInBox(child[1]) || !latInBox(child[3])) bad(here, 'lat')
        continue
      }
      walk(child, here)
    }
  }

  walk(value, '')
  return findings
}

const KEYED_NUMBER = /([A-Za-z_][A-Za-z0-9_.-]*)["'`]?\s*[:=]\s*["'`]?(-?\d+(?:\.\d+)?)(?![\w.])/g

/** Findings for plain text, line by line: { line, what } for each keyed coordinate outside the box. */
export function scanTextLines(text) {
  const findings = []
  text.split('\n').forEach((content, i) => {
    if (content.includes(ALLOW_BOX_MARKER)) return
    for (const m of content.matchAll(KEYED_NUMBER)) {
      const axis = axisOf(m[1])
      if (axis !== null && !inBox(axis, Number(m[2]))) {
        findings.push({ line: i + 1, what: `a ${AXIS_NAME[axis]} outside the invented region's box` })
      }
    }
    for (const m of content.matchAll(WKT_POINT)) {
      if (!lonInBox(Number(m[1])) || !latInBox(Number(m[2]))) {
        findings.push({ line: i + 1, what: "a point outside the invented region's box" })
      }
    }
  })
  return findings
}

/** Findings for one file, as report lines. A JSON file is read as data; anything else line by line. */
export function scanFileForBox(file, text) {
  if (SKIP.test(file) || !TEXT.test(file)) return []
  if (JSON_FILE.test(file)) {
    let value
    try {
      value = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text)
    } catch {
      value = undefined
    }
    if (value !== undefined) return scanJsonValue(value).map((f) => `${file}: ${f.path} is ${f.what}`)
  }
  return scanTextLines(text).map((f) => `${file}:${f.line}: ${f.what}`)
}
