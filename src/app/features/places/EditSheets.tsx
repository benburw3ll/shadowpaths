// The sheets that settle one fact of a place in the owner's own word. Each asks one thing, and what
// is saved wins over every data set (docs/adr/0004, decision 5).
import { MapPinCheckInside, Star } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import type { Access, Dogs, ParkingKind } from '../../../shared/contracts/core.ts'
import type { EditPlace, PlaceSpot, PlaceView } from '../../../shared/contracts/places.ts'
import { Button } from '../../ui/Button.tsx'
import { Notice } from '../../ui/Card.tsx'
import { Chip, ChipGroup } from '../../ui/Chip.tsx'
import { Segmented, Toggle } from '../../ui/Choice.tsx'
import { Dial } from '../../ui/Dial.tsx'
import { Field, TextArea } from '../../ui/Field.tsx'
import type { MapPin } from '../../ui/MapView.tsx'
import { tagIcon } from '../../ui/PlaceMark.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import { useToast } from '../../ui/Toast.tsx'
import { uiCopy } from '../../ui/copy.ts'
import { type DroppedPin, PinDrop } from './PinDrop.tsx'
import { copy } from './copy.ts'
import { type PlaceChange, changes, useChangePlace, usePlaceCounts } from './data.ts'

interface SheetFor {
  place: PlaceView
  onClose: () => void
}

/** A sheet with one thing to save. It closes once it is saved, and says so. */
function SaveSheet({
  place,
  onClose,
  title,
  change,
  save = copy.save,
  danger,
  children,
  extra,
}: SheetFor & { title: string; /** Null while there is nothing that could be saved. */ change: PlaceChange | null; save?: string; danger?: boolean; children: ReactNode; extra?: (run: (change: PlaceChange) => void) => ReactNode }) {
  const saving = useChangePlace(place.id)
  const toast = useToast()
  const run = (what: PlaceChange) =>
    saving.mutate(what, {
      onSuccess: () => {
        toast({ text: copy.saved })
        onClose()
      },
    })
  return (
    <Sheet
      open
      onClose={onClose}
      title={title}
      actions={
        <>
          {saving.isError && <Notice tone="stop">{saving.error.message}</Notice>}
          <Button kind={danger ? 'danger' : 'primary'} size="large" wide disabled={change === null} busy={saving.isPending} onClick={() => change && run(change)}>
            {save}
          </Button>
          {extra?.(run)}
        </>
      }
    >
      {children}
    </Sheet>
  )
}

/** Its name, what is there, and its kinds. */
export function WordsSheet({ place, onClose }: SheetFor) {
  const [name, setName] = useState(place.name)
  const [summary, setSummary] = useState(place.summary ?? '')
  const [tags, setTags] = useState(place.tags.map((tag) => tag.slug))
  const [standout, setStandout] = useState(place.standout)
  const counts = usePlaceCounts()
  const had = place.tags.map((tag) => tag.slug)
  // Only what was changed is sent: the rest may be another's word, and stays that.
  const edit: EditPlace = {
    ...(name.trim() !== place.name && { name }),
    ...(summary !== (place.summary ?? '') && { summary }),
    ...((tags.length !== had.length || tags.some((slug) => !had.includes(slug))) && { tags }),
    ...(standout !== place.standout && { standout }),
  }
  return (
    <SaveSheet place={place} onClose={onClose} title={copy.wordsTitle} change={name.trim() === '' || Object.keys(edit).length === 0 ? null : changes.edit(edit)}>
      <Field label={copy.name} value={name} onChange={setName} maxLength={200} autoComplete="off" />
      <TextArea label={copy.summary} hint={copy.summaryHint} value={summary} onChange={setSummary} maxLength={4000} />
      {counts.data && (
        <ChipGroup label={copy.kind}>
          {counts.data.tags.map(({ slug, label }) => (
            <Chip key={slug} icon={tagIcon(slug)} on={tags.includes(slug)} onPress={() => setTags(tags.includes(slug) ? tags.filter((other) => other !== slug) : [...tags, slug])}>
              {label}
            </Chip>
          ))}
        </ChipGroup>
      )}
      <Toggle icon={Star} label={copy.standout} about={copy.standoutAbout} on={standout} onChange={setStandout} />
    </SaveSheet>
  )
}

const ACCESS: readonly Access[] = ['walkable', 'unknown', 'view-only', 'private']

/** Lines the owner would type anyway, one tap away. */
function Lines({ lines, onPick }: { lines: readonly string[]; onPick: (line: string) => void }) {
  return (
    <div className="-mt-3 flex flex-wrap gap-2.5">
      {lines.map((line) => (
        <Chip key={line} onPress={() => onPick(line)}>
          {line}
        </Chip>
      ))}
    </div>
  )
}

export function AccessSheet({ place, onClose }: SheetFor) {
  const [access, setAccess] = useState<Access | null>(place.access === 'unknown' ? null : place.access)
  const [note, setNote] = useState('')
  const isPrivate = access === 'private'
  return (
    <SaveSheet place={place} onClose={onClose} title={copy.accessTitle} danger={isPrivate} save={isPrivate ? copy.retireForGood : copy.save} change={access === null || note.trim() === '' ? null : changes.edit({ access: { value: access, note } })}>
      <ChipGroup label={copy.accessTitle} hideLabel>
        {ACCESS.map((value) => (
          <Chip key={value} on={access === value} onPress={() => setAccess(value)}>
            {uiCopy.accessValues[value]}
          </Chip>
        ))}
      </ChipGroup>
      {isPrivate ? <Notice tone="stop">{copy.privateMeans}</Notice> : access === 'view-only' && <Notice tone="care">{copy.viewOnly}</Notice>}
      <Field label={copy.howKnown} value={note} onChange={setNote} maxLength={500} autoComplete="off" />
      <Lines lines={isPrivate ? copy.privateLines : copy.accessLines} onPick={setNote} />
    </SaveSheet>
  )
}

