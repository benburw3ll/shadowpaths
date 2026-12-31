// Whether a person can walk from a parking spot to a place, by the ways the map holds
// (docs/adr/0004, decision 6). Near is never enough: it is a way on foot along paths, tracks and
// roads a person may walk, never along a motorway or a trunk road, never by a private way or
// through a private gate, or there is no way.
//
// Any way this short lies inside the map in hand, so the search is whole: when it finds nothing,
// the map holds nothing.
import { type Around, isCut } from './around.ts'
import { SegmentGrid, type XY, gap, inside, nearestOn, spotKey } from './geometry.ts'

/** The longest stretch at either end of a way that may be off the mapped ways, in metres. */
export const OFF_WAY_MAX_M = 150
/** A metre off the ways counts as this many when ways are compared: nobody leaves a path to save a corner. */
const OFF_WAY_COST = 2

/** Points of a place's outline that the ways are measured to. More would only cost time. */
const MOST_ENDS = 40

/** Where the walk has to end: the place's point, and its outline when the place is an area. */
export interface Goal {
  at: XY
  outline: readonly XY[] | null
  /** The place's own feature on the map. */
  own_ref: string | null
  /** The barrier that the place itself is, if it is one: a pond's own shore is not in the way of it. */
  own_barrier: string | null
}

export interface OnFoot {
  walk_m: number
  /** The way itself, from the spot to the place. */
  along: readonly XY[]
}

interface Node {
  at: XY
  /** The nodes next to this one, with the metres to each. */
  next: { to: number; metres: number }[]
}

interface Segment {
  a: number
  b: number
}

/** Where a stretch off the ways joins them: on a segment, `gap_m` from the point it came from. */
interface Join {
  segment: Segment
  at: XY
  gap_m: number
}

/** The ways as a net of nodes. Two ways are joined where they share a point, as on the map. */
function netOf(around: Around, goal: Goal, longest_m: number): { nodes: Node[]; segments: SegmentGrid<Segment> } {
  const shut = new Set(around.shut.map(spotKey))
  const nodes: Node[] = []
  const segments = new SegmentGrid<Segment>(OFF_WAY_MAX_M)
  const byKey = new Map<number, number>()
  /** Further than this from the place, no way is short enough. */
  const reach_m = longest_m + OFF_WAY_MAX_M + Math.max(0, ...(goal.outline ?? []).map((edge) => gap(edge, goal.at)))
  const nodeAt = (at: XY): number | null => {
    if (gap(at, goal.at) > reach_m) return null
    const key = spotKey(at)
    if (shut.has(key)) return null
    const known = byKey.get(key)
    if (known !== undefined) return known
    byKey.set(key, nodes.length)
    nodes.push({ at, next: [] })
    return nodes.length - 1
  }
  for (const way of around.walkable) {
    let last: number | null = null
    for (const at of way.pts) {
      const node = nodeAt(at)
      if (node !== null && last !== null && node !== last) {
        const metres = gap(nodes[last]!.at, at)
        nodes[last]!.next.push({ to: node, metres })
        nodes[node]!.next.push({ to: last, metres })
        segments.add(nodes[last]!.at, at, { a: last, b: node })
      }
      last = node
    }
  }
  return { nodes, segments }
}

/** The cheapest first, for the search below. */
class Queue {
  #items: { node: number; price: number }[] = []

  push(node: number, price: number): void {
    const items = this.#items
    items.push({ node, price })
    let i = items.length - 1
    while (i > 0) {
      const up = (i - 1) >> 1
      if (items[up]!.price <= price) break
      ;[items[i], items[up]] = [items[up]!, items[i]!]
      i = up
    }
  }

  pop(): { node: number; price: number } | undefined {
    const items = this.#items
    const first = items[0]
    const last = items.pop()
    if (first === undefined || last === undefined || items.length === 0) return first
    items[0] = last
    for (let i = 0; ; ) {
      const [left, right] = [2 * i + 1, 2 * i + 2]
      let least = i
      if (left < items.length && items[left]!.price < items[least]!.price) least = left
      if (right < items.length && items[right]!.price < items[least]!.price) least = right
      if (least === i) return first
      ;[items[i], items[least]] = [items[least]!, items[i]!]
      i = least
    }
  }
}

/**
 * Finds the ways to one place. The search runs once, outward from the place, and then answers for
 * any spot: the best way of at most `longest_m`, or null when the map holds none.
 */
