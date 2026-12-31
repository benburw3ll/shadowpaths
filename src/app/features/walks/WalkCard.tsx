// The card of a walk that is logged. Each tap saves, so there is no Save to forget: the owner can
// put the phone away at any moment. It is also where a wrong tap is put right.
import { Check, CircleAlert, LoaderCircle } from 'lucide-react'
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from 'react'
import { Navigate, useParams } from 'react-router'
import { type CardParking, type CardPeople, type ParkingSpotView, RATINGS, type Rating } from '../../../shared/contracts/core.ts'
import type { CardAnswers, PlaceChange, WalkInput, WalkView } from '../../../shared/contracts/walks.ts'
import { distance } from '../../lib/format.ts'
import { Badge } from '../../ui/Badge.tsx'
import { Button, ButtonLink } from '../../ui/Button.tsx'
import { Card, Notice } from '../../ui/Card.tsx'
import { Chip, ChipGroup } from '../../ui/Chip.tsx'
import { ChoiceTiles, Segmented } from '../../ui/Choice.tsx'
import { uiCopy } from '../../ui/copy.ts'
import { DayStepper, TextArea } from '../../ui/Field.tsx'
import { Screen } from '../../ui/Screen.tsx'
import { Loaded } from '../../ui/States.tsx'
import { useToast } from '../../ui/Toast.tsx'
import { copy } from './copy.ts'
import { useBringPlaceBack, useSaveWalk, useWalk, useWalkPlace } from './data.ts'
import { ratingIcons } from './RatingSlabs.tsx'
import { SaveTrouble } from './SaveTrouble.tsx'

export function WalkCard() {
  const { id = '' } = useParams()
  const walk = useWalk(id)
  if (walk.data) return walk.data.place ? <CardForm key={id} walk={walk.data} place={walk.data.place} /> : <Navigate to={`/walks/${id}`} replace />
  return (
    <Screen title={copy.howTitle} back="/walks">
      <Loaded query={walk}>{() => null}</Loaded>
    </Screen>
  )
}

/** What is on the screen now, whether or not it has landed. */
interface Answers extends Omit<CardAnswers, 'rating'> {
  rating: Rating | undefined
  walked_on: string | null
  parking_spot_id: string | null
}

/** The questions whose answer may change the place, each with a line under it that says how. */
type Said = Partial<Record<keyof Answers, string>>

function saidOf(changes: readonly PlaceChange[]): Said {
  const line = (...of: (keyof typeof copy.changed & PlaceChange)[]) => of.filter((change) => changes.includes(change)).map((change) => copy.changed[change])[0]
  const said: Said = { parking: line('no-spot-left', 'spot-flagged', 'way-in-confirmed', 'spot-cleared'), access_problem: line('access-unknown', 'access-back'), people: line('isolated', 'not-isolated') }
  return Object.fromEntries(Object.entries(said).filter(([, words]) => words !== undefined))
}

const NOTE_PAUSE_MS = 900

const yesNo = { yes: true, no: false } as const
const asYesNo = (answer: boolean | null) => (answer === null ? undefined : answer ? 'yes' : 'no')

