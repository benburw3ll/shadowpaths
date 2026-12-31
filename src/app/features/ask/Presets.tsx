// Saved asks: chips that fill the form with one tap, and the two sheets that save and change them.
import { Bookmark, BookmarkPlus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { AskPreset } from '../../../shared/contracts/ask.ts'
import type { Ask } from '../../../shared/contracts/core.ts'
import { newId } from '../../../shared/ids.ts'
import { Button, IconButton } from '../../ui/Button.tsx'
import { Notice } from '../../ui/Card.tsx'
import { Chip, ChipGroup } from '../../ui/Chip.tsx'
import { uiCopy } from '../../ui/copy.ts'
import { Field } from '../../ui/Field.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import { useToast } from '../../ui/Toast.tsx'
import { copy } from './copy.ts'
import { useRemovePreset, useSavePreset } from './data.ts'

/** Whether two asks ask for the same thing. The order the tags were tapped in says nothing. */
export const sameAsk = (a: Ask, b: Ask) => a.start_point_id === b.start_point_id && a.drive_min === b.drive_min && a.walk_min === b.walk_min && a.isolated === b.isolated && [...a.tags].sort().join() === [...b.tags].sort().join()

/** The saved asks, above the dials. Nothing shows until there is one. */
export function PresetChips({ presets, ask, onFill }: { presets: readonly AskPreset[]; ask: Ask; onFill: (ask: Ask) => void }) {
  const [editing, setEditing] = useState(false)
  return (
    <>
      {presets.length > 0 && (
        <ChipGroup
          label={copy.presets}
          hint={
            <button type="button" onClick={() => setEditing(true)} className="press -my-3 min-h-12 rounded-badge px-2 text-body font-semibold text-beam-ink">
              {copy.edit}
            </button>
          }
        >
          {presets.map((preset) => (
            <Chip key={preset.id} on={sameAsk(preset.ask, ask)} icon={Bookmark} onPress={() => onFill(preset.ask)}>
              {preset.name}
            </Chip>
          ))}
        </ChipGroup>
      )}
      <EditPresets key={String(editing)} presets={presets} open={editing} onClose={() => setEditing(false)} />
    </>
  )
}

/** The form as it stands, kept under a name that is already filled in. */
export function SavePreset({ ask, suggest, presets }: { ask: Ask; suggest: string; presets: readonly AskPreset[] }) {
  const [name, setName] = useState<string | null>(null)
  const save = useSavePreset()
  const toast = useToast()
  const close = () => {
    setName(null)
    save.reset()
  }
  return (
    <>
      <Button kind="quiet" icon={BookmarkPlus} onClick={() => setName(suggest)}>
        {copy.save}
      </Button>
      <Sheet
        open={name !== null}
        onClose={close}
        title={copy.save}
        actions={
          <Button
            kind="primary"
            size="large"
            wide
            busy={save.isPending}
            disabled={!name?.trim()}
            onClick={() =>
              save.mutate(
                { id: newId(), name: name!.trim(), ask, sort: Math.min(1000, Math.max(-1, ...presets.map((preset) => preset.sort)) + 1) },
                {
                  onSuccess: () => {
                    close()
                    toast({ text: copy.saved })
                  },
                },
              )
            }
          >
            {copy.savePreset}
          </Button>
        }
      >
        <p className="m-0 text-body text-soft">{copy.saveAbout}</p>
        <Field label={copy.presetName} value={name ?? ''} onChange={setName} maxLength={40} />
        {save.error && <Notice tone="stop">{save.error.message}</Notice>}
      </Sheet>
    </>
  )
}

function EditPresets({ presets, open, onClose }: { presets: readonly AskPreset[]; open: boolean; onClose: () => void }) {
  const [names, setNames] = useState<Record<string, string>>({})
  const save = useSavePreset()
  const remove = useRemovePreset()
  const toast = useToast()
  const nameOf = (preset: AskPreset) => names[preset.id] ?? preset.name
  const failed = save.error ?? remove.error

  const done = async () => {
    try {
      for (const preset of presets) {
        const name = nameOf(preset).trim()
        if (name !== '' && name !== preset.name) await save.mutateAsync({ ...preset, name })
      }
      onClose()
    } catch {
      // The sheet stays open and says what went wrong.
    }
  }
  const takeOut = (preset: AskPreset) =>
    remove.mutate(preset.id, {
      onSuccess: () => {
        if (presets.length === 1) onClose()
        toast({ text: copy.removed(preset.name), onUndo: () => save.mutate(preset) })
      },
    })

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={copy.editTitle}
      actions={
        <Button kind="primary" size="large" wide busy={save.isPending} onClick={() => void done()}>
          {copy.done}
        </Button>
      }
    >
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {presets.map((preset) => (
          <li key={preset.id} className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <Field label={copy.presetName} hideLabel value={nameOf(preset)} onChange={(name) => setNames({ ...names, [preset.id]: name })} maxLength={40} />
            </div>
            <IconButton icon={Trash2} label={uiCopy.remove(preset.name)} kind="quiet" size="large" onClick={() => takeOut(preset)} />
          </li>
        ))}
      </ul>
      {failed && <Notice tone="stop">{failed.message}</Notice>}
    </Sheet>
  )
}
