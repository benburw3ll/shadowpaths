// One place shown for an ask: what is there, how far, whether the owner and the dog may go, why it
// is here, and where the car goes. It shows what the answer holds and works nothing out.
import { clsx } from 'clsx'
import { BookmarkCheck, Car, ChevronDown, ChevronRight, CircleParking, DoorOpen, Footprints, type LucideIcon, Navigation, PawPrint } from 'lucide-react'
import { type ReactNode, useId, useState } from 'react'
import { Link } from 'react-router'
import type { ShownPlace } from '../../../shared/contracts/ask.ts'
import { type Ask, type TasteReason } from '../../../shared/contracts/core.ts'
import { distance, minutes, momentDay, pointText } from '../../lib/format.ts'
import { AccessBadge, AlreadyBeenBadge, Badge, IsolatedBadge, TrustStrip, WildcardBadge } from '../../ui/Badge.tsx'
import { Button, ButtonLink } from '../../ui/Button.tsx'
import { Card } from '../../ui/Card.tsx'
import { CopyText } from '../../ui/CopyText.tsx'
import { PlaceMark, tagIcon } from '../../ui/PlaceMark.tsx'
import { uiCopy } from '../../ui/copy.ts'
import { reasonLine } from '../taste/copy.ts'
import { copy } from './copy.ts'
import { deviceOf, navigateLinks } from './navigate.ts'

/** "38 min", or "about 38 min" for an estimate. */
export const driveText = (place: Pick<ShownPlace, 'drive_min' | 'drive_method'>) => (place.drive_method === 'estimate' ? `${uiCopy.about} ${minutes(place.drive_min)}` : minutes(place.drive_min))

/** A drive this many minutes from the ask reads as the drive that was asked for. */
const CLOSE_MIN = 5

/** Why a place is here: what taste says, a line for each reason, or else what the ask says. */
export function whyLine(place: Pick<ShownPlace, 'role' | 'reasons' | 'unusual' | 'tags' | 'isolated' | 'drive_min'>, ask: Pick<Ask, 'tags' | 'isolated' | 'drive_min'>, say: (reason: TasteReason) => string = reasonLine): string {
  if (place.unusual) return copy.unusual(place.unusual)
  const liked = place.reasons.map(say).filter(Boolean)
  if (liked.length > 0) return liked.join('\n')
  if (place.role !== 'pick') return ''
  const asked = place.tags.filter((tag) => ask.tags.includes(tag.slug))
  if (asked.length > 0) return copy.askedFor(asked)
  if (ask.isolated && place.isolated === 'yes') return copy.askedQuiet
  return Math.abs(place.drive_min - ask.drive_min) <= CLOSE_MIN ? copy.askedDrive(minutes(ask.drive_min)) : copy.askedWalk
}

/** The parking spot, handed to the device's own maps app. */
export function NavigateButton({ spot, kind = 'primary' }: { spot: ShownPlace['spot']; kind?: 'primary' | 'glass' }) {
  const links = navigateLinks(spot, deviceOf(navigator.userAgent))
  return (
    <div className="flex flex-col gap-1">
      <ButtonLink href={links.main} kind={kind} size="large" wide icon={Navigation}>
        {copy.navigate}
      </ButtonLink>
      {links.another && (
        <ButtonLink href={links.another} kind="quiet" wide>
          {copy.another}
        </ButtonLink>
      )}
    </div>
  )
}

/** A number large enough to read at a glance, with what it is under it. */
function Measure({ icon: Icon, value, label }: { icon: LucideIcon; value: string; label: string }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Icon aria-hidden size={28} strokeWidth={1.9} className="shrink-0 text-beam-ink" />
      <div className="flex min-w-0 flex-col-reverse">
        <dt className="text-note text-dim">{label}</dt>
        <dd className="numbers m-0 text-lead leading-snug font-semibold whitespace-nowrap">{value}</dd>
      </div>
    </div>
  )
}

function Line({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3 text-body text-soft">
      <Icon aria-hidden size={22} strokeWidth={2} className="mt-0.5 shrink-0 text-beam-ink" />
      <span className="min-w-0">{children}</span>
    </li>
  )
}

export interface PlaceCardProps {
  place: ShownPlace
  ask: Ask
  chosen: boolean
  onChoose: () => void
  /** Only its name and its drive show until it is pressed: for what stands beside the picks. */
  folds?: boolean
  /** The screen itself says that this is the chosen one, so the card does not say it again. */
  alone?: boolean
}

