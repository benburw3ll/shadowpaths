// What Shadowpaths thinks the owner likes, with the walks behind each line, and the owner's word over
// it. It shows counts and words, never a number for how much, and never a card's note.
import { clsx } from 'clsx'
import { ChevronDown, Footprints, RotateCcw } from 'lucide-react'
import { useId, useState } from 'react'
import type { TasteVerdict } from '../../../shared/contracts/core.ts'
import { type SignalView, TASTE_GROUPS, type TasteGroup, type TastePage } from '../../../shared/contracts/taste.ts'
import { Button, ButtonLink } from '../../ui/Button.tsx'
import { Card, SectionTitle } from '../../ui/Card.tsx'
import { Segmented } from '../../ui/Choice.tsx'
import { Screen } from '../../ui/Screen.tsx'
import { EmptyState, Loaded } from '../../ui/States.tsx'
import { useToast } from '../../ui/Toast.tsx'
import { copy, signalName } from './copy.ts'
import { useCorrect, useTaste } from './data.ts'

export function Taste() {
  const taste = useTaste()
  // With no walks yet the owner may still say what they like.
  const [byHand, setByHand] = useState(false)
  const page = taste.data
  if (page && page.cards === 0 && !byHand && page.signals.every((signal) => signal.verdict === null)) {
    return (
      <Screen title={copy.title}>
        <EmptyState
          icon={Footprints}
          title={copy.empty}
          action={
            <>
              <ButtonLink to="/walks/new" kind="primary" size="large" wide icon={Footprints}>
                {copy.logOne}
              </ButtonLink>
              <Button kind="quiet" wide onClick={() => setByHand(true)}>
                {copy.byHand}
              </Button>
            </>
          }
        >
          {copy.emptyAbout}
        </EmptyState>
      </Screen>
    )
  }
  return (
    <Screen title={copy.title} width="wide">
      <Loaded query={taste}>{(loaded) => <Learned page={loaded} />}</Loaded>
    </Screen>
  )
}

/** How far a signal leans, in the five steps the page has words for: what the owner said comes first. */
const stepOf = ({ verdict, lean }: SignalView): number => (verdict !== null ? { more: 2, neutral: 0, less: -2 }[verdict] : { likes: 2, 'leans-to': 1, none: 0, 'leans-away': -1, avoids: -2 }[lean])
const byStrength = (a: SignalView, b: SignalView) => Math.abs(stepOf(b)) - Math.abs(stepOf(a)) || Math.abs(b.value) - Math.abs(a.value)

function Learned({ page }: { page: TastePage }) {
  const [open, setOpen] = useState<string>()
  const group = (name: TasteGroup) => <Group key={name} name={name} signals={page.signals.filter((signal) => signal.group === name)} open={open} onOpen={setOpen} />
  const [first, ...rest] = TASTE_GROUPS
  return (
    <>
      <Leanings signals={page.signals} />
      <div className="grid items-start gap-8 desk:grid-cols-2">
        {group(first)}
        <div className="flex flex-col gap-8">{rest.map(group)}</div>
      </div>
    </>
  )
}

const MOST_NAMED = 3

/** The few worth naming: what the owner said, then the strongest of each group in the page's order. */
function worthNaming(ranked: readonly SignalView[]): SignalView[] {
  const learned = TASTE_GROUPS.flatMap((group) => ranked.find((signal) => signal.group === group && signal.verdict === null) ?? [])
  return [...ranked.filter((signal) => signal.verdict !== null), ...learned].slice(0, MOST_NAMED)
}

/** What the picks lean on now, in a sentence or two. */
function Leanings({ signals }: { signals: readonly SignalView[] }) {
  const ranked = [...signals].sort(byStrength)
  const names = (some: readonly SignalView[]) => new Intl.ListFormat(undefined, { type: 'conjunction' }).format(worthNaming(some).map((signal) => signalName(signal.key, signal.label)))
  const to = ranked.filter((signal) => stepOf(signal) > 0)
  const away = ranked.filter((signal) => stepOf(signal) < 0)
  return (
    <Card label={copy.leaning}>
      <div aria-live="polite" className="flex flex-col gap-2">
        <p className="wide m-0 text-title leading-snug font-semibold">{to.length > 0 ? copy.leansTo(names(to)) : copy.noLean}</p>
        {away.length > 0 && <p className="m-0 text-lead text-soft">{copy.leansAway(names(away))}</p>}
      </div>
      <p className="m-0 text-body text-dim">{copy.nextAsk}</p>
    </Card>
  )
}

interface GroupProps {
  name: TasteGroup
  signals: readonly SignalView[]
  open: string | undefined
  onOpen: (key: string | undefined) => void
}

