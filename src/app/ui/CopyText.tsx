// A line of text with a copy button, for a parking spot's coordinates: any maps app takes them.
import { Check, Copy } from 'lucide-react'
import { useEffect, useState } from 'react'
import { uiCopy } from './copy.ts'

export function CopyText({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')

  useEffect(() => {
    if (state === 'idle') return
    const timer = setTimeout(() => setState('idle'), 2500)
    return () => clearTimeout(timer)
  }, [state])

  const copy = () => {
    navigator.clipboard.writeText(text).then(
      () => setState('copied'),
      () => setState('failed'),
    )
  }

  const Icon = state === 'copied' ? Check : Copy
  return (
    <div className="well flex min-h-16 items-center gap-3 rounded-control py-1.5 pr-1.5 pl-5">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-note text-dim">{label}</span>
        <span className="numbers text-body font-semibold select-all [overflow-wrap:anywhere]">{text}</span>
      </span>
      <button type="button" onClick={copy} className="press glass-inner inline-flex min-h-13 shrink-0 items-center gap-2 rounded-chip px-4 text-body font-semibold text-beam-ink">
        <Icon aria-hidden size={21} strokeWidth={2.2} />
        <span aria-live="polite">{state === 'copied' ? uiCopy.copied : state === 'failed' ? uiCopy.copyFailed : uiCopy.copy}</span>
      </button>
    </div>
  )
}
