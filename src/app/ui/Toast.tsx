// One line that says what just happened, with Undo when it can be undone. One shows at a time: the
// next takes its place.
import { CircleAlert, CircleCheck, Undo2, X } from 'lucide-react'
import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { uiCopy } from './copy.ts'

export interface ToastMessage {
  text: string
  tone?: 'done' | 'problem'
  /** Puts it back. With it the toast stays longer. */
  onUndo?: () => void
}

type Show = (message: ToastMessage) => void

const ToastContext = createContext<Show | null>(null)

/** Shows a toast: `const toast = useToast(); toast({ text: 'Walk saved', onUndo })`. */
export function useToast(): Show {
  const show = useContext(ToastContext)
  if (!show) throw new Error('useToast needs a ToastProvider above it')
  return show
}

const STAY_MS = 5000
const STAY_WITH_UNDO_MS = 9000

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<(ToastMessage & { key: number }) | null>(null)
  const show = useCallback<Show>((message) => setToast((last) => ({ ...message, key: (last?.key ?? 0) + 1 })), [])
  const hide = useCallback(() => setToast(null), [])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(hide, toast.onUndo ? STAY_WITH_UNDO_MS : STAY_MS)
    return () => clearTimeout(timer)
  }, [toast, hide])

  return (
    <ToastContext value={show}>
      {children}
      <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--tabs-room)+0.75rem)] z-30 flex justify-center px-4 desk:bottom-8 desk:pl-[var(--rail-room)]">
        {toast && <ToastCard key={toast.key} toast={toast} onClose={hide} />}
      </div>
    </ToastContext>
  )
}

/** The toast itself. Screens call `useToast()`; the gallery shows this one standing still. */
export function ToastCard({ toast, onClose }: { toast: ToastMessage; onClose: () => void }) {
  const Icon = toast.tone === 'problem' ? CircleAlert : CircleCheck
  const undo = useMemo(
    () =>
      toast.onUndo &&
      (() => {
        toast.onUndo?.()
        onClose()
      }),
    [toast, onClose],
  )
  return (
    <div className="glass-sheet settle pointer-events-auto flex min-h-16 w-full max-w-lg items-center gap-3 rounded-control py-2 pr-2 pl-5">
      <Icon aria-hidden size={25} strokeWidth={2} className={toast.tone === 'problem' ? 'shrink-0 text-stop' : 'shrink-0 text-good'} />
      <span className="min-w-0 flex-1 text-body font-medium">{toast.text}</span>
      {undo && (
        <button type="button" onClick={undo} className="press glass-inner inline-flex min-h-12 items-center gap-2 rounded-chip px-4 text-body font-semibold text-beam-ink">
          <Undo2 aria-hidden size={20} strokeWidth={2.2} />
          {uiCopy.undo}
        </button>
      )}
      <button type="button" aria-label={uiCopy.dismiss} onClick={onClose} className="press inline-flex size-12 shrink-0 items-center justify-center rounded-chip text-dim">
        <X aria-hidden size={22} />
      </button>
    </div>
  )
}
