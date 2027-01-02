// Logging a walk: the place is there already when it can be, and one tap on how it was saves it.
// Everything else on the card is on the next screen, saved as it is tapped.
//
// `/walks/new?place=<id>&spot=<id>` brings the place and the parking spot (the pick cards link here).
import { MapPin } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import type { Rating } from '../../../shared/contracts/core.ts'
import type { NewWalkPlace, WalkInput, WalkPlace } from '../../../shared/contracts/walks.ts'
import { newId } from '../../../shared/ids.ts'
import { isNoSignal } from '../../lib/api.ts'
import { distance, todayHere } from '../../lib/format.ts'
import { Button } from '../../ui/Button.tsx'
import { uiCopy } from '../../ui/copy.ts'
import { DayStepper } from '../../ui/Field.tsx'
import { MapView } from '../../ui/MapView.tsx'
import { PlaceMark } from '../../ui/PlaceMark.tsx'
import { Screen } from '../../ui/Screen.tsx'
import { Failure, Loading } from '../../ui/States.tsx'
import { useToast } from '../../ui/Toast.tsx'
import { copy } from './copy.ts'
import { useChosenPick, useRemoveWalk, useSaveWalk, useWalkPlace } from './data.ts'
import { RatingSlabs } from './RatingSlabs.tsx'
import { SaveTrouble } from './SaveTrouble.tsx'
import { WherePicker } from './WherePicker.tsx'

/** A new place may come from the map's search, with the words for where that is. */
type Where = { known: WalkPlace; spot: string | null } | { fresh: NewWalkPlace; where?: string }

/** The place with the spot that was named, or else the one it shows first. */
const at = (place: WalkPlace, spot?: string | null): Where => ({ known: place, spot: place.spots.find((s) => s.id === spot)?.id ?? place.spots[0]?.id ?? null })

export function NewWalk() {
  const [params] = useSearchParams()
  const linked = params.get('place')
  const link = useWalkPlace(linked)
  const chosen = useChosenPick(linked === null)
  // `undefined` until the owner says otherwise: then the link or the chosen pick stands.
  const [picked, setPicked] = useState<Where | 'ask'>()

  const waiting = linked === null ? !chosen.isFetched : !link.isFetched
  const brought = link.data ? at(link.data, params.get('spot')) : chosen.data ? at(chosen.data.place, chosen.data.spot) : 'ask'
  const where = picked ?? brought

  if (waiting && !picked) {
    return (
      <Screen title={copy.howTitle} back="/walks">
        <Loading />
      </Screen>
    )
  }
  if (where === 'ask') {
    const unread = linked !== null && !picked && isNoSignal(link.error)
    return (
      <Screen title={copy.whereTitle} back="/walks">
        {unread ? <Failure error={link.error} onRetry={() => void link.refetch()} /> : <WherePicker chosen={chosen.data?.place ?? null} onPick={(place) => setPicked(at(place))} onNew={(fresh, where) => setPicked({ fresh, where })} />}
      </Screen>
    )
  }
  return <HowWasIt where={where} onWhere={setPicked} />
}

function HowWasIt({ where, onWhere }: { where: Where; onWhere: (where: Where | 'ask') => void }) {
  const navigate = useNavigate()
  const toast = useToast()
  const [id] = useState(() => newId())
  const [day, setDay] = useState(todayHere())
  const [rating, setRating] = useState<Rating>()
  const save = useSaveWalk(id)
  const remove = useRemoveWalk(id)
  const known = 'known' in where ? where.known : null
  const fresh = 'fresh' in where ? where.fresh : null
  const spot = 'known' in where ? where.known.spots.find((s) => s.id === where.spot) : undefined

  const takeBack = async () => {
    try {
      await remove.mutateAsync({ bringBack: true })
      toast({ text: copy.takenBack })
      void navigate(known ? `/walks/new?place=${known.id}${spot ? `&spot=${spot.id}` : ''}` : '/walks/new', { replace: true })
    } catch {
      toast({ text: copy.notTakenBack, tone: 'problem' })
    }
  }
  const tap = (answer: Rating) => {
    setRating(answer)
    const walk: WalkInput = {
      walked_on: day,
      place_id: known?.id ?? null,
      new_place: fresh,
      parking_spot_id: spot?.id ?? null,
      card: { rating: answer, parking: null, people: null, access_problem: null, would_come_back: null, note: null },
    }
    save.mutate(walk, {
      onSuccess: () => {
        toast({ text: copy.walkSaved, onUndo: () => void takeBack() })
        void navigate(`/walks/${id}/card`, { replace: true })
      },
    })
  }

  const foundAt = 'fresh' in where && where.fresh.at ? (where.where ? copy.newPlaceAt(where.where) : copy.newPlaceOnMap) : copy.newPlace
  const about = known ? (spot ? [uiCopy.parkingKinds[spot.kind], spot.walk_to_place_m === null ? null : copy.walkIn(distance(spot.walk_to_place_m))].filter(Boolean).join(', ') : copy.noSpot) : foundAt
  return (
    <Screen title={copy.howTitle} back="/walks">
      <div className="flex items-center gap-4 px-1">
        <PlaceMark seed={known?.id ?? fresh!.id} tag={known?.tag ?? undefined} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="wide m-0 text-lead font-semibold [overflow-wrap:anywhere] desk:text-title">{known?.name ?? fresh!.name}</h2>
          <p className="m-0 text-body text-soft">{about}</p>
        </div>
        <Button kind="quiet" onClick={() => onWhere('ask')} className="-mr-2 shrink-0">
          {copy.notHere}
        </Button>
      </div>
      {fresh && <NewPlacePin place={fresh} onPin={(point) => onWhere({ fresh: { ...fresh, at: point }, where: 'fresh' in where ? where.where : undefined })} />}
      {save.error && rating && !save.isPending && <SaveTrouble error={save.error} onRetry={() => tap(rating)} />}
      <RatingSlabs tapped={rating} busy={save.isPending || save.isSuccess} onTap={tap} />
      <DayStepper label={copy.day} value={day} onChange={setDay} />
    </Screen>
  )
}

/** A pin for a new place, if the owner wants one now. It can be added on the place later. */
function NewPlacePin({ place, onPin }: { place: NewWalkPlace; onPin: (point: NewWalkPlace['at']) => void }) {
  const [open, setOpen] = useState(false)
  // A place found on the map comes with its point, and the map opens close in on it.
  const [near, setNear] = useState(place.at !== null)
  // A tap from far out only brings the map nearer: it is not a pin yet.
  const [tapped, setTapped] = useState<NewWalkPlace['at']>(place.at)
  if (!open) {
    return place.at ? (
      <Button kind="quiet" icon={MapPin} onClick={() => setOpen(true)}>
        {copy.movePin}
      </Button>
    ) : (
      <Button icon={MapPin} size="large" wide onClick={() => setOpen(true)}>
        {copy.addPin}
      </Button>
    )
  }
  return (
    <div className="flex flex-col gap-3">
      <p aria-live="polite" className="m-0 px-1 text-lead font-medium">
        {place.at ? copy.pinned : tapped && !near ? copy.tapNearer : copy.tapMap}
      </p>
      <MapView
        label={copy.pinMap}
        pins={tapped ? [{ id: place.id, kind: 'place', ...tapped, label: place.name }] : []}
        onDrop={(point, close) => {
          setTapped(point)
          setNear(close)
          onPin(close ? point : null)
        }}
      />
    </div>
  )
}
