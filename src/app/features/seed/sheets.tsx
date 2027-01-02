// The sheets of the review: whether a match is the same place, where a place is, and which place a
// walk was. Each asks one thing.
import { MapPinCheckInside } from 'lucide-react'
import { useState } from 'react'
import type { PlaceRowView } from '../../../shared/contracts/places.ts'
import type { SeedMatch, SeedPlace, WalkWithoutPlace } from '../../../shared/contracts/seed.ts'
import { AccessBadge, AlreadyBeenBadge, Badge, DogsBadge } from '../../ui/Badge.tsx'
import { Button } from '../../ui/Button.tsx'
import { Notice } from '../../ui/Card.tsx'
import { MapView } from '../../ui/MapView.tsx'
import { tagIcon } from '../../ui/PlaceMark.tsx'
import { ConfirmSheet, Sheet } from '../../ui/Sheet.tsx'
import { Loaded, Skeleton } from '../../ui/States.tsx'
import { useToast } from '../../ui/Toast.tsx'
import { type DroppedPin, PinDrop } from '../places/PinDrop.tsx'
import { PlaceFinder } from '../places/PlaceFinder.tsx'
import { tagWords } from '../places/tags.ts'
import { copy } from './copy.ts'
import { useAttachWalk, useChooseMatch, usePinSeed, useSeedMatches } from './data.ts'

export function MatchSheet({ seed, onClose }: { seed: SeedPlace; onClose: () => void }) {
  const matches = useSeedMatches(seed.place.id)
  const choose = useChooseMatch(seed.place.id)
  const toast = useToast()
  const match = matches.data?.matches[0]
  const say = (same: boolean, other: SeedMatch) =>
    choose.mutate(
      { same, otherId: other.id },
      {
        onSuccess: () => {
          toast({ text: same ? copy.matched(other.name) : copy.notMatched })
          if (same || matches.data?.matches.length === 1) onClose()
        },
      },
    )
  const saying = choose.isPending ? choose.variables.same : undefined
  return (
    <Sheet
      open
      onClose={onClose}
      title={match ? copy.matchTitleOf(match.name) : copy.matchTitle}
      actions={
        match && (
          <div className="grid grid-cols-2 gap-3">
            <Button className="min-h-16!" wide busy={saying === false} disabled={saying === true} onClick={() => say(false, match)}>
              {copy.notSame}
            </Button>
            <Button kind="primary" className="min-h-16!" wide busy={saying === true} disabled={saying === false} onClick={() => say(true, match)}>
              {copy.same}
            </Button>
          </div>
        )
      }
    >
      <Loaded query={matches} loading={<Skeleton className="h-80 w-full rounded-card" />}>
        {({ matches: all }) =>
          match ? (
            <>
              <div className="-mt-3 flex flex-col gap-1.5 empty:hidden">
                {match.summary && <p className="m-0 line-clamp-3 text-body text-soft">{match.summary}</p>}
                {all.length > 1 ? <p className="m-0 text-body text-dim">{copy.matchCount(all.length)}</p> : match.name !== seed.name && <p className="m-0 text-body text-dim">{copy.matchOf(seed.name)}</p>}
              </div>
              <MapView key={match.id} label={copy.matchMap(match.name)} pins={[{ id: match.id, kind: 'place', lat: match.lat, lon: match.lon, label: match.name, tag: match.tags[0] }]} />
              <div className="flex flex-wrap gap-2">
                {match.walked && <AlreadyBeenBadge />}
                {match.tags.map((tag) => (
                  <Badge key={tag} icon={tagIcon(tag)} tone="beam">
                    {tagWords(tag)}
                  </Badge>
                ))}
                <AccessBadge access={match.access} />
                <DogsBadge dogs={match.dogs} />
              </div>
              <p className="m-0 text-body text-soft">{copy.matchWhat}</p>
            </>
          ) : (
            <p className="m-0 text-lead text-soft">{copy.noMatch}</p>
          )
        }
      </Loaded>
      {choose.isError && <Notice tone="stop">{choose.error.message}</Notice>}
    </Sheet>
  )
}

export function PinSheet({ seed, onClose }: { seed: SeedPlace; onClose: () => void }) {
  const [pin, setPin] = useState<DroppedPin | null>(null)
  const save = usePinSeed(seed.place.id)
  const toast = useToast()
  return (
    <Sheet
      open
      onClose={onClose}
      title={copy.pinTitle(seed.name)}
      actions={
        <Button
          kind="primary"
          size="large"
          wide
          icon={MapPinCheckInside}
          disabled={!pin?.close}
          busy={save.isPending}
          onClick={() => {
            if (!pin) return
            save.mutate(pin, {
              onSuccess: () => {
                toast({ text: copy.pinned(seed.name) })
                onClose()
              },
            })
          }}
        >
          {copy.pinSave}
        </Button>
      }
    >
      <PinDrop label={seed.name} mapLabel={copy.pinMap} pin={pin} onPin={setPin} find={seed.name} />
      {save.isError && <Notice tone="stop">{save.error.message}</Notice>}
    </Sheet>
  )
}

export function AttachSheet({ walk, onClose }: { walk: WalkWithoutPlace; onClose: () => void }) {
  const attach = useAttachWalk()
  const toast = useToast()
  // A walk rated never again takes its place off the list, so that is asked first.
  const [asked, setAsked] = useState<PlaceRowView | null>(null)
  const tie = (place: PlaceRowView) => {
    if (attach.isPending) return
    attach.mutate(
      { walkId: walk.id, placeId: place.id },
      {
        onSuccess: () => {
          toast({ text: copy.attached(place.name), onUndo: () => attach.mutate({ walkId: walk.id, placeId: null }) })
          onClose()
        },
        onError: () => setAsked(null),
      },
    )
  }
  return (
    <>
      <Sheet open onClose={onClose} title={copy.attachTitle}>
        <p className="m-0 border-l-3 border-beam pl-4 text-lead text-soft [overflow-wrap:anywhere]">{walk.memo}</p>
        <PlaceFinder onPick={walk.rating === 'never-again' ? setAsked : tie} />
        {attach.isError && <Notice tone="stop">{attach.error.message}</Notice>}
      </Sheet>
      {asked && (
        <ConfirmSheet open danger title={copy.neverTitle(asked.name)} confirm={copy.attachNeverYes} busy={attach.isPending} onClose={() => setAsked(null)} onConfirm={() => tie(asked)}>
          {copy.attachNeverBody}
        </ConfirmSheet>
      )}
    </>
  )
}
