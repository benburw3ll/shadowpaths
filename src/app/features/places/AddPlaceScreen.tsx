// Adding a place the owner knows: its name, and a pin where it is. With no pin it waits under
// "No location" until it gets one.
import { MapPinCheckInside } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '../../ui/Button.tsx'
import { Notice } from '../../ui/Card.tsx'
import { Field } from '../../ui/Field.tsx'
import { Screen } from '../../ui/Screen.tsx'
import { useToast } from '../../ui/Toast.tsx'
import { type DroppedPin, PinDrop } from './PinDrop.tsx'
import { copy } from './copy.ts'
import { useAddPlace } from './data.ts'

export function AddPlaceScreen() {
  const [name, setName] = useState('')
  const [pin, setPin] = useState<DroppedPin | null>(null)
  const add = useAddPlace()
  const navigate = useNavigate()
  const toast = useToast()
  const named = name.trim() !== ''
  return (
    <Screen
      title={copy.addTitle}
      back="/places"
      width="wide"
      bottom={
        <>
          {add.isError && <Notice tone="stop">{add.error.message}</Notice>}
          <Button
            kind="primary"
            size="large"
            wide
            icon={MapPinCheckInside}
            disabled={!named || pin?.close === false}
            busy={add.isPending}
            onClick={() =>
              add.mutate(
                { name, point: pin && { lat: pin.lat, lon: pin.lon } },
                {
                  onSuccess: (place) => {
                    toast({ text: copy.added })
                    void navigate(`/places/${place.id}`, { replace: true })
                  },
                },
              )
            }
          >
            {pin || !named ? copy.addIt : copy.addWithout}
          </Button>
        </>
      }
    >
      <div className="grid items-start gap-6 desk:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] desk:gap-10">
        <Field label={copy.name} placeholder={copy.namePlaceholder} value={name} onChange={setName} maxLength={200} autoComplete="off" />
        <PinDrop label={named ? name.trim() : copy.addPin} mapLabel={copy.locationMap} pin={pin} onPin={setPin} />
      </div>
    </Screen>
  )
}
