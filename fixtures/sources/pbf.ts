// Writes a tiny map extract in the open map's own file format, so that a test reads a real file and
// no real map (https://wiki.openstreetmap.org/wiki/PBF_Format). For tests only.
import { deflateSync } from 'node:zlib'
import type { LatLon } from '../../src/shared/contracts/core.ts'
import type { MapFeature } from '../../src/worker/seams/map-data/types.ts'

type Bytes = number[]

function varint(value: bigint): Bytes {
  let left = BigInt.asUintN(64, value)
  const bytes: Bytes = []
  do {
    const seven = Number(left & 127n)
    left >>= 7n
    bytes.push(left > 0n ? seven | 128 : seven)
  } while (left > 0n)
  return bytes
}
const plain = (value: number) => varint(BigInt(value))
const zigzag = (value: number) => varint(value < 0 ? BigInt(-value) * 2n - 1n : BigInt(value) * 2n)
const field = (n: number, value: number): Bytes => [...plain(n * 8), ...plain(value)]
const block = (n: number, bytes: Iterable<number>): Bytes => {
  const body = [...bytes]
  return [...plain(n * 8 + 2), ...plain(body.length), ...body]
}
/** Numbers one after another, each as the step from the last where the format says so. */
const packed = (n: number, values: readonly number[]) => block(n, values.flatMap(plain))
const steps = (n: number, values: readonly number[]) => block(n, values.flatMap((value, i) => zigzag(value - (i === 0 ? 0 : values[i - 1]!))))

/** One line of a relation: the ways it is made of. */
export interface FixtureRelation {
  ref: string
  tags: Readonly<Record<string, string>>
  members: { ref: string; role: string }[]
}

const idOf = (ref: string) => Number(ref.split('/')[1])

/** The features as an extract's bytes. Points of lines become nodes of their own, one for each place. */
export function extractOf(features: readonly MapFeature[], relations: readonly FixtureRelation[] = []): Buffer {
  const strings = ['']
  const word = (text: string) => {
    const at = strings.indexOf(text, 1)
    return at > 0 ? at : strings.push(text) - 1
  }
  const keys = (tags: Readonly<Record<string, string>>) => packed(2, Object.keys(tags).map(word))
  const values = (tags: Readonly<Record<string, string>>) => packed(3, Object.values(tags).map(word))

  const nodes: { id: number; at: LatLon; tags: Readonly<Record<string, string>> }[] = []
  const corners = new Map<string, number>()
  const corner = (at: LatLon) => {
    const key = `${at.lat},${at.lon}`
    const id = corners.get(key) ?? -1_000_000 + corners.size
    if (!corners.has(key)) nodes.push({ id, at, tags: {} })
    corners.set(key, id)
    return id
  }
  const ways: { id: number; refs: number[]; tags: Readonly<Record<string, string>> }[] = []
  for (const { ref, tags, shape } of features) {
    if (shape.type === 'point') nodes.push({ id: idOf(ref), at: shape.at, tags })
    else ways.push({ id: idOf(ref), refs: (shape.type === 'line' ? shape.along : shape.outline).map(corner), tags })
  }
  nodes.sort((a, b) => a.id - b.id)
  ways.sort((a, b) => a.id - b.id)

  const degrees = (value: number) => Math.round(value * 1e7)
  const dense = block(2, [
    ...steps(1, nodes.map(({ id }) => id)),
    ...steps(8, nodes.map(({ at }) => degrees(at.lat))),
    ...steps(9, nodes.map(({ at }) => degrees(at.lon))),
    ...packed(10, nodes.flatMap(({ tags }) => [...Object.entries(tags).flatMap(([key, value]) => [word(key), word(value)]), 0])),
  ])
  const wayBytes = ways.flatMap(({ id, refs, tags }) => block(3, [...field(1, id), ...keys(tags), ...values(tags), ...steps(8, refs)]))
  const relationBytes = relations.flatMap(({ ref, tags, members }) =>
    block(4, [...field(1, idOf(ref)), ...keys(tags), ...values(tags), ...packed(8, members.map(({ role }) => word(role))), ...steps(9, members.map((member) => idOf(member.ref))), ...packed(10, members.map((member) => (member.ref.startsWith('node') ? 0 : 1)))]),
  )
  const groups = [dense, ...(wayBytes.length > 0 ? [wayBytes] : []), ...(relationBytes.length > 0 ? [relationBytes] : [])]
  const table = block(1, strings.flatMap((text) => block(1, Buffer.from(text, 'utf8'))))

  return Buffer.concat([blob('OSMHeader', block(4, Buffer.from('OsmSchema-V0.6'))), blob('OSMData', [...table, ...groups.flatMap((group) => block(2, group))])])
}

function blob(type: string, body: Bytes): Buffer {
  const data = Buffer.from(body)
  const packedBody = Buffer.from([...field(2, data.length), ...block(3, deflateSync(data))])
  const header = Buffer.from([...block(1, Buffer.from(type)), ...field(3, packedBody.length)])
  const length = Buffer.alloc(4)
  length.writeUInt32BE(header.length)
  return Buffer.concat([length, header, packedBody])
}
