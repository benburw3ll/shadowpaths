// The picks of the last ask, and the one place the owner chose. Both are read from this device, so
// they open the same with a signal and without.
import { Bookmark, BookmarkX, RotateCw, SearchX, SlidersHorizontal } from 'lucide-react'
import { useNavigate } from 'react-router'
import type { ShownPlace } from '../../../shared/contracts/ask.ts'
import type { Ask } from '../../../shared/contracts/core.ts'
import { ago, minutes } from '../../lib/format.ts'
import { Button, ButtonLink } from '../../ui/Button.tsx'
import { ListGroup, ListRow, Notice, SectionTitle } from '../../ui/Card.tsx'
import { uiCopy } from '../../ui/copy.ts'
import { type MapPin, MapView } from '../../ui/MapView.tsx'
import { Screen } from '../../ui/Screen.tsx'
import { EmptyState, Loading, NoSignal } from '../../ui/States.tsx'
import { useToast } from '../../ui/Toast.tsx'
import { DigButton } from '../digs/DigButton.tsx'
import type { DriveRun } from '../drive/data.ts'
import { copy } from './copy.ts'
import { useChoose, useChosenPick, useForget, useLastPicks, useRunAsk } from './data.ts'
import { DriveWork } from './DriveWork.tsx'
import { PlaceCard, driveText } from './PlaceCard.tsx'

/** Where the car goes for a place, as a pin. The bubble names the place, since the pins lie apart. */
const parkingPin = ({ place_id, name, spot }: ShownPlace): MapPin => ({
  id: spot.id,
  kind: 'parking',
  lat: spot.lat,
  lon: spot.lon,
  label: name,
  note: copy.parkingAt(uiCopy.parkingKinds[spot.kind]),
  to: `/places/${place_id}`,
})

/** Choosing a place, and taking the choice back. */
function useChoice() {
  const chosen = useChosenPick()
  const choose = useChoose()
  const forget = useForget()
  const toast = useToast()
  const drop = async () => {
    if (chosen.data) toast({ text: copy.forgotten, onUndo: await forget(chosen.data) })
  }
  return {
    chosen: chosen.data ?? null,
    drop,
    press: (askId: string, ask: Ask, place: ShownPlace) => {
      if (chosen.data?.value.place.place_id === place.place_id) void drop()
      else choose.mutate({ ask_id: askId, ask, place }, { onSuccess: ({ kept }) => toast(kept ? { text: copy.choseIt } : { text: copy.notKept, tone: 'problem' }) })
    },
  }
}

interface PicksViewProps {
  /** With no signal there is no form to go back to and nothing to ask again. */
  offline?: boolean
  onRetry?: () => void
  /** What was kept is being checked, so it is not shown yet. */
  checking: boolean
  /** How things stand while there is a signal. */
  now?: {
    /** The start point the drives below are measured from. */
    start: string
    drives: DriveRun
    /** Parking spots with no drive yet. */
    todo: number | undefined
    /** An earlier ask, as it can be made today. */
    today: (ask: Ask) => Ask
  }
}

