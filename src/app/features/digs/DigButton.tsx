// The button that starts a dig, under the picks. It always says what is left of the month's money,
// asks once before it spends any, and says why when it can't. Nothing else starts a dig.
import { Coins, Hourglass, type LucideIcon, Pickaxe, Radar } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import type { Ask } from '../../../shared/contracts/core.ts'
import type { DigBudget } from '../../../shared/contracts/digs.ts'
import { Button, ButtonLink } from '../../ui/Button.tsx'
import { Notice } from '../../ui/Card.tsx'
import { uiCopy } from '../../ui/copy.ts'
import { Sheet } from '../../ui/Sheet.tsx'
import { copy } from './copy.ts'
import { dollars, useBudget, useStartDig } from './data.ts'

export interface DigButtonProps {
  /** The ask as it was made, and its id. */
  ask: Ask
  askId: string
}

export function DigButton({ ask, askId }: DigButtonProps) {
  const [asking, setAsking] = useState(false)
  const budget = useBudget()
  const start = useStartDig()
  const navigate = useNavigate()
  const money = budget.data

  const press = () =>
    start.mutate(
      { ask, ask_id: askId },
      {
        onSuccess: ({ id, refusal }) => {
          if (refusal === null) void navigate(`/digs/${id}`)
        },
      },
    )

  const line = money ? (money.refusal === null ? copy.left(dollars(money.left_micro_usd), money.about_digs) : copy.refusals[money.refusal]) : budget.isError ? budget.error.message : uiCopy.loading
  const problem = start.data?.refusal ? copy.refusals[start.data.refusal] : start.error?.message

  return (
    <div className="flex flex-col gap-2.5">
      <Button icon={Pickaxe} size="large" wide disabled={money?.refusal !== null} aria-describedby="dig-line" onClick={() => setAsking(true)}>
        {copy.dig}
      </Button>
      <p id="dig-line" className="numbers m-0 px-2 text-center text-body text-soft">
        {line}
      </p>
      {money?.running_id && (
        <ButtonLink kind="quiet" wide to={`/digs/${money.running_id}`}>
          {copy.seeRunning}
        </ButtonLink>
      )}
      {money?.running_id === null && money.last_id !== null && (
        <ButtonLink kind="quiet" wide to="/digs/latest">
          {copy.last}
        </ButtonLink>
      )}
      {money && (
        <Sheet
          open={asking}
          onClose={() => {
            setAsking(false)
            start.reset()
          }}
          title={copy.startTitle}
          actions={
            <>
              {problem && <Notice tone="stop">{problem}</Notice>}
              <Button kind="primary" size="large" wide busy={start.isPending} disabled={problem !== undefined && start.data !== undefined} onClick={press}>
                {copy.start}
              </Button>
            </>
          }
        >
          <Facts money={money} />
        </Sheet>
      )}
    </div>
  )
}

/** What a press does, before it does it: what goes out, how long it takes and what it costs. */
function Facts({ money }: { money: DigBudget }) {
  const average = money.average_micro_usd === null ? null : dollars(money.average_micro_usd)
  const facts: { icon: LucideIcon; title: string; about: string }[] = [
    { icon: Radar, title: copy.sends, about: copy.sendsAbout },
    { icon: Hourglass, title: copy.takes, about: copy.takesAbout },
    { icon: Coins, title: copy.costs, about: copy.costsAbout(average, dollars(money.reserve_micro_usd), dollars(money.left_micro_usd)) },
  ]
  return (
    <ul className="m-0 flex list-none flex-col gap-5 p-0">
      {facts.map(({ icon: Icon, title, about }) => (
        <li key={title} className="flex items-start gap-4">
          <span className="glass-inner flex size-13 shrink-0 items-center justify-center rounded-control text-beam-ink">
            <Icon aria-hidden size={26} strokeWidth={1.9} />
          </span>
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-lead font-semibold">{title}</span>
            <span className="numbers text-body text-soft">{about}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}
