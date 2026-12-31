// The dial: a number set with a thumb. A strip of marks slides under a fixed needle, like tuning a
// radio, with one large readout and a step button at each side. The band, when there is one, is lit
// on the strip: it is what the app will also accept.
import { clsx } from 'clsx'
import { Minus, Plus } from 'lucide-react'
import { type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useId, useRef } from 'react'
import { uiCopy } from './copy.ts'

/** Pixels between two marks. */
const GAP = 18

export interface DialProps {
  label: string
  value: number
  onChange: (value: number) => void
  min: number
  max: number
  step: number
  /** The unit after the number, such as "min". */
  unit: string
  /** One line under the number: the band in words, the distance. */
  caption?: ReactNode
  /** The range that is also accepted, lit on the strip. */
  band?: { from: number; to: number }
  /** A mark is long and numbered at every multiple of this. */
  major?: number
  /** Values one tap away, as chips under the strip. */
  presets?: number[]
}

export function Dial({ label, value, onChange, min, max, step, unit, caption, band, major = step * 6, presets }: DialProps) {
  const strip = useRef<HTMLDivElement>(null)
  /** True from the moment a finger moves the strip until something else sets the value. */
  const byHand = useRef(false)
  const drag = useRef<{ x: number; left: number } | null>(null)
  const id = useId()

  const clamp = (v: number) => Math.min(max, Math.max(min, min + Math.round((v - min) / step) * step))
  const at = (v: number) => ((v - min) / step) * GAP

  useEffect(() => {
    const el = strip.current
    if (!el || byHand.current) return
    const left = ((value - min) / step) * GAP
    if (Math.abs(el.scrollLeft - left) < 1) return
    el.scrollTo?.({ left, behavior: el.dataset.ready ? 'smooth' : 'instant' })
    el.dataset.ready = 'yes'
  }, [value, min, step])

  const set = (next: number) => {
    byHand.current = false
    const v = clamp(next)
    if (v !== value) onChange(v)
  }

  const onScroll = () => {
    const el = strip.current
    if (!el || !byHand.current) return
    const v = clamp(min + (el.scrollLeft / GAP) * step)
    if (v !== value) onChange(v)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const moves: Record<string, number> = { ArrowRight: value + step, ArrowUp: value + step, ArrowLeft: value - step, ArrowDown: value - step, PageUp: value + major, PageDown: value - major, Home: min, End: max }
    const next = moves[event.key]
    if (next === undefined) return
    event.preventDefault()
    set(next)
  }

  // A finger scrolls the strip by itself. A mouse has to be told.
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    byHand.current = true
    if (event.pointerType !== 'mouse') return
    drag.current = { x: event.clientX, left: event.currentTarget.scrollLeft }
    event.currentTarget.setPointerCapture(event.pointerId)
    event.currentTarget.style.scrollSnapType = 'none'
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current) event.currentTarget.scrollLeft = drag.current.left - (event.clientX - drag.current.x)
  }
  const onPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return
    drag.current = null
    event.currentTarget.style.scrollSnapType = ''
  }

  const marks = Array.from({ length: Math.floor((max - min) / step) + 1 }, (_, i) => min + i * step)

  return (
    <div className="flex flex-col gap-4">
      <span id={`${id}-label`} className="text-body font-semibold">
        {label}
      </span>

      <div className="flex items-center justify-between gap-2">
        <Step icon={Minus} label={uiCopy.less(label.toLowerCase())} onPress={() => set(value - step)} disabled={value <= min} />
        <div className="flex min-w-0 flex-col items-center text-center">
          <span className="flex items-baseline gap-2">
            <output className="wide numbers text-huge font-semibold">{value}</output>
            <span className="text-lead font-medium text-soft">{unit}</span>
          </span>
        </div>
        <Step icon={Plus} label={uiCopy.more(label.toLowerCase())} onPress={() => set(value + step)} disabled={value >= max} />
      </div>
      {caption && <div className="-mt-1 text-center text-body text-soft">{caption}</div>}

      <div className="well relative h-20 overflow-hidden rounded-control">
        <div
          ref={strip}
          role="slider"
          tabIndex={0}
          aria-labelledby={`${id}-label`}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={value}
          aria-valuetext={`${value} ${unit}`}
          onScroll={onScroll}
          onKeyDown={onKeyDown}
          onWheel={() => {
            byHand.current = true
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          className="hide-scrollbar h-full cursor-grab snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-control -outline-offset-3 [mask-image:linear-gradient(90deg,transparent,var(--color-mask)_24%,var(--color-mask)_76%,transparent)] active:cursor-grabbing"
        >
          <div className="relative mx-[50%] h-full" style={{ width: at(max) }}>
            {band && (
              <span
                aria-hidden
                className="absolute inset-y-0 rounded-badge bg-beam/28 transition-[left,width] duration-300 ease-out"
                style={{ left: at(Math.max(min, band.from)) - GAP / 2, width: at(Math.min(max, band.to)) - at(Math.max(min, band.from)) + GAP }}
              />
            )}
            {marks.map((mark) => {
              const isMajor = mark % major === 0
              return (
                <span key={mark} aria-hidden className="absolute inset-y-0 flex w-px -translate-x-1/2 snap-center flex-col items-center" style={{ left: at(mark) }}>
                  <span className={clsx('mt-3 w-[3px] shrink-0 rounded-full', isMajor ? 'h-7 bg-ink' : 'h-4 bg-dim/70')} />
                  {isMajor && <span className="numbers mt-1 text-note font-medium text-soft">{mark}</span>}
                </span>
              )
            })}
          </div>
        </div>
        <span aria-hidden className="pointer-events-none absolute top-0 left-1/2 h-12 w-1.5 -translate-x-1/2 rounded-b-full bg-beam shadow-[0_0_18px_3px_var(--lit-glow)]" />
      </div>

      {presets && (
        <div role="group" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-2">
          {presets.map((preset) => (
            <button
              key={preset}
              type="button"
              aria-pressed={preset === value}
              onClick={() => set(preset)}
              className={clsx('press numbers min-h-12 rounded-chip text-lead font-semibold', preset === value ? 'glass-lit' : 'glass-inner')}
            >
              {preset}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function Step({ icon: Icon, label, onPress, disabled }: { icon: typeof Plus; label: string; onPress: () => void; disabled: boolean }) {
  return (
    <button type="button" aria-label={label} disabled={disabled} onClick={onPress} className="press glass-inner inline-flex size-17 shrink-0 items-center justify-center rounded-full text-beam-ink disabled:opacity-35">
      <Icon aria-hidden size={32} strokeWidth={2.1} />
    </button>
  )
}
