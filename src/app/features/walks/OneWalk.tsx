// One walk: what its card said, the note, where the car went, and the ways to put it right.
import { clsx } from 'clsx'
import { MapPinned, PenLine, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import type { CardAnswers, WalkView } from '../../../shared/contracts/walks.ts'
import { dayName, distance } from '../../lib/format.ts'
import { Button, ButtonLink } from '../../ui/Button.tsx'
import { Card, ListGroup, ListRow } from '../../ui/Card.tsx'
import { uiCopy } from '../../ui/copy.ts'
import { type MapPin, MapView } from '../../ui/MapView.tsx'
import { Screen } from '../../ui/Screen.tsx'
import { ConfirmSheet } from '../../ui/Sheet.tsx'
import { Loaded } from '../../ui/States.tsx'
import { useToast } from '../../ui/Toast.tsx'
import { copy } from './copy.ts'
import { useRemoveWalk, useWalk } from './data.ts'
import { ratingIcons } from './RatingSlabs.tsx'
import { Retired } from './Retired.tsx'

export function OneWalk() {
  const { id = '' } = useParams()
  const walk = useWalk(id)
  if (walk.data) return <WalkRead walk={walk.data} />
  return (
    <Screen title={copy.oneTitle} back="/walks">
      <Loaded query={walk}>{() => null}</Loaded>
    </Screen>
  )
}

function WalkRead({ walk }: { walk: WalkView }) {
  const { place, card } = walk
  return (
    <Screen title={place?.name ?? copy.notIdentified} lead={walk.walked_on === null ? copy.beforeTheApp : dayName(walk.walked_on)} back="/walks" width="wide">
      <Retired walk={walk} />
      <div className="grid items-start gap-6 desk:grid-cols-2 desk:gap-8">
        <div className="flex flex-col gap-6">
          {walk.memo && !place && (
            <>
              <Said label={copy.memo}>{walk.memo}</Said>
              <p className="m-0 px-1 text-body text-soft">{copy.notIdentifiedAbout}</p>
            </>
          )}
          {card ? <Answers card={card} /> : place && <p className="m-0 px-1 text-lead text-soft">{copy.noCard}</p>}
          {card?.note && (
            <Said label={copy.note}>{card.note}</Said>
          )}
        </div>
        {place && (
          <div className="flex flex-col gap-6">
            <Where walk={walk} place={place} />
          </div>
        )}
      </div>
      <Actions walk={walk} />
    </Screen>
  )
}

/** The owner's own words, as they were typed. */
function Said({ label, children }: { label: string; children: string }) {
  return (
    <Card label={label}>
      <div className="flex flex-col gap-1.5">
        <h2 className="m-0 text-body font-normal text-soft">{label}</h2>
        <p className="m-0 text-lead whitespace-pre-line [overflow-wrap:anywhere]">{children}</p>
      </div>
    </Card>
  )
}

/** The rating large, and the other answers under it. One that was not given says so. */
function Answers({ card }: { card: CardAnswers }) {
  const Icon = ratingIcons[card.rating]
  const yesNo = (answer: boolean | null) => answer !== null && (answer ? copy.yes : copy.no)
  const answers: [string, string | false | null][] = [
    [copy.people, card.people && copy.peopleAnswers[card.people]],
    [copy.parking, card.parking && copy.parkingAnswers[card.parking]],
    [copy.access, yesNo(card.access_problem)],
    [copy.comeBack, yesNo(card.would_come_back)],
  ]
  return (
    <Card label={copy.cardLabel}>
      <div className="flex items-center gap-4">
        <span className={clsx('well flex size-15 shrink-0 items-center justify-center rounded-full', card.rating === 'never-again' ? 'text-stop' : 'text-beam-ink')}>
          <Icon aria-hidden size={31} strokeWidth={1.9} fill={card.rating === 'loved' ? 'currentColor' : 'none'} fillOpacity={0.22} />
        </span>
        <p className="wide m-0 text-title font-semibold">{copy.ratings[card.rating]}</p>
      </div>
      <dl className="m-0 flex flex-col">
        {answers.map(([label, value]) => (
          <div key={label} className="flex min-h-14 items-center justify-between gap-4 border-t border-line py-3 last:pb-0">
            <dt className="text-body text-soft">{label}</dt>
            <dd className={clsx('m-0 shrink-0 text-right', value ? 'text-lead font-semibold' : 'text-body text-dim')}>{value || copy.notAnswered}</dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}

function Where({ walk, place }: { walk: WalkView; place: NonNullable<WalkView['place']> }) {
  const spot = walk.parking_spot
  const pins: MapPin[] = []
  if (place.lat !== null && place.lon !== null) pins.push({ id: place.id, kind: 'place', lat: place.lat, lon: place.lon, label: place.name, tag: place.tag ?? undefined })
  if (spot) pins.push({ id: spot.id, kind: 'parking', lat: spot.lat, lon: spot.lon, label: uiCopy.parkingKinds[spot.kind] })
  return (
    <>
      {pins.length > 0 && <MapView label={copy.whereMap} pins={pins} />}
      <ListGroup>
        <ListRow
          to={`/places/${place.id}`}
          icon={MapPinned}
          title={copy.aboutPlace}
          about={pins.length === 0 ? copy.notOnMap : spot ? copy.parkedAt(uiCopy.parkingKinds[spot.kind], spot.walk_to_place_m === null ? null : distance(spot.walk_to_place_m)) : copy.noSpotSaid}
        />
      </ListGroup>
    </>
  )
}

function Actions({ walk }: { walk: WalkView }) {
  const [asking, setAsking] = useState(false)
  const navigate = useNavigate()
  const toast = useToast()
  const remove = useRemoveWalk(walk.id)
  const drop = () =>
    remove.mutate(
      { bringBack: false },
      {
        onSuccess: () => {
          toast({ text: copy.deleted })
          void navigate('/walks', { replace: true })
        },
        onError: (error) => {
          setAsking(false)
          toast({ text: error.message, tone: 'problem' })
        },
      },
    )
  // A walk with no place has nothing a card could speak of, and one from the seed stays.
  if (!walk.place && walk.origin === 'seed') return null
  return (
    <div className="flex flex-col gap-3 desk:flex-row">
      {walk.place && (
        <ButtonLink to={`/walks/${walk.id}/card`} kind="primary" size="large" wide icon={PenLine} className="desk:max-w-80">
          {walk.card ? copy.edit : copy.fillIn}
        </ButtonLink>
      )}
      {walk.origin === 'log' && (
        <Button kind="quiet" size="large" icon={Trash2} onClick={() => setAsking(true)}>
          {copy.delete}
        </Button>
      )}
      <ConfirmSheet open={asking} onClose={() => setAsking(false)} onConfirm={drop} title={copy.deleteTitle} confirm={copy.deleteConfirm} danger busy={remove.isPending}>
        {walk.place?.retired_reason === 'never-again' ? copy.deleteAboutRetired : copy.deleteAbout}
      </ConfirmSheet>
    </div>
  )
}