export function PicksView({ offline, onRetry, checking, now }: PicksViewProps) {
  const last = useLastPicks()
  const again = useRunAsk()
  const { chosen, press } = useChoice()
  const title = offline ? copy.lastTitle : copy.picksTitle
  const back = offline ? undefined : '/'

  if (!last.data || checking) {
    return (
      <Screen title={title} back={back} width="wide">
        {!last.isFetched || checking ? (
          <Loading />
        ) : (
          <>
            {chosen && <ChosenRow place={chosen.value.place} />}
            {offline ? <NoSignal onRetry={onRetry} /> : <EmptyState icon={SearchX} title={copy.noPicksTitle} action={<Change />} />}
          </>
        )}
      </Screen>
    )
  }

  const answer = last.data.value
  const { ask, band, notes } = answer
  const picks = [...answer.picks, ...answer.wildcards]
  const beside = [...answer.already_been, ...answer.extras]
  const all = [...picks, ...beside]
  const when = ago(answer.created_at)
  const card = (place: ShownPlace, folds?: boolean) => (
    <PlaceCard key={place.place_id} place={place} ask={ask} folds={folds} chosen={chosen?.value.place.place_id === place.place_id} onChoose={() => press(answer.id, ask, place)} />
  )
  // Drives that came after this ask may put more places in reach.
  const moreNow = now !== undefined && now.start === ask.start_point_id && !now.drives.running && now.todo !== undefined && now.todo < notes.drives_todo

  return (
    <Screen
      title={title}
      back={back}
      width="wide"
      lead={
        <>
          {copy.saidAsk(minutes(ask.drive_min), minutes(ask.walk_min))}
          {(offline || when !== 'just now') && <span className="block text-body text-dim">{copy.savedAgo(when)}</span>}
        </>
      }
    >
      {chosen && !all.some((place) => place.place_id === chosen.value.place.place_id) && <ChosenRow place={chosen.value.place} />}
      {now && <DriveWork drives={now.drives} />}
      {moreNow && (
        <Notice>
          <span className="block">{copy.moreDrives}</span>
          <Button className="mt-3" icon={RotateCw} busy={again.isPending} onClick={() => again.mutate(now.today(ask))}>
            {copy.askAgain}
          </Button>
        </Notice>
      )}
      {again.error && <Notice tone="stop">{again.error.message}</Notice>}
      {/* The wildcard is no part of the count: it is there because it is outside the usual. */}
      {picks.length > 0 && notes.too_few && (
        <Notice tone="care">{answer.picks.length > 0 ? copy.tooFew(answer.picks.length, band.from, band.to) : copy.none(band.from, band.to)}</Notice>
      )}
      {picks.length > 0 && <div className="grid gap-5 desk:grid-cols-2 desk:gap-6">{picks.map((place) => card(place))}</div>}
      {picks.length === 0 && notes.too_few && (
        <EmptyState icon={SearchX} title={copy.noneTitle} action={!offline && <Change />}>
          {copy.none(band.from, band.to)}
        </EmptyState>
      )}
      {picks.length === 0 && !notes.too_few && (
        <EmptyState
          icon={SearchX}
          title={copy.usedUpTitle}
          action={
            now && (
              <Button kind="primary" size="large" wide icon={RotateCw} busy={again.isPending} onClick={() => again.mutate(now.today(ask))}>
                {copy.askAgain}
              </Button>
            )
          }
        >
          {copy.usedUp}
        </EmptyState>
      )}
      <div className="grid items-start gap-8 desk:grid-cols-2 desk:gap-6">
        {picks.length > 0 && (
          <section className="flex min-w-0 flex-col gap-4">
            <SectionTitle>{copy.mapTitle}</SectionTitle>
            <MapView label={copy.mapLabel} pins={picks.map(parkingPin)} />
          </section>
        )}
        {beside.length > 0 && (
          <section className="flex min-w-0 flex-col gap-4">
            <SectionTitle>{copy.alsoTitle}</SectionTitle>
            {beside.map((place) => card(place, true))}
          </section>
        )}
      </div>
      {!offline && (
        <div className="flex flex-col gap-3">
          <DigButton ask={ask} askId={answer.id} />
          {picks.length > 0 && <Change />}
        </div>
      )}
    </Screen>
  )
}

const Change = () => (
  <ButtonLink to="/" size="large" wide icon={SlidersHorizontal}>
    {copy.change}
  </ButtonLink>
)

const ChosenRow = ({ place }: { place: ShownPlace }) => (
  <ListGroup label={copy.chosenTitle}>
    <ListRow icon={Bookmark} title={place.name} about={copy.goingTo(driveText(place))} to="/?chosen" />
  </ListGroup>
)

/** The one place the owner is going to, whatever has been asked since. */
export function ChosenView({ checking }: { checking: boolean }) {
  const navigate = useNavigate()
  const { chosen, drop, press } = useChoice()
  if (checking) {
    return (
      <Screen title={copy.chosenTitle} back="/" width="wide">
        <Loading />
      </Screen>
    )
  }
  if (!chosen) {
    return (
      <Screen title={copy.chosenTitle} back="/">
        <EmptyState icon={BookmarkX} title={copy.forgotten} action={<ButtonLink to="/?picks" size="large" wide>{copy.lastRow}</ButtonLink>} />
      </Screen>
    )
  }
  const { ask, ask_id, place } = chosen.value
  const { spot } = place
  const wayIn: MapPin[] = spot.entrance_lat !== null && spot.entrance_lon !== null ? [{ id: `${spot.id}-in`, kind: 'way-in', lat: spot.entrance_lat, lon: spot.entrance_lon, label: copy.wayIn, note: spot.entrance_note ?? undefined }] : []
  return (
    <Screen title={copy.chosenTitle} back="/" width="wide" lead={<span className="text-body text-dim">{copy.savedAgo(ago(chosen.savedAt))}</span>}>
      <div className="grid items-start gap-6 desk:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] desk:gap-8">
        <PlaceCard place={place} ask={ask} chosen alone onChoose={() => press(ask_id, ask, place)} />
        <div className="flex min-w-0 flex-col gap-4">
          <SectionTitle>{copy.mapTitle}</SectionTitle>
          <MapView label={copy.mapLabel} pins={[parkingPin(place), ...wayIn]} />
          <Button
            kind="quiet"
            icon={BookmarkX}
            onClick={() => {
              void drop()
              void navigate('/')
            }}
          >
            {copy.forget}
          </Button>
        </div>
      </div>
    </Screen>
  )
}
