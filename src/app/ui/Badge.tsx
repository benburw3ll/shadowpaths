// Badges, and the trust strip: a place's facts in the same words on every screen. Each says its
// thing with an icon and words, never with a colour alone, and says "not known" out loud.
import { clsx } from 'clsx'
import { Ban, Car, Check, CircleParking, CircleQuestionMark, Dices, Eye, Footprints, Lock, type LucideIcon, Moon, PawPrint, Users } from 'lucide-react'
import type { ReactNode } from 'react'
import { minutes } from '../lib/format.ts'
import { uiCopy } from './copy.ts'
import type { Access, Dogs, Isolated, ParkingKind } from './facts.ts'

export type BadgeTone = 'plain' | 'good' | 'care' | 'stop' | 'beam'

const ink: Record<BadgeTone, string> = { plain: 'text-soft', good: 'text-good', care: 'text-care', stop: 'text-stop', beam: 'text-beam-ink' }

export function Badge({ children, icon: Icon, tone = 'plain' }: { children: ReactNode; icon?: LucideIcon; tone?: BadgeTone }) {
  return (
    <span className="well inline-flex min-h-8 items-center gap-1.5 rounded-badge px-2.5 py-1 text-note font-medium text-ink">
      {Icon && <Icon aria-hidden size={18} strokeWidth={2.2} className={clsx('shrink-0', ink[tone])} />}
      {children}
    </span>
  )
}

const accessLook: Record<Access, { icon: LucideIcon; tone: BadgeTone }> = {
  walkable: { icon: Check, tone: 'good' },
  'view-only': { icon: Eye, tone: 'care' },
  unknown: { icon: CircleQuestionMark, tone: 'care' },
  private: { icon: Lock, tone: 'stop' },
}

const dogsLook: Record<Dogs, { icon: LucideIcon; tone: BadgeTone }> = {
  allowed: { icon: PawPrint, tone: 'good' },
  banned: { icon: Ban, tone: 'stop' },
  unknown: { icon: CircleQuestionMark, tone: 'care' },
}

const isolatedLook: Record<Isolated, { icon: LucideIcon; tone: BadgeTone }> = {
  yes: { icon: Moon, tone: 'good' },
  no: { icon: Users, tone: 'care' },
  unknown: { icon: CircleQuestionMark, tone: 'care' },
}

export function AccessBadge({ access }: { access: Access }) {
  return (
    <Badge {...accessLook[access]}>
      {access === 'unknown' ? `${uiCopy.access}: ${uiCopy.accessValues.unknown.toLowerCase()}` : uiCopy.accessValues[access]}
    </Badge>
  )
}

export function DogsBadge({ dogs }: { dogs: Dogs }) {
  return (
    <Badge {...dogsLook[dogs]}>
      {uiCopy.dogs}: {uiCopy.dogsValues[dogs].toLowerCase()}
    </Badge>
  )
}

export function IsolatedBadge({ isolated }: { isolated: Isolated }) {
  return <Badge {...isolatedLook[isolated]}>{uiCopy.isolatedValues[isolated]}</Badge>
}

export function ParkingBadge({ kind }: { kind: ParkingKind }) {
  return (
    <Badge icon={CircleParking} tone="beam">
      {uiCopy.parkingKinds[kind]}
    </Badge>
  )
}

/** A drive time. One worked out from the straight line says "about". */
export function DriveBadge({ driveMin, method }: { driveMin: number; method: 'routed' | 'estimate' }) {
  return (
    <Badge icon={Car} tone="beam">
      {method === 'estimate' && `${uiCopy.about} `}
      {minutes(driveMin)} {uiCopy.drive}
    </Badge>
  )
}

export function AlreadyBeenBadge() {
  return (
    <Badge icon={Footprints} tone="beam">
      {uiCopy.alreadyBeen}
    </Badge>
  )
}

export function WildcardBadge() {
  return (
    <Badge icon={Dices} tone="beam">
      {uiCopy.wildcard}
    </Badge>
  )
}

export interface TrustStripProps {
  /** Null when no parking spot is known, which is said and never left blank. */
  parking: ParkingKind | null
  access: Access
  dogs: Dogs
  /** A few words under each answer: how far the walk in is, who says so and when. */
  parkingNote?: ReactNode
  accessNote?: ReactNode
  dogsNote?: ReactNode
}

/** The three facts that decide a walk, right under a place's name: where the car goes, whether
 * the owner may be there, and whether the dog may. */
export function TrustStrip({ parking, access, dogs, parkingNote, accessNote, dogsNote }: TrustStripProps) {
  const facts = [
    { label: uiCopy.parking, value: parking ? uiCopy.parkingKinds[parking] : uiCopy.notKnown, note: parkingNote, icon: parking ? CircleParking : CircleQuestionMark, tone: parking ? 'good' : 'care' },
    { label: uiCopy.access, value: uiCopy.accessValues[access], note: accessNote, ...accessLook[access] },
    { label: uiCopy.dogs, value: uiCopy.dogsValues[dogs], note: dogsNote, ...dogsLook[dogs] },
  ] satisfies { label: string; value: string; note?: ReactNode; icon: LucideIcon; tone: BadgeTone }[]
  return (
    <dl className="well m-0 grid grid-cols-3 rounded-control py-4 [&>div+div]:border-l [&>div+div]:border-line">
      {facts.map(({ label, value, note, icon: Icon, tone }) => (
        <div key={label} className="flex min-w-0 flex-col gap-1 px-3.5">
          <dt className="flex items-center gap-1.5 text-note text-dim">
            <Icon aria-hidden size={19} strokeWidth={2.2} className={clsx('shrink-0', ink[tone])} />
            {label}
          </dt>
          <dd className="m-0 text-body leading-snug font-semibold">{value}</dd>
          {note && <dd className="m-0 text-note leading-snug text-soft">{note}</dd>}
        </div>
      ))}
    </dl>
  )
}

export interface Fact {
  label: string
  value: ReactNode
  /** Who says so and when: `uiCopy.checkedOn('OpenStreetMap', 'Dec 12')`. */
  source?: ReactNode
  /** Where to read the evidence. */
  href?: string
}

/** A place's facts one under another, each with where it came from. */
export function FactList({ facts }: { facts: readonly Fact[] }) {
  return (
    <dl className="m-0 flex flex-col [&>div+div]:border-t [&>div+div]:border-line">
      {facts.map((fact) => (
        <div key={fact.label} className="flex flex-col gap-0.5 py-4 first:pt-0 last:pb-0">
          <dt className="text-note text-dim">{fact.label}</dt>
          <dd className="m-0 text-lead font-semibold">{fact.value}</dd>
          {fact.source && (
            <dd className="m-0 text-note text-soft">
              {fact.href ? (
                <a href={fact.href} rel="noreferrer" className="text-beam-ink underline decoration-1 underline-offset-4">
                  {fact.source}
                </a>
              ) : (
                fact.source
              )}
            </dd>
          )}
        </div>
      ))}
    </dl>
  )
}
