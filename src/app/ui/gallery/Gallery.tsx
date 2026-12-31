// Every part of the design system in its states, on one page, in development only (`/gallery`).
// Read it before building a screen: compose these, and make no part of your own that is here.
// Every place on it is invented.
import { Bookmark, CalendarDays, Filter, Footprints, Heart, HeartCrack, MapPin, Moon, Navigation, OctagonX, Pencil, Plus, Shovel, ThumbsUp, Trash2, Undo2 } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { addDays, distance, limitResetTime, pointText, todayHere } from '../../lib/format.ts'
import { AccessBadge, AlreadyBeenBadge, Badge, DogsBadge, DriveBadge, FactList, IsolatedBadge, ParkingBadge, TrustStrip, WildcardBadge } from '../Badge.tsx'
import { Button, ButtonLink, IconButton } from '../Button.tsx'
import { Card, ListGroup, ListRow, Notice, Progress, SectionTitle, StatRow } from '../Card.tsx'
import { Chip, ChipGroup } from '../Chip.tsx'
import { ChoiceTiles, Segmented, Toggle } from '../Choice.tsx'
import { CopyText } from '../CopyText.tsx'
import { uiCopy } from '../copy.ts'
import { Dial } from '../Dial.tsx'
import { DayStepper, Field, SearchField, TextArea } from '../Field.tsx'
import { MapView } from '../MapView.tsx'
import { PlaceMark } from '../PlaceMark.tsx'
import { Screen, Tabs } from '../Screen.tsx'
import { ConfirmSheet, Sheet } from '../Sheet.tsx'
import { EmptyState, ErrorState, LimitUsed, Loading, NoSignal, NotBuiltYet, SignedOut } from '../States.tsx'
import { ToastCard, useToast } from '../Toast.tsx'

function Part({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section aria-label={name} className="flex min-w-0 break-inside-avoid flex-col gap-4 pb-10">
      <h2 className="m-0 px-1 text-body font-semibold text-dim">{name}</h2>
      {children}
    </section>
  )
}

const TAGS = ['Abandoned', 'Ruins', 'Quirky', 'Industrial', 'Rail bed', 'Ghost town', 'Water']

