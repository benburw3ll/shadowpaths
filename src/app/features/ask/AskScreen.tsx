// The Ask tab. One path holds its four views, so the tab stays lit, the phone's back gesture works
// and the form keeps what was set: the form at `/`, where from at `/?from`, the picks at `/?picks`
// and the chosen place at `/?chosen`. `/?ask=<id>` asks a stored ask again and lands on its picks.
import { Bookmark, ChevronRight, History, House, type LucideIcon, MapPin, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { type AskFormAnswer, driveBand } from '../../../shared/contracts/ask.ts'
import type { Ask, StartPoint } from '../../../shared/contracts/core.ts'
import { isNoSignal } from '../../lib/api.ts'
import { ago, distance, minutes } from '../../lib/format.ts'
import { Button } from '../../ui/Button.tsx'
import { Card, Notice } from '../../ui/Card.tsx'
import { Chip, ChipGroup } from '../../ui/Chip.tsx'
import { Dial } from '../../ui/Dial.tsx'
import { Screen } from '../../ui/Screen.tsx'
import { Failure, Loading, Skeleton } from '../../ui/States.tsx'
import { tagIcon } from '../../ui/PlaceMark.tsx'
import { Toggle } from '../../ui/Choice.tsx'
import { type DriveRun, useDriveRun, useDriveStatus } from '../drive/data.ts'
import { useStartPoints } from '../start/data.ts'
import { copy } from './copy.ts'
import { useAskForm, useChosenPick, useLastPicks, useOnline, useRunAsk, useStoredAsk } from './data.ts'
import { DriveWork } from './DriveWork.tsx'
import { FromScreen } from './FromScreen.tsx'
import { ChosenView, PicksView } from './Picks.tsx'
import { PresetChips, SavePreset, sameAsk } from './Presets.tsx'
import { useRecheck } from './recheck.ts'

/** What the form opens with before there has been an ask. */
const FIRST = { version: 1, drive_min: 40, walk_min: 45, tags: [], isolated: false } as const
/** The walk's dial, in minutes. */
const WALK = { min: 10, max: 240, step: 5 } as const

export function AskScreen() {
  const [params] = useSearchParams()
  const online = useOnline()
  const form = useAskForm()
  const points = useStartPoints()
  const last = useLastPicks()
  const checking = useRecheck(online)

  // With no signal there is nothing to ask, so what was kept is the screen. While the app has not
  // answered yet, or refuses, what was kept is still one tap away.
  const noForm = form.data === undefined || !points.data?.home
  const noSignal = !online || isNoSignal(form.error) || isNoSignal(points.error)
  if (noForm && params.has('chosen')) return <ChosenView checking={checking} />
  if (noForm && !noSignal && params.has('picks')) return <PicksView checking={checking} />
  if (noForm && noSignal && last.isFetched) {
    return <PicksView offline checking={checking} onRetry={() => void Promise.all([form.refetch(), points.refetch()])} />
  }
  if (noForm) {
    const failed = form.error ?? points.error
    return (
      <Screen title={copy.title} width="wide">
        <Kept checking={checking} />
        {failed && !noSignal ? (
          <Failure error={failed} onRetry={() => void Promise.all([form.refetch(), points.refetch()])} />
        ) : (
          <Loading>
            <Skeleton className="h-20 w-full rounded-card" />
            <div className="grid gap-4 desk:grid-cols-2">
              <Skeleton className="h-84 w-full rounded-card" />
              <Skeleton className="h-84 w-full rounded-card" />
            </div>
          </Loading>
        )}
      </Screen>
    )
  }
  return <Asking form={form.data!} home={points.data!.home!} others={points.data!.others} checking={checking} />
}

function Asking({ form, home, others, checking }: { form: AskFormAnswer; home: StartPoint; others: readonly StartPoint[]; checking: boolean }) {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [draft, setDraft] = useState<Ask | null>(null)
  const again = params.get('ask')
  const stored = useStoredAsk(again)
  const run = useRunAsk()

  const points = [home, ...others]
  const live = new Set(form.tags.map((tag) => tag.slug))
  /** An ask as it can be made today: a start point or a tag no longer in use drops out of it. */
  const today = (ask: Ask): Ask => ({
    ...ask,
    start_point_id: points.some((point) => point.id === ask.start_point_id) ? ask.start_point_id : home.id,
    drive_min: Math.min(ask.drive_min, form.limits.max_drive_min),
    tags: ask.tags.filter((tag) => live.has(tag)),
  })
  const ask = draft ?? today(stored.data?.ask ?? form.last ?? { ...FIRST, tags: [], start_point_id: home.id })

  const status = useDriveStatus(ask.start_point_id)
  const drives = useDriveRun(ask.start_point_id)
  const work = drives.start
  // An estimate is a drive already worked out. Trying one again is for Settings: here it would ask the
  // service for the same spots each time the tab opens.
  const needsWork = status.data !== undefined && status.data.todo > 0 && !drives.running && drives.ended === null
  useEffect(() => {
    if (needsWork) work()
  }, [needsWork, work])

  const make = (what: Ask, replace = false) => run.mutate(what, { onSuccess: () => void navigate('/?picks', { replace }) })

  // A link that asks again: once, as soon as the stored ask is here and the drives it can count on are
  // worked out. A dig's find is new, so its spot has none yet and would be left out of its own answer.
  const drivesReady = drives.ended !== null || status.isError || (status.data?.todo === 0 && !status.isFetching)
  const asked = useRef<string>(null)
  useEffect(() => {
    if (!stored.data || !drivesReady || asked.current === stored.data.id) return
    asked.current = stored.data.id
    make(today(stored.data.ask), true)
  })

  if (params.has('picks')) return <PicksView checking={checking} now={{ start: ask.start_point_id, drives, todo: status.data?.todo, today }} />
  if (params.has('chosen')) return <ChosenView checking={checking} />
  if (params.has('from')) {
    return (
      <FromScreen
        points={points}
        chosen={ask.start_point_id}
        onChoose={(id) => {
          setDraft({ ...ask, start_point_id: id })
          void navigate('/')
        }}
      />
    )
  }
  return (
    <Form
      form={form}
      ask={ask}
      from={points.find((point) => point.id === ask.start_point_id) ?? home}
      onChange={setDraft}
      onFill={(preset) => setDraft(today(preset))}
      onFind={() => make(ask)}
      busy={run.isPending || (again !== null && stored.isPending)}
      failed={run.error ?? stored.error}
      drives={drives}
      checking={checking}
    />
  )
}

interface FormProps {
  form: AskFormAnswer
  ask: Ask
  from: StartPoint
  onChange: (ask: Ask) => void
  onFill: (preset: Ask) => void
  onFind: () => void
  busy: boolean
  failed: Error | null
  drives: DriveRun
  checking: boolean
}

function Form({ form, ask, from, onChange, onFill, onFind, busy, failed, drives, checking }: FormProps) {
  const { max_drive_min: maxDrive, flex_accept_min: flex, walk_pace_m_per_min: pace } = form.limits
  const band = driveBand(ask.drive_min, flex)
  const set = (part: Partial<Ask>) => onChange({ ...ask, ...part })
  const tags = form.tags.filter((tag) => ask.tags.includes(tag.slug))
  const FromIcon = from.kind === 'home' ? House : MapPin
  const known = form.presets.some((preset) => sameAsk(preset.ask, ask))
  return (
    <Screen
      title={copy.title}
      lead={
        <Link to="/?from" className="press -ml-2 inline-flex min-h-12 items-center gap-2.5 rounded-chip px-2 text-lead text-soft no-underline">
          <FromIcon aria-hidden size={24} strokeWidth={2} className="shrink-0 text-beam-ink" />
          <span>
            {copy.from} <strong className="font-semibold text-ink">{from.label}</strong>
          </span>
          <ChevronRight aria-hidden size={22} className="shrink-0 text-dim" />
        </Link>
      }
      width="wide"
      bottom={
        <>
          {failed && (
            <div className="glass-sheet rounded-control">
              <Notice tone="stop">{failed.message}</Notice>
            </div>
          )}
          {/* The form slides under the button, so the button stands on glass that lets nothing show through. */}
          <div className="glass-sheet rounded-control">
            <Button kind="primary" size="large" wide icon={Search} busy={busy} onClick={onFind}>
              {copy.find}
            </Button>
          </div>
        </>
      }
    >
      <Kept checking={checking} />
      <PresetChips presets={form.presets} ask={ask} onFill={onFill} />
      <DriveWork drives={drives} />
      <div className="grid gap-4 desk:grid-cols-2 desk:gap-6">
        <Card label={copy.drive}>
          <Dial
            label={copy.drive}
            value={ask.drive_min}
            onChange={(drive_min) => set({ drive_min })}
            min={5}
            max={maxDrive}
            step={5}
            major={20}
            unit={copy.unit}
            band={band}
            caption={copy.band(ask.drive_min, band.from, band.to)}
            presets={[20, 40, 60, 90].filter((min) => min <= maxDrive)}
          />
        </Card>
        <Card label={copy.walk}>
          <Dial label={copy.walk} value={ask.walk_min} onChange={(walk_min) => set({ walk_min })} {...WALK} major={30} unit={copy.unit} caption={copy.walkIs(distance(ask.walk_min * pace))} presets={[20, 45, 60, 90]} />
        </Card>
      </div>
      <Card label={copy.kinds}>
        <ChipGroup label={copy.kinds} hint={copy.kindsHint}>
          {form.tags.map((tag) => {
            const on = ask.tags.includes(tag.slug)
            return (
              <Chip key={tag.slug} on={on} icon={tagIcon(tag.slug)} onPress={() => set({ tags: on ? ask.tags.filter((slug) => slug !== tag.slug) : [...ask.tags, tag.slug] })}>
                {tag.label}
              </Chip>
            )
          })}
        </ChipGroup>
        <div className="border-t border-line pt-5">
          <Toggle label={copy.isolated} about={copy.isolatedAbout} on={ask.isolated} onChange={(isolated) => set({ isolated })} />
        </div>
      </Card>
      {!known && <SavePreset ask={ask} suggest={copy.presetIs(minutes(ask.drive_min), tags, ask.isolated)} presets={form.presets} />}
    </Screen>
  )
}

/** What this device kept: the place the owner is going to, and the picks they had last. */
function Kept({ checking }: { checking: boolean }) {
  const chosen = useChosenPick()
  const last = useLastPicks()
  if (!chosen.data && !last.data) return null
  return (
    <nav aria-label={copy.kept} className="grid auto-cols-fr grid-flow-col gap-3 desk:gap-6">
      {chosen.data && (checking ? <Skeleton className="h-19 rounded-control" /> : <KeptLink to="/?chosen" icon={Bookmark} title={chosen.data.value.place.name} about={copy.chosenTitle} />)}
      {last.data && <KeptLink to="/?picks" icon={History} title={copy.lastRow} about={ago(last.data.value.created_at)} />}
    </nav>
  )
}

/** Small on purpose: the form below is what the screen is for. */
function KeptLink({ to, icon: Icon, title, about }: { to: string; icon: LucideIcon; title: string; about: string }) {
  return (
    <Link to={to} className="press glass flex min-h-19 min-w-0 items-center gap-3 rounded-control px-4 py-3 text-ink no-underline desk:px-5">
      <Icon aria-hidden size={24} strokeWidth={2} className="shrink-0 text-beam-ink" />
      <span className="flex min-w-0 flex-col">
        <span className="text-note text-soft first-letter:uppercase">{about}</span>
        <span className="text-body leading-snug font-semibold [overflow-wrap:anywhere]">{title}</span>
      </span>
    </Link>
  )
}
