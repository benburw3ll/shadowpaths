// The first screen of all: while there is no Home, the shell shows this in place of every other.
import { useState } from 'react'
import { Screen } from '../../ui/Screen.tsx'
import { useToast } from '../../ui/Toast.tsx'
import { copy } from './copy.ts'
import { useSetHome } from './data.ts'
import { type PickerStep, StartPointPicker } from './StartPointPicker.tsx'

export function SetHome() {
  const toast = useToast()
  const save = useSetHome()
  const [step, setStep] = useState<PickerStep>('type')
  const first = step === 'type'
  return (
    <Screen brand={first} title={copy.setTitle} lead={first ? copy.setLead : undefined}>
      <StartPointPicker label={copy.home} confirm={copy.setHere} busy={save.isPending} error={save.error} onStep={setStep} onPick={(point) => save.mutate(point, { onSuccess: () => toast({ text: copy.isSet }) })} />
    </Screen>
  )
}
