// The Settings screen: every feature's own section, then the ways to the screens that are not a tab.
// A feature appears here by filling in `settingsSections` and `links` in its own `index.ts`.
import { use } from 'react'
import { type Feature, FeaturesContext } from '../../feature.ts'
import { Card, ListGroup, ListRow, SectionTitle } from '../../ui/Card.tsx'
import { Screen } from '../../ui/Screen.tsx'
import { NotBuiltYet } from '../../ui/States.tsx'
import { copy } from './copy.ts'

const DEFAULT_ORDER = 100

export function sectionsOf(features: readonly Feature[]) {
  return features.flatMap((feature) => feature.settingsSections).sort((a, b) => a.order - b.order)
}

export function linksOf(features: readonly Feature[]) {
  return features.flatMap((feature) => feature.links).sort((a, b) => (a.order ?? DEFAULT_ORDER) - (b.order ?? DEFAULT_ORDER))
}

export function SettingsScreen() {
  const features = use(FeaturesContext)
  const sections = sectionsOf(features)
  const links = linksOf(features)
  return (
    <Screen title={copy.title}>
      {sections.length === 0 && links.length === 0 && <NotBuiltYet what={copy.title} />}
      {sections.map(({ id, title, Component }) => (
        <Card key={id} label={title}>
          <SectionTitle id={id}>{title}</SectionTitle>
          <Component />
        </Card>
      ))}
      {links.length > 0 && (
        <ListGroup label={copy.more}>
          {links.map((link) => (
            <ListRow key={link.to} to={link.to} title={link.label} about={link.about} />
          ))}
        </ListGroup>
      )}
    </Screen>
  )
}
