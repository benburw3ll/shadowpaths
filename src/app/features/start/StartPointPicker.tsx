// Choosing a start point: type an address and look it up, or drop a pin. Used to set Home, to move
// it, and by the ask screen to add another start point:
//
//   const add = useAddStartPoint()
//   <StartPointPicker confirm="Start from here" busy={add.isPending} error={add.error} onPick={(p) => add.mutate(p)} />
//
// Nothing is looked up while the owner types, and a pin calls no lookup at all.
import { Check, House, MapPin, Pencil, Search } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import type { LatLon } from '../../../shared/contracts/core.ts'
import type { LookupMatch, NewStartPoint } from '../../../shared/contracts/start.ts'
import { newId } from '../../../shared/ids.ts'
import { Button } from '../../ui/Button.tsx'
import { Card, ListGroup, ListRow, Notice } from '../../ui/Card.tsx'
import { Field } from '../../ui/Field.tsx'
import { MapView } from '../../ui/MapView.tsx'
import { copy } from './copy.ts'
import { useLookup } from './data.ts'

export interface StartPointPickerProps {
  /** The words on the button that saves, such as "Set Home here". */
  confirm: string
  /** What the point is called. Left out, the owner is asked. */
  label?: string
  busy?: boolean
  /** What went wrong with the save, if it did. */
  error?: Error | null
  onPick: (point: NewStartPoint) => void
  /** Which step shows, so a screen can make room for the map. */
  onStep?: (at: PickerStep) => void
}

export type PickerStep = Step['at']

type Step =
  | { at: 'type' }
  | { at: 'choose'; matches: LookupMatch[] }
  | {
      at: 'map'
      /** The answer that was chosen. Null when the pin was dropped by hand. */
      match: LookupMatch | null
      /** With its own id, so a save that is sent twice lands once and a moved pin is a new point. */
      point: (LatLon & { id: string; close: boolean }) | null
    }

/** The street of "1 Example Street, Sampletown". */
const streetOf = (address: string) => address.split(',')[0]!.trim()

export function StartPointPicker({ confirm, label, busy, error, onPick, onStep }: StartPointPickerProps) {
  const [step, showStep] = useState<Step>({ at: 'type' })
  const [address, setAddress] = useState('')
  const [name, setName] = useState('')
  const [wrong, setWrong] = useState<string>()
  const lookup = useLookup()

  const setStep = (next: Step) => {
    showStep(next)
    onStep?.(next.at)
  }
  const choose = (match: LookupMatch) => {
    setName(streetOf(match.address))
    setStep({ at: 'map', match, point: { lat: match.lat, lon: match.lon, id: newId(), close: true } })
  }
  const dropPin = () => {
    setName(copy.droppedPin)
    setWrong(undefined)
    setStep({ at: 'map', match: null, point: null })
  }
  const lookUp = (event: FormEvent) => {
    event.preventDefault()
    if (lookup.isPending) return
    if (address.trim().length < 3) {
      setWrong(copy.tooShort)
      return
    }
    setWrong(undefined)
    lookup.mutate(address.trim(), {
      onSuccess: ({ matches }) => {
        if (matches.length === 0) setWrong(copy.noMatch)
        else if (matches.length === 1) choose(matches[0]!)
        else setStep({ at: 'choose', matches })
      },
      onError: (failure) => setWrong(failure.message),
    })
  }

  if (step.at === 'type') {
    return (
      <div className="settle flex flex-col gap-5">
        <Card label={copy.address}>
          <form onSubmit={lookUp} className="m-0 flex flex-col gap-5">
            <Field
              label={copy.address}
              icon={MapPin}
              value={address}
              onChange={(text) => {
                setAddress(text)
                setWrong(undefined)
              }}
              placeholder={copy.addressExample}
              hint={copy.addressHint}
              error={wrong}
              autoComplete="street-address"
              enterKeyHint="search"
            />
            <Button type="submit" kind="primary" size="large" wide icon={Search} busy={lookup.isPending}>
              {copy.lookUp}
            </Button>
          </form>
        </Card>
        <div aria-hidden className="flex items-center gap-4 px-2 text-body text-dim before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
          {copy.or}
        </div>
        <ListGroup>
          <ListRow icon={MapPin} title={copy.dropInstead} about={copy.dropAbout} onPress={dropPin} />
        </ListGroup>
      </div>
    )
  }

  if (step.at === 'choose') {
    return (
      <div className="settle flex flex-col gap-5">
        <h2 className="wide m-0 px-1 text-title font-semibold">{copy.whichOne}</h2>
        <ListGroup label={copy.whichOne}>
          {step.matches.map((match) => (
            <ListRow key={match.address} icon={House} title={streetOf(match.address)} about={match.address.split(',').slice(1).join(',').trim()} onPress={() => choose(match)} />
          ))}
        </ListGroup>
        <Button kind="quiet" icon={Pencil} onClick={() => setStep({ at: 'type' })}>
          {copy.notThese}
        </Button>
      </div>
    )
  }

  const { match, point } = step
  const say = match ? copy.isThisIt : !point ? copy.tapMap : point.close ? copy.gotIt : copy.tapNearer
  const calledIt = label ?? name.trim()
  return (
    <div className="settle flex flex-col gap-4">
      <div className="flex min-h-13 flex-col justify-center gap-0.5 px-1">
        {match && <p className="m-0 text-lead font-semibold">{match.address}</p>}
        <p aria-live="polite" className={match ? 'm-0 text-body text-soft' : 'm-0 text-lead font-medium'}>
          {say}
        </p>
      </div>
      <MapView
        label={copy.mapLabel}
        size="tall"
        pins={point ? [{ id: 'chosen', kind: 'start', lat: point.lat, lon: point.lon, label: match ? streetOf(match.address) : (label ?? copy.droppedPin) }] : []}
        onDrop={(at, close) => setStep({ at: 'map', match, point: { ...at, id: newId(), close } })}
      />
      {label === undefined && <Field label={copy.callIt} value={name} onChange={setName} maxLength={60} />}
      {error && <Notice tone="stop">{error.message}</Notice>}
      <div className="flex flex-col gap-1.5">
        <Button
          kind="primary"
          size="large"
          wide
          icon={Check}
          busy={busy}
          disabled={!point?.close || calledIt === ''}
          onClick={() => {
            if (point) onPick({ id: point.id, label: calledIt, lat: point.lat, lon: point.lon, address_text: match?.address ?? null })
          }}
        >
          {confirm}
        </Button>
        <Button kind="quiet" icon={Pencil} onClick={() => setStep({ at: 'type' })}>
          {copy.typeInstead}
        </Button>
      </div>
    </div>
  )
}
