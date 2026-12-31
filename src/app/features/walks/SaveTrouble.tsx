// A save that did not land: the answers stay on the screen, and trying again is one tap. When it was
// the signal that went, it also tries by itself as the signal comes back.
import { RotateCw } from 'lucide-react'
import { useEffect, useEffectEvent } from 'react'
import { isNoSignal } from '../../lib/api.ts'
import { Button } from '../../ui/Button.tsx'
import { Notice } from '../../ui/Card.tsx'
import { uiCopy } from '../../ui/copy.ts'
import { copy } from './copy.ts'

export function SaveTrouble({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const noSignal = isNoSignal(error)
  const retry = useEffectEvent(onRetry)
  useEffect(() => {
    if (!noSignal) return
    const back = () => retry()
    window.addEventListener('online', back)
    return () => window.removeEventListener('online', back)
  }, [noSignal])
  return (
    <div className="flex flex-col gap-3">
      <Notice tone="stop">{noSignal ? copy.noSignalKeep : error.message}</Notice>
      <Button kind="primary" size="large" wide icon={RotateCw} onClick={onRetry}>
        {uiCopy.tryAgain}
      </Button>
    </div>
  )
}
