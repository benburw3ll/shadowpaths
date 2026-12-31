// Taking a place off the list, saying it is the same as another, and what a check found.
import { CircleCheck, CircleDashed, CloudOff, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import type { CheckResult } from '../../../shared/contracts/core.ts'
import type { PlaceView } from '../../../shared/contracts/places.ts'
import { distance } from '../../lib/format.ts'
import { Button } from '../../ui/Button.tsx'
import { ListGroup, ListRow, Notice } from '../../ui/Card.tsx'
import { ChoiceTiles } from '../../ui/Choice.tsx'
import { Field } from '../../ui/Field.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import { useToast } from '../../ui/Toast.tsx'
import { uiCopy } from '../../ui/copy.ts'
import { PlaceFinder } from './PlaceFinder.tsx'
import { copy } from './copy.ts'
import { changes, useChangePlace } from './data.ts'

export function RetireSheet({ place, onClose }: { place: PlaceView; onClose: () => void }) {
  const [reason, setReason] = useState<'gone' | 'private'>()
  const [note, setNote] = useState('')
  const change = useChangePlace(place.id)
  const toast = useToast()
  return (
    <Sheet
      open
      onClose={onClose}
      title={copy.retireTitle}
      actions={
        <>
          {change.isError && <Notice tone="stop">{change.error.message}</Notice>}
          <Button
            kind="danger"
            size="large"
            wide
            disabled={reason === undefined}
            busy={change.isPending}
            onClick={() =>
              reason &&
              change.mutate(changes.retire({ reason, note }), {
                onSuccess: () => {
                  toast({ text: copy.retiredDone })
                  onClose()
                },
              })
            }
          >
            {reason === 'private' ? copy.retireForGood : copy.retire}
          </Button>
          <Button kind="quiet" wide onClick={onClose}>
            {uiCopy.cancel}
          </Button>
        </>
      }
    >
      <ChoiceTiles
        label={copy.retireWhy}
        options={[
          { value: 'gone', label: copy.retireGone, about: copy.retireGoneAbout },
          { value: 'private', label: copy.retirePrivate, about: copy.retirePrivateAbout },
        ]}
        value={reason}
        onChange={setReason}
      />
      {reason === 'private' && <Notice tone="stop">{copy.privateMeans}</Notice>}
      <Field label={copy.retireNote} value={note} onChange={setNote} maxLength={500} autoComplete="off" />
    </Sheet>
  )
}

/** Finds the other place, then asks once: a merge moves the walks and can't be taken apart again. */
export function MergeSheet({ place, first, onClose }: { place: PlaceView; first?: { id: string; name: string }; onClose: () => void }) {
  const [into, setInto] = useState(first)
  const change = useChangePlace(place.id)
  const toast = useToast()
  const navigate = useNavigate()
  return (
    <Sheet
      open
      onClose={onClose}
      title={into ? copy.mergeInto(into.name) : copy.mergeTitle}
      actions={
        into && (
          <>
            {change.isError && <Notice tone="stop">{change.error.message}</Notice>}
            <Button
              kind="primary"
              size="large"
              wide
              busy={change.isPending}
              onClick={() =>
                change.mutate(changes.retire({ reason: 'duplicate', into: into.id }), {
                  onSuccess: () => {
                    toast({ text: copy.merged(into.name) })
                    void navigate(`/places/${into.id}`, { replace: true })
                  },
                })
              }
            >
              {copy.merge}
            </Button>
            <Button
              kind="quiet"
              wide
              onClick={() => {
                change.reset()
                setInto(undefined)
              }}
            >
              {copy.mergeOther}
            </Button>
          </>
        )
      }
    >
      {into ? (
        <p className="m-0 text-lead text-soft">{copy.mergeMeans(place.name, into.name)}</p>
      ) : (
        <>
          {place.near.length > 0 && (
            <ListGroup label={copy.closeBy}>
              {place.near.map((near) => (
                <ListRow key={near.id} title={near.name} about={copy.away(distance(near.distance_m))} onPress={() => setInto(near)} />
              ))}
            </ListGroup>
          )}
          <PlaceFinder except={place.id} onPick={setInto} />
        </>
      )}
    </Sheet>
  )
}

/** What the check answered: the state it left the place in, and what is still lacking. */
export function CheckSheet({ result, onClose }: { result: CheckResult; onClose: () => void }) {
  const { checked, state, lacks, retired_reason } = result
  const title = !checked ? copy.checkNothing : state === 'retired' ? copy.checkRetired : lacks.length > 0 ? copy.checkLacks : copy.checkDone
  return (
    <Sheet
      open
      onClose={onClose}
      title={title}
      actions={
        <Button kind="primary" size="large" wide onClick={onClose}>
          {copy.ok}
        </Button>
      }
    >
      {!checked && (
        <Found icon={CloudOff} care>
          {copy.checkNothingAbout}
        </Found>
      )}
      {state === 'retired' ? (
        <Found icon={Undo2} care>
          {copy.retired[retired_reason ?? 'gone']}
        </Found>
      ) : lacks.length > 0 ? (
        <ul aria-label={copy.lacksTitle} className="m-0 flex list-none flex-col gap-4 p-0">
          {lacks.map((lack) => (
            <li key={lack}>
              <Found icon={CircleDashed} care>
                {copy.lacks[lack].title}
              </Found>
            </li>
          ))}
        </ul>
      ) : (
        <Found icon={CircleCheck}>{copy.checkDoneAbout}</Found>
      )}
    </Sheet>
  )
}

function Found({ icon: Icon, care, children }: { icon: typeof CircleCheck; care?: boolean; children: string }) {
  return (
    <span className="flex items-start gap-3.5 text-lead">
      <Icon aria-hidden size={26} strokeWidth={2} className={care ? 'mt-0.5 shrink-0 text-care' : 'mt-0.5 shrink-0 text-good'} />
      <span className="min-w-0">{children}</span>
    </span>
  )
}