function Group({ name, signals, open, onOpen }: GroupProps) {
  const [all, setAll] = useState(false)
  const id = useId()
  // What was learned, the best liked first, then the rest in the list's order. A correction moves no
  // row, so none jumps from under the thumb.
  const inOrder = [...signals.filter((signal) => signal.walks > 0).sort((a, b) => b.value - a.value), ...signals.filter((signal) => signal.walks === 0)]
  const known = inOrder.filter((signal) => signal.walks > 0 || signal.verdict !== null)
  const silent = signals.length - known.length
  const shown = all ? inOrder : known
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="px-1">
        <SectionTitle id={id}>{copy.groups[name]}</SectionTitle>
      </div>
      <ul className="glass m-0 flex list-none flex-col rounded-card p-0 [&>li+li]:border-t [&>li+li]:border-line">
        {shown.map((signal) => (
          <SignalRow key={signal.key} signal={signal} open={open === signal.key} onOpen={() => onOpen(open === signal.key ? undefined : signal.key)} />
        ))}
        {silent > 0 && !all && (
          <li>
            <button type="button" onClick={() => setAll(true)} className="press flex min-h-16 w-full items-center justify-between gap-4 rounded-card px-5 py-3 text-left text-body font-semibold text-beam-ink">
              {known.length > 0 ? copy.showMore(silent) : copy.showAll(silent)}
              <ChevronDown aria-hidden size={24} className="shrink-0" />
            </button>
          </li>
        )}
      </ul>
    </section>
  )
}

function SignalRow({ signal, open, onOpen }: { signal: SignalView; open: boolean; onOpen: () => void }) {
  const toast = useToast()
  const correct = useCorrect()
  const id = useId()
  const name = signalName(signal.key, signal.label)
  const say = (verdict: TasteVerdict | null) => {
    if (verdict !== signal.verdict) correct.mutate({ key: signal.key, verdict }, { onError: (error) => toast({ text: error.message, tone: 'problem' }) })
  }
  return (
    <li>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={onOpen} className="press flex min-h-20 w-full items-center gap-4 rounded-card px-5 py-3.5 text-left text-ink">
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-lead font-semibold [overflow-wrap:anywhere]">{name.charAt(0).toUpperCase() + name.slice(1)}</span>
          <span className="numbers text-body text-soft">{signal.verdict === null ? copy.behind(signal.walks, signal.loved) : copy.youSet}</span>
        </span>
        <span className="flex w-24 shrink-0 flex-col items-end gap-2.5 desk:w-32">
          <span className={clsx('text-body font-semibold', signal.verdict !== null ? 'text-beam-ink' : signal.lean === 'none' ? 'font-normal text-dim' : 'text-ink')}>{signal.verdict === null ? copy.leans[signal.lean] : copy.said[signal.verdict]}</span>
          <LeanMeter step={stepOf(signal)} />
        </span>
        <ChevronDown aria-hidden size={24} className={clsx('shrink-0 text-dim transition-transform duration-200', open && 'rotate-180')} />
      </button>
      {open && (
        <div id={id} className="flex flex-col gap-3 px-5 pb-5">
          <Segmented
            hideLabel
            label={copy.choose(name)}
            value={signal.verdict ?? 'learned'}
            onChange={(choice) => say(choice === 'learned' ? null : choice)}
            options={[
              { value: 'more', label: copy.more },
              { value: 'learned', label: copy.asLearned },
              { value: 'less', label: copy.less },
              { value: 'neutral', label: copy.ignore },
            ]}
          />
          {signal.verdict !== null && (
            <div className="flex flex-wrap items-center justify-between gap-x-4">
              <p className="m-0 text-body text-soft">{signal.walks === 0 ? copy.nothingLearned : copy.wasLearned(copy.leans[signal.lean], signal.walks, signal.loved)}</p>
              <Button kind="quiet" icon={RotateCcw} className="-ml-4" onClick={() => say(null)}>
                {copy.backToLearned}
              </Button>
            </div>
          )}
        </div>
      )}
    </li>
  )
}

/** Five steps either side of a middle mark: to the right is more, to the left is less. */
function LeanMeter({ step }: { step: number }) {
  return (
    <span aria-hidden className="well relative h-3 w-full overflow-hidden rounded-full">
      <span
        className={clsx('absolute inset-y-0 transition-[width] duration-300 ease-out', step >= 0 ? 'left-1/2 rounded-r-full bg-beam' : 'right-1/2 rounded-l-full bg-stop')}
        style={{ width: `${Math.abs(step) * 25}%` }}
      />
      <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-ink opacity-70" />
    </span>
  )
}
