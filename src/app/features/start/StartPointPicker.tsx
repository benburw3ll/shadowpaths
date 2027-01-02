// Choosing a start point: type an address and look it up, or drop a pin. Used to set Home, to move
// it, and by the ask screen to add another start point:
//
//   const add = useAddStartPoint()
//   <StartPointPicker confirm="Start from here" busy={add.isPending} error={add.error} onPick={(p) => add.mutate(p)} />
//
// Once the words read like a street address, the exact addresses are listed under the box, with no
// press of Look up. They come from the address lookup through the Worker: this device never sends
// a start point's address to the map's search (docs/adr/0011). A pin calls no lookup at all. An
// address that was found is confirmed by its words, with no map: a map
// of it would tell the tile service where Home is (docs/adr/0005, decision 9). It opens there only
// when the owner asks to move the pin.
import { Check, House, MapPin, Pencil, Search } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import type { LatLon } from '../../../shared/contracts/core.ts'
import { type LookupMatch, type NewStartPoint, addressOf } from '../../../shared/contracts/start.ts'
import { newId } from '../../../shared/ids.ts'
import { Button } from '../../ui/Button.tsx'
import { Card, ListGroup, ListRow, Notice } from '../../ui/Card.tsx'
import { Field } from '../../ui/Field.tsx'
import { MapView } from '../../ui/MapView.tsx'
import { copy } from './copy.ts'
import { useLookup } from './data.ts'
import { MapMatches } from './OnTheMap.tsx'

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
  /** The id is the point's own: a save that is sent twice lands once. */
  | { at: 'confirm'; match: LookupMatch; id: string }
  | {
      at: 'map'
      /** The address the pin stands at. Null when it was dropped by hand, or moved away from it. */
      match: LookupMatch | null
      /** With its own id, as above. A moved pin is a new point. */
      point: (LatLon & { id: string; close: boolean }) | null
    }

/** The street of "1 Example Street, Sampletown". */
const streetOf = (address: string) => address.split(',')[0]!.trim()
/** And the rest of it. */
const townOf = (address: string) => address.split(',').slice(1).join(',').trim()

/** How far a pin may be moved before the address it came from no longer says where it is. */
const SAME_ADDRESS_M = 500
const M_PER_DEGREE = 111_320

function leftTheAddress(match: LatLon, pin: LatLon): boolean {
  const up = pin.lat - match.lat
  const across = (pin.lon - match.lon) * Math.cos((match.lat * Math.PI) / 180)
  return Math.hypot(up, across) * M_PER_DEGREE > SAME_ADDRESS_M
}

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
    // An answer still on its way would take the place of the one chosen.
    lookup.reset()
    setWrong(undefined)
    setName(streetOf(match.address))
    setStep({ at: 'confirm', match, id: newId() })
  }
  const dropPin = () => {
    // An answer still on its way would take the place of the pin.
    lookup.reset()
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
            <MapMatches text={address} inset addressesOnly onPick={(found) => choose({ address: addressOf(found), lat: found.lat, lon: found.lon })} />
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
            <ListRow key={match.address} icon={House} title={streetOf(match.address)} about={townOf(match.address)} onPress={() => choose(match)} />
          ))}
        </ListGroup>
        <Button kind="quiet" icon={Pencil} onClick={() => setStep({ at: 'type' })}>
          {copy.notThese}
        </Button>
      </div>
    )
  }

  const calledIt = label ?? name.trim()
  const nameField = label === undefined && <Field label={copy.callIt} value={name} onChange={setName} maxLength={60} />
  const problem = error && <Notice tone="stop">{error.message}</Notice>
  const save = (point: LatLon & { id: string }, match: LookupMatch | null) => onPick({ id: point.id, label: calledIt, lat: point.lat, lon: point.lon, address_text: match?.address ?? null })

  if (step.at === 'confirm') {
    const { match, id } = step
    const { lat, lon } = match
    return (
      <div className="settle flex flex-col gap-5">
        <h2 className="wide m-0 px-1 text-title font-semibold">{copy.isThisIt}</h2>
        <Card label={copy.isThisIt}>
          <div className="flex items-center gap-4">
            <House aria-hidden size={28} strokeWidth={1.9} className="shrink-0 text-beam-ink" />
            <p className="m-0 flex min-w-0 flex-col gap-0.5">
              <span className="text-title font-semibold [overflow-wrap:anywhere]">{streetOf(match.address)}</span>
              <span className="text-lead text-soft">{townOf(match.address)}</span>
            </p>
          </div>
          {nameField}
          {problem}
          <Button kind="primary" size="large" wide icon={Check} busy={busy} disabled={calledIt === ''} onClick={() => save({ lat, lon, id }, match)}>
            {confirm}
          </Button>
        </Card>
        <ListGroup>
          <ListRow icon={MapPin} title={copy.movePin} about={copy.movePinAbout} onPress={() => setStep({ at: 'map', match, point: { lat, lon, id, close: true } })} />
          <ListRow icon={Pencil} title={copy.typeAnother} onPress={() => setStep({ at: 'type' })} />
        </ListGroup>
      </div>
    )
  }

  const { match, point } = step
  const say = !point ? copy.tapMap : !point.close ? copy.tapNearer : match ? copy.tapToMove : copy.gotIt
  const drop = (at: LatLon, close: boolean) => {
    const still = match && !leftTheAddress(match, at) ? match : null
    if (match && !still) setName((was) => (was === streetOf(match.address) ? copy.droppedPin : was))
    setStep({ at: 'map', match: still, point: { ...at, id: newId(), close } })
  }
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
        pins={point?.close ? [{ id: 'chosen', kind: 'start', lat: point.lat, lon: point.lon, label: match ? streetOf(match.address) : (label ?? copy.droppedPin) }] : []}
        onDrop={drop}
      />
      {nameField}
      {problem}
      <div className="flex flex-col gap-1.5">
        <Button
          kind="primary"
          size="large"
          wide
          icon={Check}
          busy={busy}
          disabled={!point?.close || calledIt === ''}
          onClick={() => {
            if (point) save(point, match)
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
