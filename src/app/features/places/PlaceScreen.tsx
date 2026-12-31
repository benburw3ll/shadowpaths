// One place: what is there, whether the owner may walk it, where the car goes, and who says so.
import { CircleAlert, CircleCheck, CircleDashed, DoorOpen, Footprints, Layers2, type LucideIcon, Pencil, Plus, Radar, Route, Star, Undo2 } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { useParams } from 'react-router'
import type { Lack } from '../../../shared/contracts/core.ts'
import type { PlaceEvidence, PlaceSpot, PlaceView } from '../../../shared/contracts/places.ts'
import { sourceName } from '../../../shared/contracts/sources.ts'
import { dayName, distance, momentDay, pointText } from '../../lib/format.ts'
import { AlreadyBeenBadge, Badge, type Fact, FactList, IsolatedBadge, TrustStrip } from '../../ui/Badge.tsx'
import { Button, ButtonLink, IconButton } from '../../ui/Button.tsx'
import { Card, ListGroup, ListRow, Notice, SectionTitle } from '../../ui/Card.tsx'
import { CopyText } from '../../ui/CopyText.tsx'
import { type MapPin, MapView } from '../../ui/MapView.tsx'
import { tagIcon } from '../../ui/PlaceMark.tsx'
import { Screen } from '../../ui/Screen.tsx'
import { Loaded, Loading } from '../../ui/States.tsx'
import { useToast } from '../../ui/Toast.tsx'
import { uiCopy } from '../../ui/copy.ts'
import { AccessSheet, AddSpotSheet, DogsSheet, LocationSheet, WalkSheet, WayInSheet, WordsSheet } from './EditSheets.tsx'
import { CheckSheet, MergeSheet, RetireSheet } from './LeaveSheets.tsx'
import { copy } from './copy.ts'
import { type PlaceChange, changes, useChangePlace, useCheckPlace, usePlace } from './data.ts'

export function PlaceScreen() {
  const { id = '' } = useParams()
  const place = usePlace(id)
  if (place.data) return <OnePlace place={place.data} />
  return (
    <Screen title={copy.title} back="/places" width="wide">
      <Loaded query={place} loading={<Loading />}>
        {() => null}
      </Loaded>
    </Screen>
  )
}

/** "OpenStreetMap, checked Dec 12". */
const saidBy = ({ source, checked_at }: Pick<PlaceEvidence, 'source' | 'checked_at'>) => uiCopy.checkedOn(sourceName(source), momentDay(checked_at))

function pinsOf(place: PlaceView): MapPin[] {
  if (place.lat === null || place.lon === null) return []
  const pins: MapPin[] = [{ id: place.id, kind: 'place', lat: place.lat, lon: place.lon, label: place.name, tag: place.tags[0]?.slug }]
  for (const spot of place.spots) {
    if (spot.state === 'gone') continue
    pins.push({ id: spot.id, kind: 'parking', lat: spot.lat, lon: spot.lon, label: uiCopy.parkingKinds[spot.kind], note: spotStanding(spot).words })
    if (spot.entrance_lat !== null && spot.entrance_lon !== null) pins.push({ id: `${spot.id}-in`, kind: 'way-in', lat: spot.entrance_lat, lon: spot.entrance_lon, label: copy.wayIn, note: spot.entrance_note ?? undefined })
  }
  return pins
}

/** Whether a spot counts, in words. One that does not is never left to look as if it did. */
function spotStanding(spot: PlaceSpot): { words: string; icon: LucideIcon; tone: 'good' | 'care' } {
  if (spot.counts) return { words: spot.shown ? copy.spotShown : copy.spotCounts, icon: CircleCheck, tone: 'good' }
  return { words: spot.state === 'gone' ? copy.spotGone : spot.state === 'flagged' ? copy.spotFlagged : copy.spotUnsure, icon: CircleAlert, tone: 'care' }
}

const walkIn = (spot: PlaceSpot) => (spot.walk_to_place_m !== null ? copy.walkIn(distance(spot.walk_to_place_m)) : spot.reach === 'adjacent' ? copy.nextTo : undefined)