function CardForm({ walk, place }: { walk: WalkView; place: NonNullable<WalkView['place']> }) {
  const toast = useToast()
  const save = useSaveWalk(walk.id)
  const bring = useBringPlaceBack(walk.id)
  const offered = useWalkPlace(place.id)
  const [said, setSaid] = useState<Said>({})
  const [answers, setAnswers] = useState<Answers>(() => ({
    rating: walk.card?.rating,
    parking: walk.card?.parking ?? null,
    people: walk.card?.people ?? null,
    access_problem: walk.card?.access_problem ?? null,
    would_come_back: walk.card?.would_come_back ?? null,
    note: walk.card?.note ?? null,
    walked_on: walk.walked_on,
    parking_spot_id: walk.parking_spot?.id ?? null,
  }))
  const [note, setNote] = useState(answers.note ?? '')
  const here = useRef(true)
  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
    }
  }, [])

  const send = (now: Answers) => {
    const { rating, walked_on, parking_spot_id, ...rest } = now
    if (rating === undefined) return
    const body: WalkInput = { walked_on, place_id: place.id, new_place: null, parking_spot_id, card: { rating, ...rest } }
    // The screen says so itself while it is open. Once the owner has left, a toast does.
    save.mutateAsync(body).then(
      ({ changes }) => setSaid((before) => ({ ...before, ...saidOf(changes) })),
      () => {
        if (!here.current) toast({ text: copy.notSavedAfter, tone: 'problem' })
      },
    )
  }
  const answer = (change: Partial<Answers>) => {
    const next = { ...answers, ...change }
    setAnswers(next)
    // What was said about an answer goes with it.
    setSaid((before) => ({ ...before, ...Object.fromEntries(Object.keys(change).map((key) => [key, undefined])) }))
    send(next)
  }
  /** The same answer tapped again takes it off: no answer is an answer too. */
  const orNone = <T,>(before: T | null, tapped: T) => (before === tapped ? null : tapped)

  const keepNote = () => {
    const words = note.trim() || null
    if (words !== answers.note) answer({ note: words })
  }
  const pause = useEffectEvent(keepNote)
  useEffect(() => {
    const timer = setTimeout(() => pause(), NOTE_PAUSE_MS)
    return () => clearTimeout(timer)
  }, [note])

  const spots = spotsToOffer(offered.data?.spots ?? [], walk.parking_spot)
  return (
    <Screen title={place.name} lead={copy.cardLead} back="/walks" actions={<SaveState pending={save.isPending} failed={save.isError} />}>
      {save.isError && <SaveTrouble error={save.error} onRetry={() => send(answers)} />}
      <ChoiceTiles label={copy.rating} hideLabel value={answers.rating} onChange={(rating) => answer({ rating })} options={RATINGS.map((rating) => ({ value: rating, label: copy.ratingShort[rating], icon: ratingIcons[rating] }))} />
      {place.state === 'retired' && place.retired_reason === 'never-again' && (
        <Notice
          tone="care"
          action={
            <Button
              kind="quiet"
              busy={bring.isPending}
              className="-my-2 -mr-2 shrink-0"
              onClick={() =>
                bring.mutate(undefined, {
                  onSuccess: () => toast({ text: copy.isBack }),
                  onError: (error) => toast({ text: error.message, tone: 'problem' }),
                })
              }
            >
              {copy.bringBack}
            </Button>
          }
        >
          {copy.retired}
        </Notice>
      )}
      {answers.rating && (
        <Card label={copy.cardLead} className="gap-8">
          <Question about={said.people ?? copy.peopleHint}>
            <Segmented<CardPeople> label={copy.people} value={answers.people ?? undefined} onChange={(people) => answer({ people: orNone(answers.people, people) })} options={options(copy.peopleAnswers)} />
          </Question>
          {spots.length > 0 && (
            <ChipGroup label={copy.whichSpot}>
              {spots.map((spot) => (
                <Chip key={spot.id} on={spot.id === answers.parking_spot_id} onPress={() => answer({ parking_spot_id: orNone(answers.parking_spot_id, spot.id) })}>
                  {spotWords(spot)}
                </Chip>
              ))}
            </ChipGroup>
          )}
          <Question about={said.parking ?? copy.parkingHint}>
            <Segmented<CardParking> label={copy.parking} value={answers.parking ?? undefined} onChange={(parking) => answer({ parking: orNone(answers.parking, parking) })} options={options(copy.parkingAnswers)} />
          </Question>
          <Question about={said.access_problem ?? copy.accessHint}>
            <Segmented label={copy.access} value={asYesNo(answers.access_problem)} onChange={(said) => answer({ access_problem: orNone(answers.access_problem, yesNo[said]) })} options={NO_YES} />
          </Question>
          <Segmented label={copy.comeBack} value={asYesNo(answers.would_come_back)} onChange={(said) => answer({ would_come_back: orNone(answers.would_come_back, yesNo[said]) })} options={YES_NO} />
          <TextArea label={copy.note} hint={copy.noteHint} placeholder={copy.notePlaceholder} value={note} onChange={setNote} onBlur={keepNote} maxLength={4000} />
          {answers.walked_on !== null && <DayStepper label={copy.day} value={answers.walked_on} onChange={(walked_on) => answer({ walked_on })} />}
        </Card>
      )}
      {/* Room under the last button, so the toast never lies over it. */}
      <div className="pb-20">
        <ButtonLink to="/walks" kind="primary" size="large" wide icon={Check}>
          {copy.done}
        </ButtonLink>
      </div>
    </Screen>
  )
}

/** A question, with a line under it: what it is for, or what the answer just did. */
function Question({ about, children }: { about: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2.5">
      {children}
      <p aria-live="polite" className="m-0 text-note text-dim">
        {about}
      </p>
    </div>
  )
}

const YES_NO = [
  { value: 'yes', label: copy.yes },
  { value: 'no', label: copy.no },
] as const
const NO_YES = [YES_NO[1], YES_NO[0]] as const

const options = <T extends string>(words: Record<T, string>) => (Object.entries(words) as [T, string][]).map(([value, label]) => ({ value, label }))

const MOST_SPOTS = 6

/** The spots to choose from, with the one this walk used even if it no longer counts. */
function spotsToOffer(usable: readonly ParkingSpotView[], used: ParkingSpotView | null): ParkingSpotView[] {
  const others = usable.filter((spot) => spot.id !== used?.id)
  return [...(used ? [used] : []), ...others].slice(0, MOST_SPOTS)
}

const spotWords = (spot: ParkingSpotView) => (spot.walk_to_place_m === null ? uiCopy.parkingKinds[spot.kind] : copy.spotAway(uiCopy.parkingKinds[spot.kind], distance(spot.walk_to_place_m)))

function SaveState({ pending, failed }: { pending: boolean; failed: boolean }) {
  return (
    <span aria-live="polite" className="mt-1">
      {pending ? (
        <Badge icon={LoaderCircle}>{copy.saving}</Badge>
      ) : failed ? (
        <Badge icon={CircleAlert} tone="stop">
          {copy.notSaved}
        </Badge>
      ) : (
        <Badge icon={Check} tone="good">
          {copy.saved}
        </Badge>
      )}
    </span>
  )
}
