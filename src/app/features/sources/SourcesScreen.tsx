// Where the places come from: each source in the words its licence asks for (docs/adr/0004,
// decision 9), and when each was last pulled.
import { Building2, CircleCheck, CirclePause, Landmark, type LucideIcon, Map, Network, RefreshCw, Shapes, Trees } from 'lucide-react'
import type { SourcePullStatus } from '../../../shared/contracts/core.ts'
import { type SourcePullView, sourceName } from '../../../shared/contracts/sources.ts'
import { momentDay } from '../../lib/format.ts'
import { ListGroup, ListRow, SectionTitle } from '../../ui/Card.tsx'
import { Screen } from '../../ui/Screen.tsx'
import { Loaded } from '../../ui/States.tsx'
import { copy } from './copy.ts'
import { useSources } from './data.ts'
import { stateName } from './states.ts'

const ICONS: Record<string, LucideIcon> = { osm: Map, geofabrik: Shapes, padus: Trees, wikidata: Network, nrhp: Landmark }
const STATUS_ICONS: Record<SourcePullStatus, LucideIcon> = { done: CircleCheck, paused: CirclePause, running: RefreshCw }

const pullLine = ({ status, started_at, finished_at }: SourcePullView) => copy.status[status](momentDay(finished_at ?? started_at))

export function SourcesScreen() {
  const sources = useSources()
  return (
    <Screen title={copy.title} lead={copy.lead} back="/settings">
      <Loaded query={sources}>
        {({ credits, pulls }) => (
          <>
            <section aria-label={copy.pulls} className="flex flex-col gap-3">
              <div className="px-1">
                <SectionTitle>{copy.pulls}</SectionTitle>
              </div>
              {pulls.length === 0 ? (
                <p className="m-0 px-1 text-lead text-soft">{copy.noPulls}</p>
              ) : (
                <ListGroup label={copy.pulls}>
                  {pulls.map((pull) => (
                    <ListRow
                      key={`${pull.source} ${pull.state_key}`}
                      icon={STATUS_ICONS[pull.status]}
                      title={copy.pull(sourceName(pull.source), stateName(pull.state_key))}
                      about={pullLine(pull)}
                      end={
                        <>
                          <span className="block text-lead font-semibold text-ink">{pull.rows_written.toLocaleString()}</span>
                          {copy.rows}
                        </>
                      }
                    />
                  ))}
                </ListGroup>
              )}
            </section>
            <section aria-label={copy.credits} className="flex flex-col gap-3">
              <div className="px-1">
                <SectionTitle>{copy.credits}</SectionTitle>
              </div>
              <ListGroup label={copy.credits}>
                {credits.map((credit) => (
                  <ListRow key={credit.key} icon={ICONS[credit.key] ?? Building2} title={credit.words} about={credit.about} href={credit.url ?? undefined} />
                ))}
              </ListGroup>
            </section>
          </>
        )}
      </Loaded>
    </Screen>
  )
}
