// Moving Home: one job, with nothing around it.
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Screen } from '../../ui/Screen.tsx'
import { useToast } from '../../ui/Toast.tsx'
import { copy } from './copy.ts'
import { useSetHome } from './data.ts'
import { type PickerStep, StartPointPicker } from './StartPointPicker.tsx'

export function MoveHome() {
  const navigate = useNavigate()
  const toast = useToast()
  const save = useSetHome()
  const [step, setStep] = useState<PickerStep>('type')
  return (
    <Screen title={copy.moveTitle} lead={step === 'type' ? copy.moveLead : undefined} back="/settings">
      <StartPointPicker
        label={copy.home}
        confirm={copy.moveHere}
        busy={save.isPending}
        error={save.error}
        onStep={setStep}
        onPick={(point) =>
          save.mutate(point, {
            onSuccess: () => {
              toast({ text: copy.moved })
              void navigate('/settings')
            },
          })
        }
      />
    </Screen>
  )
}
