// The coordinate guard. Numbers outside the box are built at run time, so this file passes the
// guard it tests.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ALLOW_BOX_MARKER, axisOf, scanFileForBox, scanJsonValue, scanTextLines } from './fixture-box.mjs'

const FAR_Y = 12 + 0.5
const FAR_X = -(100 + 0.25)
const key = (...parts) => parts.join('')

test('a key names an axis by its words, in any casing', () => {
  assert.equal(axisOf('lat'), 'lat')
  assert.equal(axisOf('entrance_lat'), 'lat')
  assert.equal(axisOf('entranceLon'), 'lon')
  assert.equal(axisOf('minlon'), 'lon')
  assert.equal(axisOf('lng'), 'lon')
  assert.equal(axisOf('flat'), null)
  assert.equal(axisOf('translate'), null)
  assert.equal(axisOf('latLon'), null)
})

test('the fixed points of the invented region pass', () => {
  const places = [
    { name: 'Sampletown', lat: 30.5, lon: -39.5 },
    { name: 'Exampleton Trestle', lat: 30.791, lon: -39.655, entrance_lat: 30.79, entrance_lon: -39.654 },
    { name: 'A corner of the box', lat: 30, lon: -40 },
  ]
  assert.deepEqual(scanJsonValue({ places }), [])
})

test('a pair outside the box is found in JSON, with the path to it', () => {
  const found = scanJsonValue({ places: [{ name: 'ok', lat: 30.5, lon: -39.5 }, { name: 'out', [key('l', 'at')]: FAR_Y, [key('l', 'on')]: FAR_X }] })
  assert.deepEqual(
    found.map((f) => f.path),
    ['places[1].lat', 'places[1].lon'],
  )
})

test('points written as [lon, lat], as { x, y } and as text are checked too', () => {
  assert.deepEqual(scanJsonValue({ geometry: { type: 'LineString', coordinates: [[-39.5, 30.5], [-39.4, 30.6]] } }), [])
  assert.equal(scanJsonValue({ geometry: { type: 'Point', coordinates: [FAR_X, 30.5] } }).length, 1)
  assert.equal(scanJsonValue({ coordinates: { x: -39.5, y: FAR_Y } }).length, 1)
  assert.equal(scanJsonValue({ bbox: [-39.9, 30.1, FAR_X, 30.9] }).length, 1)
  assert.equal(scanJsonValue({ coord: `Point(${FAR_X} ${FAR_Y})` }).length, 2)
  assert.deepEqual(scanJsonValue({ coord: 'Point(-39.412 30.563)' }), [])
})

test('plain text is checked line by line, and the marker lets one line through', () => {
  const text = [`const a = { lat: 30.5, lon: -39.5 }`, `const b = { ${key('l', 'at')}: ${FAR_Y} }`, `lat = ${FAR_Y} // ${ALLOW_BOX_MARKER}: a limit`].join('\n')
  assert.deepEqual(
    scanTextLines(text).map((f) => f.line),
    [2],
  )
  assert.deepEqual(scanTextLines('lat: number, lon: number'), [])
})

test('a JSON object marked as allowed is skipped with everything inside it', () => {
  assert.deepEqual(scanJsonValue({ region: { [ALLOW_BOX_MARKER]: true, min_lat: FAR_Y, inner: { lon: FAR_X } } }), [])
})

test('a file is read as JSON when it is JSON, and other kinds of file are left alone', () => {
  const json = JSON.stringify({ spot: { [key('l', 'at')]: FAR_Y, lon: -39.5 } })
  assert.deepEqual(scanFileForBox('fixtures/sample-county/spots.json', json), [
    "fixtures/sample-county/spots.json: spot.lat is a latitude outside the invented region's box",
  ])
  assert.equal(scanFileForBox('fixtures/a.ts', `export const p = { ${key('l', 'on')}: ${FAR_X} }`).length, 1)
  assert.deepEqual(scanFileForBox('public/icon.png', json), [])
  assert.deepEqual(scanFileForBox('pnpm-lock.yaml', `lat: ${FAR_Y}`), [])
})