export function PlaceCard({ place, ask, chosen, onChoose, folds, alone }: PlaceCardProps) {
  const [open, setOpen] = useState(!folds)
  const id = useId()
  const beside = place.role === 'already-been' || place.role === 'extra'
  const mark = <PlaceMark seed={place.place_id} tag={place.unusual?.tag ?? place.tags[0]?.slug} size={folds ? 'regular' : 'large'} muted={beside} />

  if (!folds) {
    return (
      <Card as="article" label={place.name} tone={chosen ? 'lit' : place.role === 'wildcard' ? 'odd' : 'plain'}>
        <Marks place={place} chosen={chosen && !alone} />
        <div className="flex items-start gap-4">
          {mark}
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 className="m-0 text-title font-semibold">
              <Link to={`/places/${place.place_id}`} className="press wide inline-block rounded-badge text-ink no-underline [overflow-wrap:anywhere]">
                {place.name}
                <ChevronRight aria-hidden size={24} className="ml-1 inline-block align-[-0.2em] text-dim" />
              </Link>
            </h2>
            {place.summary && <p className="m-0 text-body text-soft">{place.summary}</p>}
          </div>
        </div>
        <Details place={place} ask={ask} chosen={chosen} onChoose={onChoose} alone={alone} />
      </Card>
    )
  }
  return (
    <Card as="article" label={place.name} tone={chosen ? 'lit' : 'muted'} flush>
      <h3 className="m-0">
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="press flex w-full items-center gap-4 rounded-card p-4 text-left text-ink desk:px-6">
          {mark}
          <span className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span className="text-lead font-semibold [overflow-wrap:anywhere]">{place.name}</span>
            <span className="numbers text-body font-normal text-soft">
              {driveText(place)} {copy.driveOf}
              {place.last_walked_on && `, ${copy.walkedOn(momentDay(`${place.last_walked_on}T12:00:00`))}`}
            </span>
            <Marks place={place} chosen={chosen} />
          </span>
          <ChevronDown aria-hidden size={26} className={clsx('shrink-0 text-dim transition-transform duration-200', open && 'rotate-180')} />
        </button>
      </h3>
      <div id={id} hidden={!open} className="px-4 pb-5 desk:px-6 desk:pb-6">
        {open && (
          <div className="settle flex flex-col gap-5">
            {place.summary && <p className="m-0 text-body text-soft">{place.summary}</p>}
            <Details place={place} ask={ask} chosen={chosen} onChoose={onChoose} />
          </div>
        )}
      </div>
    </Card>
  )
}

/** What this place is among the others, in words. A plain pick has nothing to say. */
function Marks({ place, chosen }: { place: ShownPlace; chosen: boolean }) {
  const marks = [
    chosen && (
      <Badge key="chosen" icon={BookmarkCheck} tone="good">
        {copy.isChosen}
      </Badge>
    ),
    place.role === 'wildcard' && <WildcardBadge key="wildcard" />,
    place.role === 'already-been' && <AlreadyBeenBadge key="been" />,
    place.role === 'extra' && <AccessBadge key="extra" access="view-only" />,
  ].filter(Boolean)
  return marks.length > 0 && <span className="flex flex-wrap gap-2 font-normal">{marks}</span>
}

function Details({ place, ask, chosen, onChoose, alone }: Omit<PlaceCardProps, 'folds'>) {
  const { spot } = place
  const why = whyLine(place, ask)
  const day = (moment: string | null) => (moment ? copy.checked(momentDay(moment)) : undefined)
  const wayIn = spot.entrance_note ?? (spot.entrance_lat !== null && spot.entrance_lon !== null ? pointText(spot.entrance_lat, spot.entrance_lon) : null)
  return (
    <>
      <dl className="m-0 flex flex-wrap gap-x-8 gap-y-4 desk:grid desk:grid-cols-2">
        <Measure icon={Car} value={driveText(place)} label={copy.driveOf} />
        {place.walk_m !== null && place.role !== 'extra' && <Measure icon={Footprints} value={distance(place.walk_m)} label={copy.walkOf} />}
      </dl>
      <TrustStrip
        parking={spot.kind}
        access={place.access}
        dogs={place.dogs}
        parkingNote={spot.walk_to_place_m === null ? undefined : <span className="block text-balance">{copy.walkIn(distance(spot.walk_to_place_m))}</span>}
        accessNote={day(place.access_checked_at)}
        dogsNote={place.dogs === 'unknown' ? undefined : day(place.dogs_checked_at)}
      />
      {why && <p className="m-0 border-l-3 border-beam pl-4 text-body whitespace-pre-line">{why}</p>}
      <div className="flex flex-wrap gap-2">
        <IsolatedBadge isolated={place.isolated} />
        {place.tags.map((tag) => (
          <Badge key={tag.slug} icon={tagIcon(tag.slug)} tone="beam">
            {tag.label}
          </Badge>
        ))}
      </div>
      <div className="flex flex-col gap-3.5">
        {(spot.note ?? wayIn ?? place.dogs_note) !== null && (
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
            {spot.note && <Line icon={CircleParking}>{spot.note}</Line>}
            {wayIn && (
              <Line icon={DoorOpen}>
                <strong className="font-semibold text-ink">{copy.wayIn}:</strong> {wayIn}
              </Line>
            )}
            {place.dogs_note && <Line icon={PawPrint}>{copy.dogs(place.dogs_note)}</Line>}
          </ul>
        )}
        <CopyText label={copy.parkingAt(uiCopy.parkingKinds[spot.kind])} text={pointText(spot.lat, spot.lon)} />
      </div>
      <div className="mt-auto flex flex-col gap-3">
        <NavigateButton spot={spot} kind={chosen || place.role === 'pick' || place.role === 'wildcard' ? 'primary' : 'glass'} />
        <div className="grid auto-cols-fr grid-flow-col gap-3">
          {!alone && (
            <Button className="px-2!" icon={chosen ? BookmarkCheck : undefined} aria-pressed={chosen} onClick={onChoose}>
              {chosen ? copy.isChosen : copy.choose}
            </Button>
          )}
          {place.role !== 'extra' && (
            <ButtonLink className="px-2!" to={`/walks/new?${new URLSearchParams({ place: place.place_id, spot: spot.id })}`}>
              {copy.walked}
            </ButtonLink>
          )}
        </div>
      </div>
    </>
  )
}
