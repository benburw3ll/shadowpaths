// The dig budget on the Settings screen, to read only: no screen and no route changes it
// (docs/adr/0006, decision 5).
import { Notice } from '../../ui/Card.tsx'
import { Loaded, Skeleton } from '../../ui/States.tsx'
import { copy } from './copy.ts'
import { dollars, useBudget } from './data.ts'

export function BudgetSection() {
  const budget = useBudget()
  return (
    <Loaded query={budget} loading={<Skeleton className="h-32 w-full" />}>
      {(money) => (
        <>
          <p className="m-0 flex flex-col gap-1">
            <span className="wide numbers text-display font-semibold">{dollars(money.left_micro_usd)}</span>
            <span className="numbers text-body text-soft">{copy.budgetLeft(money.cap_micro_usd === null ? copy.noCap : dollars(money.cap_micro_usd))}</span>
          </p>
          <p className="numbers m-0 text-body text-soft">
            {copy.budgetSpent(dollars(money.spent_micro_usd))} {copy.budgetReserve(dollars(money.reserve_micro_usd))} {copy.modes[money.mode]}
          </p>
          {money.refusal !== null && money.refusal !== 'busy' && <Notice tone="care">{copy.refusals[money.refusal]}</Notice>}
          <Notice>{copy.budgetFixed}</Notice>
        </>
      )}
    </Loaded>
  )
}