/** The sheet that is open, if one is. */
type Editing = { sheet: 'words' | Lack | 'retire' } | { sheet: 'way-in'; spot: PlaceSpot } | { sheet: 'merge'; first?: { id: string; name: string } }
type Edit = (editing: Editing) => void

function OnePlace({ place }: { place: PlaceView }) {
  const [editing, edit] = useState<Editing | null>(null)
  const check = useCheckPlace(place.id)
  const kept = place.state !== 'retired'
  const spot = place.spots.find((one) => one.shown)
  const pins = pinsOf(place)
  const located = pins.length > 0
  // A place that is another one under a second name has nothing of its own left to show.
  const own = place.state !== 'unlocated' && place.merged_into === null
  return (
    <Screen
      title={place.name}
      lead={place.summary ?? undefined}
      back="/places"
      width="wide"
      actions={kept && <IconButton icon={Pencil} label={copy.change(copy.words)} onClick={() => edit({ sheet: 'words' })} />}
      bottom={
        kept && (
          <ButtonLink kind="primary" size="large" wide icon={Footprints} to={`/walks/new?place=${place.id}${spot ? `&spot=${spot.id}` : ''}`}>
            {copy.log}
          </ButtonLink>
        )
      }
    >
      <div className="grid items-start gap-6 desk:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <Standing place={place} />
          {place.near[0] && <MaybeSame other={place.near[0]} edit={edit} />}
          {place.lacks.length > 0 && kept && <Lacks place={place} edit={edit} check={located ? check : undefined} />}
          {own && (
            <TrustStrip
              parking={spot?.kind ?? null}
              parkingNote={spot && walkIn(spot)}
              access={place.access}
              accessNote={place.evidence.access && copy.checked(momentDay(place.evidence.access.checked_at))}
              dogs={place.dogs}
              dogsNote={place.dogs_note ?? undefined}
            />
          )}
          <Badges place={place} />
          {located && <MapView label={copy.mapOf(place.name)} pins={pins} />}
          {own && <Parking place={place} edit={edit} />}
          {place.walks.length > 0 && <Walks place={place} />}
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          {own && <Facts place={place} edit={edit} check={place.lacks.length === 0 && kept ? check : undefined} />}
          {place.sources.length > 0 && <Sources place={place} />}
          {kept && (
            <ListGroup label={copy.offList}>
              <ListRow icon={Layers2} title={copy.same} about={copy.sameAbout} onPress={() => edit({ sheet: 'merge' })} />
              <ListRow icon={Undo2} title={copy.retire} about={copy.retireAbout} onPress={() => edit({ sheet: 'retire' })} />
            </ListGroup>
          )}
        </div>
      </div>
      {editing && <EditSheet editing={editing} place={place} pins={pins} onClose={() => edit(null)} />}
      {check.data && <CheckSheet result={check.data} onClose={check.reset} />}
    </Screen>
  )
}

function EditSheet({ editing, place, pins, onClose }: { editing: Editing; place: PlaceView; pins: readonly MapPin[]; onClose: () => void }) {
  const shared = { place, onClose }
  switch (editing.sheet) {
    case 'words':
      return <WordsSheet {...shared} />
    case 'location':
      return <LocationSheet {...shared} />
    case 'parking':
      return <AddSpotSheet {...shared} others={pins} />
    case 'access':
      return <AccessSheet {...shared} />
    case 'dogs':
      return <DogsSheet {...shared} />
    case 'walk-m':
      return <WalkSheet {...shared} />
    case 'way-in':
      return <WayInSheet {...shared} spot={editing.spot} others={pins} />
    case 'merge':
      return <MergeSheet {...shared} first={editing.first} />
    case 'retire':
      return <RetireSheet {...shared} />
  }
}

/** Another place stands close by under a different name. Only the owner can say whether it is this one. */
function MaybeSame({ other, edit }: { other: PlaceView['near'][number]; edit: Edit }) {
  return (
    <Notice>
      {copy.maybeSame(other.name, distance(other.distance_m))}
      <div className="mt-3 flex flex-wrap gap-2.5">
        <Button onClick={() => edit({ sheet: 'merge', first: other })}>{copy.isSame}</Button>
        <ButtonLink kind="quiet" to={`/places/${other.id}`}>
          {copy.look}
        </ButtonLink>
      </div>
    </Notice>
  )
}

