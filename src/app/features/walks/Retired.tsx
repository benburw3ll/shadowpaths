// Said on a walk whose place was retired as never again, with the one way to bring it back.
import type { WalkView } from '../../../shared/contracts/walks.ts'
import { Button } from '../../ui/Button.tsx'
import { Notice } from '../../ui/Card.tsx'
import { useToast } from '../../ui/Toast.tsx'
import { copy } from './copy.ts'
import { useBringPlaceBack } from './data.ts'

export function Retired({ walk }: { walk: WalkView }) {
  const toast = useToast()
  const bring = useBringPlaceBack(walk.id)
  if (walk.place?.state !== 'retired' || walk.place.retired_reason !== 'never-again') return null
  const bringBack = () =>
    bring.mutate(undefined, {
      onSuccess: () => toast({ text: copy.isBack }),
      onError: (error) => toast({ text: error.message, tone: 'problem' }),
    })
  return (
    <Notice
      tone="care"
      action={
        <Button kind="quiet" busy={bring.isPending} className="-my-2 -mr-2 shrink-0" onClick={bringBack}>
          {copy.bringBack}
        </Button>
      }
    >
      {copy.retired}
    </Notice>
  )
}
