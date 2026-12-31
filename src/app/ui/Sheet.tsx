// A sheet of glass over the screen: from the bottom on a phone, in the middle on a desktop. The
// screen behind stays where it was. It closes with its cross, the Escape key, or a tap outside.
import { X } from 'lucide-react'
import { type ReactNode, useEffect, useId, useRef } from 'react'
import { Button, IconButton } from './Button.tsx'
import { uiCopy } from './copy.ts'

export interface SheetProps {
  open: boolean
  onClose: () => void
  title: string
  children?: ReactNode
  /** The buttons, kept at the bottom where a thumb is. */
  actions?: ReactNode
}

export function Sheet({ open, onClose, title, children, actions }: SheetProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()

  useEffect(() => {
    const el = dialog.current
    if (!el) return
    if (open && !el.open) el.showModal()
    if (!open && el.open) el.close()
  }, [open])

  return (
    <dialog
      ref={dialog}
      aria-labelledby={id}
      onClose={() => {
        if (open) onClose()
      }}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      className="sheet glass-sheet hide-scrollbar fixed inset-x-0 top-auto bottom-0 m-0 max-h-[92dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-sheet border-0 p-0 text-ink outline-none desk:inset-0 desk:m-auto desk:h-fit desk:max-w-xl desk:rounded-sheet"
    >
      <div className="flex flex-col gap-6 px-5 pt-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] desk:p-8">
        <div className="flex items-start justify-between gap-4">
          <h2 id={id} className="wide m-0 pt-2.5 text-title font-semibold">
            {title}
          </h2>
          <IconButton icon={X} label={uiCopy.close} kind="quiet" onClick={onClose} />
        </div>
        {children}
        {actions && <div className="flex flex-col gap-3">{actions}</div>}
      </div>
    </dialog>
  )
}

export interface ConfirmSheetProps {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  /** The question, such as "Delete this walk?". */
  title: string
  /** What happens, and whether it can be undone. */
  children?: ReactNode
  /** The button's words name the act: "Delete the walk", never "OK". */
  confirm: string
  danger?: boolean
  busy?: boolean
}

/** Asks once before something that can't be undone. For anything that can, act and offer Undo. */
export function ConfirmSheet({ open, onClose, onConfirm, title, children, confirm, danger, busy }: ConfirmSheetProps) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      actions={
        <>
          <Button kind={danger ? 'danger' : 'primary'} size="large" wide busy={busy} onClick={onConfirm}>
            {confirm}
          </Button>
          <Button kind="quiet" wide onClick={onClose}>
            {uiCopy.cancel}
          </Button>
        </>
      }
    >
      {children && <div className="text-lead text-soft">{children}</div>}
    </Sheet>
  )
}
