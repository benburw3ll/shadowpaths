// One line while drives are worked out. It never holds up an ask.
import { Notice, Progress } from '../../ui/Card.tsx'
import type { DriveRun } from '../drive/data.ts'
import { copy } from './copy.ts'

export function DriveWork({ drives }: { drives: DriveRun }) {
  if (drives.running && drives.progress && drives.progress.of > 0) return <Progress label={copy.working} {...drives.progress} />
  if (drives.ended === 'down') return <Notice tone="care">{copy.drivesDown}</Notice>
  return null
}
