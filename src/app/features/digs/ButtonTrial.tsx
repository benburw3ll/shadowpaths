// The dig button by itself with an ask from Home, in `pnpm dev` only (/gallery/dig), so it can be
// looked at and pressed without going through an ask first.
import { useState } from 'react'
import { newId } from '../../../shared/ids.ts'
import { Screen } from '../../ui/Screen.tsx'
import { Loaded } from '../../ui/States.tsx'
import { useStartPoints } from '../start/data.ts'
import { DigButton } from './DigButton.tsx'

export function ButtonTrial() {
  const points = useStartPoints()
  const [askId] = useState(() => newId())
  return (
    <Screen title="The dig button">
      <Loaded query={points}>{({ home }) => home && <DigButton ask={{ version: 1, start_point_id: home.id, drive_min: 45, walk_min: 60, tags: ['ruins'], isolated: true }} askId={askId} />}</Loaded>
    </Screen>
  )
}