export function waysTo(around: Around, goal: Goal, longest_m: number): (from: XY) => OnFoot | null {
  const { nodes, segments } = netOf(around, goal, longest_m)

  /** Every segment a stretch from `from` may join: near enough, and nothing in between. */
  const joinsFrom = (from: XY): Join[] => {
    const joins: Join[] = []
    for (const { a, b, of: segment } of segments.near(from, from, OFF_WAY_MAX_M)) {
      const at = nearestOn(from, a, b)
      const gap_m = gap(from, at)
      if (gap_m <= OFF_WAY_MAX_M && !isCut(around, from, at, goal.own_barrier)) joins.push({ segment, at, gap_m })
    }
    return joins
  }

  /** What the best way from each node costs, and how long it is. */
  const cost = new Float64Array(nodes.length).fill(Infinity)
  const metres = new Float64Array(nodes.length).fill(Infinity)
  /** The dearest a way can be and still be short enough. */
  const dearest = longest_m + (OFF_WAY_COST - 1) * OFF_WAY_MAX_M
  /** The next node on the way to the place, or -1 and the point where the way leaves the net. */
  const onward = new Int32Array(nodes.length).fill(-1)
  const leaves: (readonly XY[] | undefined)[] = []
  const queue = new Queue()
  const reach = (node: number, price: number, far: number, via: number, end?: readonly XY[]) => {
    if (price >= cost[node]! || price > dearest) return
    cost[node] = price
    metres[node] = far
    onward[node] = via
    leaves[node] = end
    queue.push(node, price)
  }

  const ends = goal.outline === null ? [goal.at] : [goal.at, ...goal.outline.filter((_, i, all) => i % Math.ceil(all.length / MOST_ENDS) === 0)]
  const endJoins: (Join & { end: XY })[] = ends.flatMap((end) => joinsFrom(end).map((join) => ({ ...join, end })))
  const endsOn = new Map<Segment, (Join & { end: XY })[]>()
  for (const join of endJoins) endsOn.set(join.segment, [...(endsOn.get(join.segment) ?? []), join])
  for (const { segment, at, gap_m, end } of endJoins) {
    for (const node of [segment.a, segment.b]) {
      const on_way = gap(at, nodes[node]!.at)
      reach(node, OFF_WAY_COST * gap_m + on_way, gap_m + on_way, -1, [at, end])
    }
  }
  // A way that runs into the place's own ground has arrived.
  if (goal.outline !== null) nodes.forEach((node, i) => inside(node.at, goal.outline!) && reach(i, 0, 0, -1, []))

  for (let here = queue.pop(); here !== undefined; here = queue.pop()) {
    if (here.price > cost[here.node]!) continue
    for (const { to, metres: step } of nodes[here.node]!.next) reach(to, here.price + step, metres[here.node]! + step, here.node)
  }

  const wayFrom = (node: number): XY[] => {
    const along: XY[] = []
    for (let i = node; i !== -1; i = onward[i]!) {
      along.push(nodes[i]!.at)
      if (onward[i] === -1) along.push(...(leaves[i] ?? []))
    }
    return along
  }

  return (from) => {
    let best: { price: number; walk_m: number; along: () => XY[] } | null = null
    const offer = (price: number, walk_m: number, along: () => XY[]) => {
      if (walk_m <= longest_m && (best === null || price < best.price)) best = { price, walk_m, along }
    }
    for (const join of joinsFrom(from)) {
      for (const node of [join.segment.a, join.segment.b]) {
        const on_way = gap(join.at, nodes[node]!.at)
        offer(OFF_WAY_COST * join.gap_m + on_way + cost[node]!, join.gap_m + on_way + metres[node]!, () => [from, join.at, ...wayFrom(node)])
      }
      // Both ends join the same stretch of the way, with no node between them.
      for (const end of endsOn.get(join.segment) ?? []) {
        const [on_way, off_way] = [gap(join.at, end.at), join.gap_m + end.gap_m]
        offer(OFF_WAY_COST * off_way + on_way, off_way + on_way, () => [from, join.at, end.at, end.end])
      }
    }
    const found = best as { walk_m: number; along: () => XY[] } | null
    return found === null ? null : { walk_m: Math.round(found.walk_m), along: found.along() }
  }
}