function BringBack({ place }: { place: PlaceView }) {
  const change = useChangePlace(place.id)
  const toast = useToast()
  return (
    <>
      <Button icon={Undo2} busy={change.isPending} onClick={() => change.mutate(changes.bringBack(), { onSuccess: () => toast({ text: copy.broughtBack }) })}>
        {copy.bringBack}
      </Button>
      {change.isError && <span>{change.error.message}</span>}
    </>
  )
}

/** The one thing that keeps it from ever being a pick, said first. */
function Standing({ place }: { place: PlaceView }) {
  if (place.retired_reason !== null) {
    return (
      <Notice tone="stop">
        {copy.retired[place.retired_reason]}
        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          {place.merged_into && <ButtonLink to={`/places/${place.merged_into.id}`}>{copy.goTo(place.merged_into.name)}</ButtonLink>}
          <BringBack place={place} />
        </div>
      </Notice>
    )
  }
  if (place.access === 'view-only') return <Notice tone="care">{copy.viewOnly}</Notice>
  if (place.dogs === 'banned') return <Notice tone="care">{copy.noDogs}</Notice>
  return null
}

function Badges({ place }: { place: PlaceView }) {
  return (
    <div className="flex flex-wrap gap-2 empty:hidden">
      {place.walks.length > 0 && <AlreadyBeenBadge />}
      {place.tags.map(({ slug, label }) => (
        <Badge key={slug} icon={tagIcon(slug)} tone="beam">
          {label}
        </Badge>
      ))}
      {place.walk_m !== null && (
        <Badge icon={Route} tone="beam">
          {copy.walkSize(distance(place.walk_m))}
        </Badge>
      )}
      {place.state !== 'unlocated' && place.merged_into === null && <IsolatedBadge isolated={place.isolated} />}
      {place.standout && (
        <Badge icon={Star} tone="beam">
          {copy.standout}
        </Badge>
      )}
    </div>
  )
}

type Check = ReturnType<typeof useCheckPlace>

/** "Check it now". What it found opens in a sheet of its own. */
function CheckNow({ check }: { check: Check }) {
  return (
    <>
      {check.isError && <Notice tone="stop">{check.error.message}</Notice>}
      <Button wide icon={Radar} busy={check.isPending} onClick={() => check.mutate()}>
        {copy.check}
      </Button>
    </>
  )
}

/** Each thing it lacks is a button that settles it. */
function Lacks({ place, edit, check }: { place: PlaceView; edit: Edit; check?: Check }) {
  return (
    <Card label={copy.lacksTitle}>
      <div className="flex flex-col gap-1.5">
        <SectionTitle>{copy.lacksTitle}</SectionTitle>
        <p className="m-0 text-body text-soft">{copy.lacksLead}</p>
      </div>
      <ul className="m-0 grid list-none gap-3 p-0">
        {place.lacks.map((lack) => (
          <li key={lack}>
            <button
              type="button"
              // A spot, a rule or a size of a place that is nowhere yet has to wait for the pin.
              disabled={lack === 'parking' && place.lat === null}
              onClick={() => edit({ sheet: lack })}
              className="press glass-inner flex w-full items-center gap-3.5 rounded-control px-4 py-3 text-left text-ink disabled:opacity-60"
            >
              <CircleDashed aria-hidden size={26} strokeWidth={2} className="shrink-0 text-care" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-lead font-semibold">{copy.lacks[lack].title}</span>
                <span className="text-body text-soft">{lack === 'parking' && place.lat === null ? copy.pinFirst : copy.lacks[lack].about}</span>
              </span>
              {!(lack === 'parking' && place.lat === null) && <Plus aria-hidden size={24} strokeWidth={2.2} className="shrink-0 text-beam-ink" />}
            </button>
          </li>
        ))}
      </ul>
      {check && <CheckNow check={check} />}
    </Card>
  )
}