export function DogsSheet({ place, onClose }: SheetFor) {
  const [dogs, setDogs] = useState<Dogs | undefined>(place.dogs === 'unknown' ? undefined : place.dogs)
  const [note, setNote] = useState(place.dogs_note ?? '')
  return (
    <SaveSheet place={place} onClose={onClose} title={copy.dogsTitle} change={dogs === undefined ? null : changes.edit({ dogs: { value: dogs, note } })}>
      <Segmented label={copy.dogsTitle} hideLabel options={(['allowed', 'banned', 'unknown'] as const).map((value) => ({ value, label: uiCopy.dogsValues[value] }))} value={dogs} onChange={setDogs} />
      {dogs === 'banned' && <Notice tone="care">{copy.noDogs}</Notice>}
      <Field label={copy.dogsNote} value={note} onChange={setNote} maxLength={500} autoComplete="off" />
      <Lines lines={copy.dogsLines} onPick={setNote} />
    </SaveSheet>
  )
}

const METRES_PER_MILE = 1609.344
const STEP = 0.25

export function WalkSheet({ place, onClose }: SheetFor) {
  const [miles, setMiles] = useState(place.walk_m === null ? 1 : Math.min(12, Math.max(STEP, Math.round(place.walk_m / METRES_PER_MILE / STEP) * STEP)))
  return (
    <SaveSheet place={place} onClose={onClose} title={copy.walkTitle} change={changes.edit({ walk_m: Math.round(miles * METRES_PER_MILE) })}>
      <Dial label={copy.walkTitle} value={miles} onChange={setMiles} min={STEP} max={12} step={STEP} major={1} unit="mi" caption={copy.walkCaption} presets={[0.5, 1, 2, 4]} />
    </SaveSheet>
  )
}

export function LocationSheet({ place, onClose }: SheetFor) {
  const [pin, setPin] = useState<DroppedPin | null>(null)
  const here: MapPin[] = place.lat !== null && place.lon !== null && pin === null ? [{ id: place.id, kind: 'place', lat: place.lat, lon: place.lon, label: place.name, tag: place.tags[0]?.slug }] : []
  return (
    <SaveSheet place={place} onClose={onClose} title={copy.locationTitle} save={copy.locationSave} change={pin?.close ? changes.edit({ point: { lat: pin.lat, lon: pin.lon } }) : null}>
      <PinDrop label={place.name} mapLabel={copy.locationMap} pin={pin} onPin={setPin} others={here} find={place.name} />
    </SaveSheet>
  )
}

const KINDS: readonly ParkingKind[] = ['lot', 'street', 'pull-off']

export function AddSpotSheet({ place, others, onClose }: SheetFor & { others: readonly MapPin[] }) {
  const [pin, setPin] = useState<DroppedPin | null>(null)
  const [kind, setKind] = useState<ParkingKind>()
  const [note, setNote] = useState('')
  return (
    <SaveSheet place={place} onClose={onClose} title={copy.spotTitle} save={copy.spotSave} change={pin?.close && kind ? changes.addSpot({ lat: pin.lat, lon: pin.lon, kind, note }) : null}>
      <PinDrop label={copy.spotPin} kind="parking" mapLabel={copy.spotMap} pin={pin} onPin={setPin} others={others} ask={copy.spotAsk} />
      <Segmented label={copy.spotKind} options={KINDS.map((value) => ({ value, label: uiCopy.parkingKinds[value] }))} value={kind} onChange={setKind} />
      <Field label={copy.spotNote} placeholder={copy.spotNoteHint} value={note} onChange={setNote} maxLength={500} autoComplete="off" />
    </SaveSheet>
  )
}

export function WayInSheet({ place, spot, others, onClose }: SheetFor & { spot: PlaceSpot; others: readonly MapPin[] }) {
  const set = spot.entrance_lat !== null && spot.entrance_lon !== null
  const [pin, setPin] = useState<DroppedPin | null>(set ? { lat: spot.entrance_lat!, lon: spot.entrance_lon!, close: true } : null)
  const [note, setNote] = useState(spot.entrance_note ?? '')
  return (
    <SaveSheet
      place={place}
      onClose={onClose}
      title={copy.wayInTitle}
      save={copy.save}
      change={pin?.close ? changes.spot(spot.id, { way_in: { lat: pin.lat, lon: pin.lon, note } }) : null}
      extra={(run) =>
        set && (
          <Button kind="quiet" wide onClick={() => run(changes.spot(spot.id, { way_in: null }))}>
            {copy.wayInClear}
          </Button>
        )
      }
    >
      <PinDrop label={copy.wayIn} kind="way-in" mapLabel={copy.wayInMap} pin={pin} onPin={setPin} others={others.filter((other) => other.id !== `${spot.id}-in`)} ask={copy.wayInAsk} />
      <Field label={copy.wayInNote} placeholder={copy.wayInNoteHint} icon={MapPinCheckInside} value={note} onChange={setNote} maxLength={500} autoComplete="off" />
    </SaveSheet>
  )
}