export function Gallery() {
  const toast = useToast()
  const [drive, setDrive] = useState(40)
  const [walk, setWalk] = useState(60)
  const [tags, setTags] = useState<string[]>(['Ruins', 'Rail bed'])
  const [isolated, setIsolated] = useState(true)
  const [people, setPeople] = useState<'empty' | 'a-few' | 'crowded' | undefined>('empty')
  const [rating, setRating] = useState<'loved' | 'fine' | 'never-again' | undefined>('loved')
  const [tab, setTab] = useState<'list' | 'map'>('list')
  const [name, setName] = useState('Example Mill Ruins')
  const [note, setNote] = useState('')
  const [search, setSearch] = useState('')
  const [day, setDay] = useState(addDays(todayHere(), -1))
  const [sheet, setSheet] = useState(false)
  const [ask, setAsk] = useState(false)

  return (
    <Screen title="Every part" lead="What a screen is made of. All places are invented." width="wide" actions={<IconButton icon={Filter} label="Filter" />}>
      <div className="desk:columns-2 desk:gap-10">
        <Part name="A pick, made of the parts below">
          <Card as="article" label="Example Mill Ruins">
            <div className="flex items-start gap-4">
              <PlaceMark seed="example-mill-ruins" tag="ruins" size="large" />
              <div className="flex min-w-0 flex-col gap-1">
                <h3 className="wide m-0 text-title font-semibold">Example Mill Ruins</h3>
                <p className="m-0 text-body text-soft">Roofless stone mill beside a stream, with an old wheel pit.</p>
              </div>
            </div>
            <TrustStrip parking="pull-off" access="walkable" dogs="unknown" parkingNote={`${distance(210)} walk in`} />
            <div className="flex flex-wrap gap-2">
              <DriveBadge driveMin={38} method="estimate" />
              <IsolatedBadge isolated="yes" />
              <Badge>{distance(3900)} of path</Badge>
            </div>
            <p className="m-0 border-l-3 border-beam pl-4 text-body text-soft">Because you loved 3 places tagged ruins.</p>
            <ButtonLink href="#navigate" kind="primary" size="large" wide icon={Navigation}>
              Navigate to parking
            </ButtonLink>
            <div className="grid grid-cols-2 gap-3">
              <Button icon={Bookmark}>Choose it</Button>
              <Button>I walked this</Button>
            </div>
          </Card>
        </Part>

        <Part name="Map (the plain grid of development and tests)">
          <MapView
            label="Example Mill Ruins and its parking"
            pins={[
              { id: 'place', kind: 'place', lat: 30.563, lon: -39.412, label: 'Example Mill Ruins', tag: 'ruins', note: 'Loved', to: '/places' },
              { id: 'spot', kind: 'parking', lat: 30.5611, lon: -39.4142, label: 'Pull-off', note: `${distance(210)} walk in`, chosen: true },
              { id: 'way-in', kind: 'way-in', lat: 30.5621, lon: -39.4129, label: 'Gap in the wall' },
            ]}
          />
        </Part>

        <Part name="Dial">
          <Card label="How far to drive">
            <Dial label="How far to drive" value={drive} onChange={setDrive} min={10} max={180} step={5} major={30} unit="min" band={{ from: drive - 10, to: drive + 10 }} caption={`${drive - 10} to ${drive + 10} minutes is fine`} presets={[20, 40, 60, 90]} />
          </Card>
          <Card label="How long to walk">
            <Dial label="How long to walk" value={walk} onChange={setWalk} min={10} max={240} step={10} major={60} unit="min" caption={`about ${distance(walk * 75)}`} />
          </Card>
        </Part>

        <Part name="Chips">
          <ChipGroup label="What kind of place" hint="None means any">
            {TAGS.map((tag) => (
              <Chip key={tag} on={tags.includes(tag)} onPress={() => setTags((all) => (all.includes(tag) ? all.filter((t) => t !== tag) : [...all, tag]))}>
                {tag}
              </Chip>
            ))}
          </ChipGroup>
          <ChipGroup label="Saved asks">
            <Chip icon={Bookmark} onPress={() => setDrive(60)}>
              Short and close
            </Chip>
            <Chip icon={Bookmark} onPress={() => setDrive(90)} onRemove={() => toast({ text: 'Saved ask removed', onUndo: () => undefined })}>
              Long Sunday
            </Chip>
            <Chip on={false} onPress={() => undefined} count={12}>
              Checked
            </Chip>
            <Chip on={false} onPress={() => undefined} disabled>
              Off for now
            </Chip>
          </ChipGroup>
        </Part>

        <Part name="Choosing">
          <Card label="The card">
            <ChoiceTiles
              label="How was it?"
              value={rating}
              onChange={setRating}
              options={[
                { value: 'loved', label: 'Loved', icon: Heart },
                { value: 'fine', label: 'Fine', icon: ThumbsUp },
                { value: 'never-again', label: 'Never again', icon: HeartCrack },
              ]}
            />
            <Segmented
              label="People"
              value={people}
              onChange={setPeople}
              options={[
                { value: 'empty', label: 'Empty' },
                { value: 'a-few', label: 'A few' },
                { value: 'crowded', label: 'Crowded' },
              ]}
            />
            <Segmented
              label="Would you come back? (not answered)"
              value={undefined}
              onChange={() => undefined}
              options={[
                { value: 'yes', label: 'Yes' },
                { value: 'no', label: 'No' },
              ]}
            />
            <DayStepper label="Day" value={day} onChange={setDay} />
          </Card>
          <Card label="Toggles">
            <Toggle icon={Moon} label="Isolated" about="Few or no people, and no narrow path" on={isolated} onChange={setIsolated} />
            <Toggle label="Off, with no icon" on={false} onChange={() => undefined} />
          </Card>
        </Part>

        <Part name="Buttons">
          <Button kind="primary" size="large" wide onClick={() => toast({ text: 'Looking for a walk' })}>
            Find a walk
          </Button>
          <Button kind="primary" size="large" wide busy>
            Looking
          </Button>
          <div className="grid grid-cols-2 gap-3">
            <Button icon={Pencil}>Edit</Button>
            <Button kind="danger" icon={Trash2} onClick={() => setAsk(true)}>
              Delete
            </Button>
            <Button disabled>Not yet</Button>
            <Button kind="quiet" icon={Plus}>
              Add a place
            </Button>
          </div>
          <div className="flex gap-3">
            <IconButton icon={Plus} label="Add" kind="primary" />
            <IconButton icon={Pencil} label="Edit" />
            <IconButton icon={Undo2} label="Undo" kind="quiet" />
          </div>
        </Part>

        <Part name="Badges">
          <div className="flex flex-wrap gap-2">
            <AccessBadge access="walkable" />
            <AccessBadge access="view-only" />
            <AccessBadge access="unknown" />
            <AccessBadge access="private" />
            <DogsBadge dogs="allowed" />
            <DogsBadge dogs="unknown" />
            <DogsBadge dogs="banned" />
            <IsolatedBadge isolated="yes" />
            <IsolatedBadge isolated="no" />
            <IsolatedBadge isolated="unknown" />
            <ParkingBadge kind="lot" />
            <DriveBadge driveMin={95} method="routed" />
            <DriveBadge driveMin={40} method="estimate" />
            <AlreadyBeenBadge />
            <WildcardBadge />
          </div>
          <TrustStrip parking={null} access="view-only" dogs="banned" />
          <TrustStrip parking="lot" access="unknown" dogs="allowed" parkingNote="Next to it" dogsNote="On a lead" />
        </Part>

        <Part name="Cards">
          <Card tone="lit" label="Chosen">
            <SectionTitle action={<Badge tone="beam">Chosen</Badge>}>Exampleton Trestle</SectionTitle>
            <p className="m-0 text-soft">The one that is chosen has a bright edge.</p>
          </Card>
          <Card tone="odd" label="Wildcard">
            <SectionTitle action={<WildcardBadge />}>Testbury Quarry Pond</SectionTitle>
            <p className="m-0 text-soft">Outside the usual, on purpose.</p>
          </Card>
          <Card tone="muted" label="Already been">
            <SectionTitle>Sample County Rail Bed</SectionTitle>
            <div>
              <AlreadyBeenBadge />
            </div>
          </Card>
        </Part>

        <Part name="Lists and numbers">
          <StatRow
            stats={[
              { value: 38, label: 'walks' },
              { value: 31, label: 'places' },
              { value: 14, label: 'loved' },
            ]}
          />
          <ListGroup label="Walks">
            <ListRow to="/gallery" mark={<PlaceMark seed="exampleton-trestle" tag="rail-bed" />} title="Exampleton Trestle" about="Sat, Dec 19" />
            <ListRow to="/gallery" mark={<PlaceMark seed="testbury-quarry-pond" tag="water" />} title="Testbury Quarry Pond" about="Sun, Dec 6">
              <DogsBadge dogs="unknown" />
            </ListRow>
            <ListRow icon={CalendarDays} title="Only read" about="A row that goes nowhere has no arrow" end="42 min" />
          </ListGroup>
        </Part>

        <Part name="Facts">
          <Card label="Facts">
            <FactList
              facts={[
                { label: uiCopy.access, value: uiCopy.accessValues.walkable, source: uiCopy.checkedOn('Public land records', 'Dec 12'), href: '#evidence' },
                { label: uiCopy.dogs, value: uiCopy.dogsValues.unknown, source: 'Nobody has said yet' },
              ]}
            />
            <CopyText label="Parking" text={pointText(30.563, -39.412)} />
          </Card>
        </Part>

        <Part name="Fields">
          <SearchField label="Search places" value={search} onChange={setSearch} />
          <Field label="Name" value={name} onChange={setName} hint="What you would call it" />
          <Field label="Address" icon={MapPin} value="1 Exmple Street" onChange={() => undefined} error="No address like that was found. Check the spelling, or drop a pin." />
          <TextArea label="Note" value={note} onChange={setNote} placeholder="Anything worth remembering" />
        </Part>

        <Part name="Tabs, notices and progress">
          <Tabs
            label="Walks"
            value={tab}
            onChange={setTab}
            tabs={[
              { value: 'list', label: 'List' },
              { value: 'map', label: 'Map' },
            ]}
          >
            <p className="m-0 text-soft">One pane that switches: {tab}.</p>
          </Tabs>
          <Notice>Drive times are still being worked out. Until then they say "about".</Notice>
          <Notice tone="care">Two picks fit. The drive was not stretched to find more.</Notice>
          <Progress label="Working out drive times" done={140} of={420} />
        </Part>

        <Part name="Sheets and toasts">
          <div className="grid grid-cols-2 gap-3">
            <Button onClick={() => setSheet(true)}>Open a sheet</Button>
            <Button onClick={() => toast({ text: 'Walk saved', onUndo: () => toast({ text: 'Put back' }) })}>Show a toast</Button>
          </div>
          <ToastCard toast={{ text: 'Walk saved', onUndo: () => undefined }} onClose={() => undefined} />
          <ToastCard toast={{ text: 'That did not save. It is still here.', tone: 'problem' }} onClose={() => undefined} />
          <Sheet
            open={sheet}
            onClose={() => setSheet(false)}
            title="Dig for something new"
            actions={
              <Button kind="primary" size="large" icon={Shovel} wide onClick={() => setSheet(false)}>
                Start the dig
              </Button>
            }
          >
            <p className="m-0 text-lead text-soft">A dig sends out a rough box and the kinds of place you picked. It never sends Home or your list.</p>
          </Sheet>
          <ConfirmSheet open={ask} onClose={() => setAsk(false)} onConfirm={() => setAsk(false)} title="Delete this walk?" confirm="Delete the walk" danger>
            Its card goes too, and what the card changed is put back.
          </ConfirmSheet>
        </Part>

        <Part name="Loading">
          <Loading />
        </Part>
        <Part name="Empty">
          <Card label="Empty">
            <EmptyState
              icon={Footprints}
              title="No walks yet"
              action={
                <Button kind="primary" size="large" wide>
                  Log a walk
                </Button>
              }
            >
              The first one takes a few taps.
            </EmptyState>
          </Card>
        </Part>
        <Part name="Failed">
          <Card label="Failed">
            <ErrorState message="The place could not be read." onRetry={() => undefined} />
          </Card>
        </Part>
        <Part name="No signal">
          <Card label="No signal">
            <NoSignal onRetry={() => undefined} />
          </Card>
        </Part>
        <Part name="Signed out">
          <Card label="Signed out">
            <SignedOut onSignIn={() => undefined} />
          </Card>
        </Part>
        <Part name={`Limit used up (starts again at ${limitResetTime()})`}>
          <Card label="Limit used up">
            <LimitUsed />
          </Card>
        </Part>
        <Part name="Not built yet">
          <Card label="Not built yet">
            <NotBuiltYet what="The dig" />
          </Card>
        </Part>
        <Part name="Refused for good">
          <Badge icon={OctagonX} tone="stop">
            Never again
          </Badge>
        </Part>
      </div>
    </Screen>
  )
}