function Parking({ place, edit }: { place: PlaceView; edit: Edit }) {
  const kept = place.state !== 'retired'
  // The one a pick shows first, then the others that count, then the rest.
  const order = [...place.spots].sort((a, b) => Number(b.shown) - Number(a.shown) || Number(b.counts) - Number(a.counts))
  return (
    <Card label={copy.parking}>
      <SectionTitle>{copy.parking}</SectionTitle>
      {order.length === 0 && <p className="m-0 text-lead text-soft">{copy.noParking}</p>}
      <ul className="m-0 flex list-none flex-col gap-5 p-0 [&>li+li]:border-t [&>li+li]:border-line [&>li+li]:pt-5">
        {order.map((spot) => (
          <Spot key={spot.id} spot={spot}>
            {kept && <SpotActions place={place} spot={spot} edit={edit} />}
          </Spot>
        ))}
      </ul>
      {kept && place.lat !== null && (
        <Button wide icon={Plus} onClick={() => edit({ sheet: 'parking' })}>
          {copy.addSpot}
        </Button>
      )}
    </Card>
  )
}

function Line({ icon: Icon, children }: { icon?: LucideIcon; children: ReactNode }) {
  return (
    <p className="m-0 flex items-start gap-2 text-body text-soft">
      {Icon && <Icon aria-hidden size={20} strokeWidth={2.1} className="mt-0.5 shrink-0 text-beam-ink" />}
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
    </p>
  )
}

/** What the owner can say about a spot. The one that would make it count comes first. */
function SpotActions({ place, spot, edit }: { place: PlaceView; spot: PlaceSpot; edit: Edit }) {
  const change = useChangePlace(place.id)
  const toast = useToast()
  const say = (what: PlaceChange) => change.mutate(what, { onSuccess: () => toast({ text: copy.saved }) })
  return (
    <>
      {!spot.counts && (
        <Button wide icon={CircleCheck} busy={change.isPending} onClick={() => say(changes.spot(spot.id, { state: 'works' }))}>
          {copy.spotWorks}
        </Button>
      )}
      <div className="-ml-4 flex flex-wrap">
        {spot.counts && !spot.shown && (
          <Button kind="quiet" onClick={() => say(changes.spot(spot.id, { preferred: true }))}>
            {copy.spotPrefer}
          </Button>
        )}
        {spot.state !== 'gone' && (
          <>
            <Button kind="quiet" onClick={() => edit({ sheet: 'way-in', spot })}>
              {spot.entrance_lat === null ? copy.setWayIn : copy.changeWayIn}
            </Button>
            <Button kind="quiet" onClick={() => say(changes.spot(spot.id, { state: 'gone' }))}>
              {copy.spotNotThere}
            </Button>
          </>
        )}
      </div>
      {change.isError && <Notice tone="stop">{change.error.message}</Notice>}
    </>
  )
}

function Spot({ spot, children }: { spot: PlaceSpot; children?: ReactNode }) {
  const { words, icon, tone } = spotStanding(spot)
  return (
    <li className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="text-lead font-semibold">{uiCopy.parkingKinds[spot.kind]}</span>
        <Badge icon={icon} tone={tone}>
          {words}
        </Badge>
      </div>
      {walkIn(spot) && <Line icon={Footprints}>{walkIn(spot)}</Line>}
      {spot.entrance_lat !== null && <Line icon={DoorOpen}>{copy.wayInAt(spot.entrance_note)}</Line>}
      {spot.note && <Line>{spot.note}</Line>}
      <p className="m-0 text-note text-dim">
        <EvidenceLink evidence={{ ...spot, source: spot.said_by }} />
      </p>
      <CopyText label={copy.point} text={pointText(spot.lat, spot.lon)} />
      {children}
    </li>
  )
}

/** Who says so and when, as a link where there is something to read. */
function EvidenceLink({ evidence }: { evidence: PlaceEvidence }) {
  if (evidence.evidence_url === null) return saidBy(evidence)
  return (
    <a href={evidence.evidence_url} rel="noreferrer" className="text-beam-ink underline decoration-1 underline-offset-4">
      {saidBy(evidence)}
    </a>
  )
}

