// The States section of Settings: which states places are pulled from. Which are on is private, so
// the list starts empty and lives only in the database.
import { Map } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../ui/Button.tsx'
import { Notice } from '../../ui/Card.tsx'
import { Chip, ChipGroup } from '../../ui/Chip.tsx'
import { SearchField } from '../../ui/Field.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import { Loaded, Skeleton } from '../../ui/States.tsx'
import { copy } from './copy.ts'
import { useSetStates, useStates } from './data.ts'
import { STATES, stateName } from './states.ts'

export function StatesSection() {
  const states = useStates()
  const set = useSetStates()
  const [choosing, setChoosing] = useState(false)
  const [text, setText] = useState('')
  const found = STATES.filter(([, name]) => name.toLowerCase().includes(text.trim().toLowerCase()))
  const choose = () => {
    setText('')
    setChoosing(true)
  }
  return (
    <Loaded query={states} loading={<Skeleton className="h-32 w-full" />}>
      {(on) => {
        const toggle = (key: string) => set.mutate(on.includes(key) ? on.filter((other) => other !== key) : [...on, key].sort())
        return (
          <>
            <p className="m-0 text-body text-soft">{on.length === 0 ? copy.noStates : copy.statesAbout}</p>
            {on.length > 0 && (
              <ChipGroup label={copy.states} hideLabel>
                {on.map((key) => (
                  <Chip key={key} icon={Map} onPress={choose} onRemove={() => toggle(key)}>
                    {stateName(key)}
                  </Chip>
                ))}
              </ChipGroup>
            )}
            {set.isError && <Notice tone="stop">{set.error.message}</Notice>}
            <Button size="large" wide onClick={choose}>
              {on.length === 0 ? copy.choose : copy.change}
            </Button>
            {choosing && (
              <Sheet
                open
                onClose={() => setChoosing(false)}
                title={copy.chooseTitle}
                actions={
                  <Button kind="primary" size="large" wide onClick={() => setChoosing(false)}>
                    {copy.done}
                  </Button>
                }
              >
                {set.isError && <Notice tone="stop">{set.error.message}</Notice>}
                <SearchField label={copy.find} placeholder={copy.find} value={text} onChange={setText} />
                {found.length === 0 && <p className="m-0 text-lead text-soft">{copy.findNone}</p>}
                <ChipGroup label={copy.states} hideLabel>
                  {found.map(([key, name]) => (
                    <Chip key={key} on={on.includes(key)} onPress={() => toggle(key)}>
                      {name}
                    </Chip>
                  ))}
                </ChipGroup>
              </Sheet>
            )}
          </>
        )
      }}
    </Loaded>
  )
}
