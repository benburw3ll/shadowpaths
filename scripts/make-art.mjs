// Draws the app's own pictures: the contour lines behind every screen and the app's icons.
// Run by hand (`node scripts/make-art.mjs`) when the art changes; the results are committed.
//
// The land is made up: a few sine waves with fixed numbers. It is no real place's ground, and it
// is never drawn on a map.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** The height of the made-up land at a point, about -1 to 1. */
function height(x, y) {
  const wave = (ax, ay, phase, size) => Math.sin(x * ax + y * ay + phase + Math.sin(x * ay * 0.7 - y * ax * 0.6 + phase * 2) * 0.9) * size
  return wave(0.0052, 0.0031, 0.4, 0.5) + wave(-0.0034, 0.0066, 2.1, 0.42) + wave(0.0101, -0.0058, 4.4, 0.2) + wave(0.0079, 0.0117, 1.3, 0.14)
}

/** Lines of equal height, joined end to end, by marching squares. */
function contour(level, width, tall, cell) {
  const segments = []
  const at = (ax, ay, bx, by) => {
    const a = height(ax, ay)
    const t = (level - a) / (height(bx, by) - a)
    return [ax + (bx - ax) * t, ay + (by - ay) * t]
  }
  for (let y = 0; y < tall; y += cell) {
    for (let x = 0; x < width; x += cell) {
      const corners = [
        [x, y],
        [x + cell, y],
        [x + cell, y + cell],
        [x, y + cell],
      ]
      const above = corners.map(([cx, cy]) => height(cx, cy) > level)
      const cuts = []
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4
        if (above[i] !== above[j]) {
          // Always from the lower corner, so the next cell over finds the very same point.
          const [a, b] = corners[i][0] + corners[i][1] <= corners[j][0] + corners[j][1] ? [corners[i], corners[j]] : [corners[j], corners[i]]
          cuts.push(at(a[0], a[1], b[0], b[1]))
        }
      }
      for (let i = 0; i + 1 < cuts.length; i += 2) segments.push([cuts[i], cuts[i + 1]])
    }
  }
  const key = ([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`
  const ends = new Map()
  segments.forEach((segment, i) => {
    for (const point of segment) ends.set(key(point), [...(ends.get(key(point)) ?? []), i])
  })
  const used = new Set()
  const lines = []
  const follow = (line, forward) => {
    for (;;) {
      const tip = forward ? line.at(-1) : line[0]
      const next = (ends.get(key(tip)) ?? []).find((i) => !used.has(i))
      if (next === undefined) return
      used.add(next)
      const [a, b] = segments[next]
      const other = key(a) === key(tip) ? b : a
      if (forward) line.push(other)
      else line.unshift(other)
    }
  }
  segments.forEach((segment, i) => {
    if (used.has(i)) return
    used.add(i)
    const line = [...segment]
    follow(line, true)
    follow(line, false)
    if (line.length > 6) lines.push(line)
  })
  return lines
}

/** A smooth path through every other point of a line. */
function smooth(line) {
  const points = line.filter((_, i) => i % 2 === 0 || i === line.length - 1)
  const closed = Math.hypot(line[0][0] - line.at(-1)[0], line[0][1] - line.at(-1)[1]) < 1
  const n = (v) => String(Math.round(v))
  let d = `M${n(points[0][0])} ${n(points[0][1])}`
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i]
    const [nx, ny] = points[i + 1]
    d += `Q${n(x)} ${n(y)} ${n((x + nx) / 2)} ${n((y + ny) / 2)}`
  }
  return d + (closed ? 'Z' : `L${n(points.at(-1)[0])} ${n(points.at(-1)[1])}`)
}

function contoursSvg() {
  const width = 1440
  const tall = 1200
  const levels = Array.from({ length: 19 }, (_, i) => -1.08 + i * 0.12)
  const thin = []
  const bold = []
  levels.forEach((level, i) => {
    for (const line of contour(level, width, tall, 16)) (i % 4 === 2 ? bold : thin).push(smooth(line))
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${tall}" preserveAspectRatio="xMidYMid slice" fill="none" stroke="#fff"><path stroke-width="1.1" stroke-opacity=".62" d="${thin.join('')}"/><path stroke-width="2.1" d="${bold.join('')}"/></svg>\n`
}

/** The mark: rings of high ground, and a trail of dashes walking in to the point at the middle. */
function iconSvg({ corner, scale }) {
  const ring = (r, wobble, turn) => {
    const points = Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2 + turn
      const d = r * (1 + wobble * Math.sin(a * 2 + 0.6) + wobble * 0.7 * Math.sin(a * 3 + 1.9))
      return [256 + Math.cos(a) * d, 256 + Math.sin(a) * d]
    })
    let d = ''
    points.forEach((p, i) => {
      const q = points[(i + 1) % points.length]
      const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]
      if (i === 0) {
        const last = points.at(-1)
        d = `M${((last[0] + p[0]) / 2).toFixed(1)} ${((last[1] + p[1]) / 2).toFixed(1)}`
      }
      d += `Q${p[0].toFixed(1)} ${p[1].toFixed(1)} ${mid[0].toFixed(1)} ${mid[1].toFixed(1)}`
    })
    return `${d}Z`
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="ground" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#12367c"/><stop offset=".55" stop-color="#081a42"/><stop offset="1" stop-color="#040b1d"/></linearGradient>
    <radialGradient id="beam" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#5cb4ff" stop-opacity=".75"/><stop offset="1" stop-color="#2d7ff0" stop-opacity="0"/></radialGradient>
    <linearGradient id="path" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#2f86f6"/><stop offset="1" stop-color="#e4f5ff"/></linearGradient>
  </defs>
  <rect width="512" height="512" rx="${corner}" fill="url(#ground)"/>
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">
    <circle cx="256" cy="246" r="190" fill="url(#beam)"/>
    <g fill="none" stroke="#8cc6ff">
      <path d="${ring(206, 0.07, 0.2)}" stroke-width="9" stroke-opacity=".34"/>
      <path d="${ring(150, 0.08, 0.5)}" stroke-width="11" stroke-opacity=".55"/>
      <path d="${ring(94, 0.08, 0.9)}" stroke-width="13" stroke-opacity=".85"/>
    </g>
    <path d="M136 470C190 440 330 470 338 392C344 332 262 344 256 262" fill="none" stroke="#0b2354" stroke-width="54" stroke-linecap="round"/>
    <path d="M136 470C190 440 330 470 338 392C344 332 262 344 256 262" fill="none" stroke="url(#path)" stroke-width="30" stroke-linecap="round" stroke-dasharray="34 47"/>
    <circle cx="256" cy="236" r="54" fill="#0f2f6b"/>
    <circle cx="256" cy="236" r="42" fill="#f4fbff"/>
  </g>
</svg>
`
}

const write = (path, data) => {
  const file = join(ROOT, path)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, data)
  process.stdout.write(`${path}  ${Math.round(data.length / 1024)} KB\n`)
}

write('src/app/shell/contours.svg', contoursSvg())
const rounded = iconSvg({ corner: 116, scale: 1 })
write('public/icons/icon.svg', rounded)

const browser = await chromium.launch()
const page = await browser.newPage()
const png = async (path, svg, size) => {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`)
  write(path, await page.screenshot({ omitBackground: true }))
}
await png('public/icons/icon-192.png', rounded, 192)
await png('public/icons/icon-512.png', rounded, 512)
// A maskable icon is cut to any shape by the phone, so its mark stays in the safe middle.
await png('public/icons/icon-maskable-512.png', iconSvg({ corner: 0, scale: 0.74 }), 512)
// Apple rounds the corners itself.
await png('public/icons/apple-touch-icon.png', iconSvg({ corner: 0, scale: 0.86 }), 180)
await browser.close()
