// Adding a place the owner knows: its name, and where it is. The map is searched as the name is
// typed, and the real thing picked from that list brings its own point (docs/adr/0010). A pin can
// be dropped by hand too, and with no pin the place waits under "No location" until it gets one.
import { MapPinCheckInside } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import type { LatLon } from '../../../shared/contracts/core.ts'
import type { Suggestion } from '../../../shared/contracts/start.ts'
import { Button } from '../../ui/Button.tsx'
import { Notice } from '../../ui/Card.tsx'
import { Field } from '../../ui/Field.tsx'
import { Screen } from '../../ui/Screen.tsx'
import { useToast } from '../../ui/Toast.tsx'
import { MapMatches } from '../start/OnTheMap.tsx'
import { type DroppedPin, PinDrop } from './PinDrop.tsx'
import { copy } from './copy.ts'
import { useAddPlace } from './data.ts'

export function AddPlaceScreen() {
  const [name, setName] = useState('')
  const [pin, setPin] = useState<DroppedPin | null>(null)
  // The name as it stood when a thing was taken from the list: the list stays away until it changes.
  const [taken, setTaken] = useState<string>()
  const [found, setFound] = useState<LatLon>()
  const add = useAddPlace()
  const navigate = useNavigate()
  const toast = useToast()
  const named = name.trim() !== ''
  const take = (match: Suggestion) => {
    if (match.known) {
      toast({ text: copy.inListAlready(match.known.name) })
      void navigate(`/places/${match.known.id}`)
      return
    }
    const at = { lat: match.lat, lon: match.lon }
    setName(match.name)
    setTaken(match.name)
    setFound(at)
    setPin({ ...at, close: true })
  }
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
        <div className="flex flex-col gap-3">
          <Field label={copy.name} placeholder={copy.namePlaceholder} hint={copy.nameHint} value={name} onChange={setName} maxLength={200} autoComplete="off" />
          {name.trim() !== taken && <MapMatches text={name} onPick={take} />}
        </div>
        <PinDrop label={named ? name.trim() : copy.addPin} mapLabel={copy.locationMap} pin={pin} onPin={setPin} lookAt={found} />
      </div>
    </Screen>
  )
}
