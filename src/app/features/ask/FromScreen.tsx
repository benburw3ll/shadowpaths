// Where the drive starts: Home, a start point added before, or a new one.
import { Check, House, MapPin } from 'lucide-react'
import { useState } from 'react'
import type { StartPoint } from '../../../shared/contracts/core.ts'
import { ListGroup, ListRow, SectionTitle } from '../../ui/Card.tsx'
import { Screen } from '../../ui/Screen.tsx'
import { useAddStartPoint } from '../start/data.ts'
import { type PickerStep, StartPointPicker } from '../start/StartPointPicker.tsx'
import { copy } from './copy.ts'

export function FromScreen({ points, chosen, onChoose }: { points: readonly StartPoint[]; chosen: string; onChoose: (id: string) => void }) {
  const add = useAddStartPoint()
  const [step, setStep] = useState<PickerStep>('type')
  return (
    <Screen title={copy.fromTitle} back="/">
      {step === 'type' && (
        <ListGroup label={copy.from}>
          {points.map((point) => (
            <ListRow
              key={point.id}
              icon={point.kind === 'home' ? House : MapPin}
              title={point.label}
              about={point.address_text ?? undefined}
              end={
                point.id === chosen && (
                  <>
                    <Check aria-hidden size={26} strokeWidth={2.4} className="text-beam-ink" />
                    <span className="sr-only">{copy.isChosen}</span>
                  </>
                )
              }
              onPress={() => onChoose(point.id)}
            />
          ))}
        </ListGroup>
      )}
      <div className="flex flex-col gap-4">
        {step === 'type' && <SectionTitle>{copy.elsewhere}</SectionTitle>}
        <StartPointPicker confirm={copy.startHere} busy={add.isPending} error={add.error} onStep={setStep} onPick={(point) => add.mutate(point, { onSuccess: ({ id }) => onChoose(id) })} />
      </div>
    </Screen>
  )
}