function factsOf(place: PlaceView, edit: Edit): Fact[] {
  const { evidence } = place
  const fact = (label: string, value: string, from: PlaceEvidence | null, change?: { sheet: Lack; note?: string | null }): Fact => ({
    label,
    value: (
      <span className="flex items-start justify-between gap-3">
        <span className="min-w-0">
          {value}
          {(change?.note ?? from?.evidence_note) && <span className="block text-body font-normal text-soft">{change?.note ?? from?.evidence_note}</span>}
        </span>
        {change && place.state !== 'retired' && <IconButton icon={Pencil} kind="quiet" className="-mt-5 -mr-2" label={copy.change(label.toLowerCase())} onClick={() => edit({ sheet: change.sheet })} />}
      </span>
    ),
    source: from ? saidBy(from) : undefined,
    href: from?.evidence_url ?? undefined,
  })
  /** What it lacks has its own list, so it is not said twice. */
  const known = (lack: Lack, one: Fact) => (place.lacks.includes(lack) && place.state !== 'retired' ? [] : [one])
  return [
    ...(place.lat !== null && place.lon !== null ? [fact(copy.location, pointText(place.lat, place.lon), evidence.location, { sheet: 'location' })] : []),
    ...known('access', fact(uiCopy.access, uiCopy.accessValues[place.access], evidence.access, { sheet: 'access' })),
    ...known('dogs', fact(uiCopy.dogs, uiCopy.dogsValues[place.dogs], evidence.dogs, { sheet: 'dogs', note: place.dogs_note })),
    ...known('walk-m', fact(copy.walking, place.walk_m === null ? uiCopy.notKnown : copy.walkSize(distance(place.walk_m)), evidence['walk-m'], { sheet: 'walk-m' })),
    ...(evidence.isolated ? [fact(uiCopy.isolated, copy.isolatedAnswers[place.isolated], evidence.isolated)] : []),
    ...(place.land_kind ? [{ label: copy.land, value: copy.landKinds[place.land_kind] }] : []),
  ]
}

function Facts({ place, edit, check }: { place: PlaceView; edit: Edit; check?: Check }) {
  return (
    <Card label={copy.facts}>
      <SectionTitle>{copy.facts}</SectionTitle>
      <FactList facts={factsOf(place, edit)} />
      {check && <CheckNow check={check} />}
    </Card>
  )
}

function Sources({ place }: { place: PlaceView }) {
  return (
    <section aria-label={copy.sources} className="flex flex-col gap-3">
      <div className="px-1">
        <SectionTitle>{copy.sources}</SectionTitle>
      </div>
      <ListGroup label={copy.sources}>
        {place.sources.map(({ source, name, url, last_seen_at }) => (
          <ListRow
            key={`${source} ${url ?? name}`}
            title={sourceName(source)}
            about={[name && name !== place.name ? copy.callsIt(name) : undefined, copy.seen(momentDay(last_seen_at))].filter(Boolean).join('. ')}
            href={url ?? undefined}
          />
        ))}
      </ListGroup>
    </section>
  )
}

function Walks({ place }: { place: PlaceView }) {
  return (
    <Card label={copy.walks}>
      <SectionTitle>{copy.walks}</SectionTitle>
      <ul className="m-0 flex list-none flex-col gap-4 p-0 [&>li+li]:border-t [&>li+li]:border-line [&>li+li]:pt-4">
        {place.walks.map((walk) => (
          <li key={walk.id} className="flex flex-col gap-1">
            <span className="flex items-baseline justify-between gap-4">
              <span className="text-lead font-semibold">{walk.walked_on ? dayName(walk.walked_on) : copy.noDay}</span>
              {walk.rating && <span className="text-body text-soft">{copy.ratings[walk.rating]}</span>}
            </span>
            {walk.memo && <span className="text-body text-soft [overflow-wrap:anywhere]">{walk.memo}</span>}
          </li>
        ))}
      </ul>
    </Card>
  )
}
