// One dig: the wait, and then what it found. It can be left and come back to, because the dig goes
// on by itself. What was dropped shows as counts, and never by name (hard rule 7).
import { clsx } from 'clsx'
import { Check, Circle, CircleAlert, CircleQuestionMark, LoaderCircle, Pickaxe } from 'lucide-react'
import { useParams } from 'react-router'
import type { Dig, DigPlace } from '../../../shared/contracts/digs.ts'
import { momentDay } from '../../lib/format.ts'
import { Badge, TrustStrip } from '../../ui/Badge.tsx'
import { ButtonLink } from '../../ui/Button.tsx'
import { Card, ListGroup, ListRow, SectionTitle } from '../../ui/Card.tsx'
import { PlaceMark } from '../../ui/PlaceMark.tsx'
import { Screen } from '../../ui/Screen.tsx'
import { EmptyState, Loaded, StateView } from '../../ui/States.tsx'
import { copy } from './copy.ts'
import { dollars, isUnderWay, useDig } from './data.ts'

const askPath = (dig: Dig) => (dig.ask_id === null ? '/' : `/?ask=${dig.ask_id}`)

/** `/digs/:id`, and `/digs/latest` for the last one. */
export function DigScreen() {
  const { id = 'latest' } = useParams()
  const dig = useDig(id)
  if (dig.data === undefined) {
    return (
      <Screen title={copy.last} back="/">
        <Loaded query={dig}>{() => null}</Loaded>
      </Screen>
    )
  }
  const found = dig.data.dig
  if (found === null) return <NoDig />
  if (isUnderWay(found)) return <Waiting dig={found} />
  return found.status === 'done' ? <Result dig={found} /> : <Failed dig={found} />
}

function NoDig() {
  return (
    <Screen title={copy.last} back="/">
      <EmptyState icon={Pickaxe} title={copy.none}>
        {copy.noneAbout}
      </EmptyState>
    </Screen>
  )
}

const STEPS = ['queued', 'running', 'checking'] as const

function Waiting({ dig }: { dig: Dig }) {
  const at = STEPS.findIndex((step) => step === dig.status)
  return (
    <Screen title={copy.digging} lead={copy.diggingLead} back="/">
      <Card label={copy.digging}>
        <ol className="m-0 flex list-none flex-col gap-1 p-0" aria-live="polite">
          {STEPS.map((step, i) => {
            const Icon = i < at ? Check : i === at ? LoaderCircle : Circle
            return (
              <li key={step} aria-current={i === at ? 'step' : undefined} className="flex min-h-15 items-center gap-4">
                <span className={clsx('flex size-12 shrink-0 items-center justify-center rounded-full', i === at ? 'glass-lit' : 'well', i < at && 'text-good', i > at && 'text-dim')}>
                  <Icon aria-hidden size={24} strokeWidth={2.2} className={clsx(i === at && 'turning')} />
                </span>
                <span className={clsx('text-lead', i === at ? 'font-semibold' : 'text-soft')}>{copy.steps[step]}</span>
                {i <= at && <span className="sr-only">{i === at ? copy.stepNow : copy.stepDone}</span>}
              </li>
            )
          })}
        </ol>
      </Card>
    </Screen>
  )
}

function Failed({ dig }: { dig: Dig }) {
  const why = dig.failure === null ? '' : dig.failure in copy.failures ? copy.failures[dig.failure as keyof typeof copy.failures] : copy.refusals[dig.failure as keyof typeof copy.refusals]
  return (
    <Screen title={copy.last} back="/">
      <StateView
        icon={CircleAlert}
        tone="problem"
        title={copy.failedTitle}
        action={
          <ButtonLink size="large" wide to={askPath(dig)}>
            {copy.backToAsk}
          </ButtonLink>
        }
      >
        {why} {dig.cost_micro_usd > 0 ? copy.counted(dollars(dig.cost_micro_usd)) : copy.nothingSpent}
      </StateView>
    </Screen>
  )
}

function Result({ dig }: { dig: Dig }) {
  const { checked, candidates, known, dropped } = dig
  const [day, cost] = [momentDay(dig.created_at), dollars(dig.cost_micro_usd)]
  const nothing = checked.length + candidates.length === 0
  return (
    <Screen
      title={copy.foundTitle(checked.length)}
      lead={nothing ? copy.nothingLead(day, cost) : copy.foundLead(day, cost)}
      back="/"
      bottom={
        dig.fits &&
        dig.ask_id !== null && (
          <ButtonLink kind="primary" size="large" wide to={askPath(dig)}>
            {copy.askAgain}
          </ButtonLink>
        )
      }
    >
      {checked.map((place) => (
        <Found key={place.place_id} place={place} />
      ))}

      {candidates.length > 0 && (
        <section className="flex flex-col gap-4" aria-label={copy.almost}>
          <div className="flex flex-col gap-1 px-1">
            <SectionTitle>{copy.almost}</SectionTitle>
            <p className="m-0 text-body text-soft">{copy.almostAbout}</p>
          </div>
          <ListGroup label={copy.almost}>
            {candidates.map((place) => (
              <ListRow key={place.place_id} to={`/places/${place.place_id}`} mark={<PlaceMark seed={place.place_id} tag={place.tag ?? undefined} muted />} title={place.name} about={place.what_is_there}>
                {place.lacks.map((lack) => (
                  <Badge key={lack} icon={CircleQuestionMark} tone="care">
                    {copy.lacks[lack]}
                  </Badge>
                ))}
              </ListRow>
            ))}
          </ListGroup>
        </section>
      )}

      {(known > 0 || dropped.length > 0) && (
        <Card tone="muted" label={copy.leftOut}>
          <SectionTitle>{copy.leftOut}</SectionTitle>
          <dl className="m-0 flex flex-col gap-3">
            {[...(known > 0 ? [{ why: copy.known, count: known }] : []), ...dropped.map(({ reason, count }) => ({ why: copy.drops[reason], count }))].map(({ why, count }) => (
              <div key={why} className="flex items-baseline justify-between gap-4">
                <dt className="text-body text-soft">{why}</dt>
                <dd className="numbers m-0 text-lead font-semibold">{count}</dd>
              </div>
            ))}
          </dl>
        </Card>
      )}
    </Screen>
  )
}

/** A find that passed every check, with the three facts that were checked. */
function Found({ place }: { place: DigPlace }) {
  return (
    <Card as="article" label={place.name}>
      <div className="flex items-center gap-4">
        <PlaceMark seed={place.place_id} tag={place.tag ?? undefined} />
        <h2 className="wide m-0 min-w-0 text-title font-semibold [overflow-wrap:anywhere]">{place.name}</h2>
      </div>
      {place.what_is_there && <p className="m-0 text-lead text-soft">{place.what_is_there}</p>}
      <TrustStrip parking={place.parking} access={place.access} dogs={place.dogs} />
      <ButtonLink to={`/places/${place.place_id}`} wide>
        {copy.open}
      </ButtonLink>
    </Card>
  )
}
