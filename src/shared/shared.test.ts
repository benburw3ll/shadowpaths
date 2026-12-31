// The small things both halves lean on: ids, settings and the shared answers.
import { describe, expect, it } from 'vitest'
import { Ask, Id, isolatedAnswer, sourceRank } from './contracts/core.ts'
import { newId } from './ids.ts'
import { SETTING_KEYS, readSetting, settingDef } from './settings/index.ts'

describe('an id', () => {
  it('is a UUID version 7, and a later one sorts after', () => {
    const ids = Array.from({ length: 500 }, () => newId())
    expect(ids.every((id) => Id.safeParse(id).success)).toBe(true)
    expect([...ids].sort()).toEqual(ids)
    expect(new Set(ids).size).toBe(500)
  })
})

describe('the settings', () => {
  it('have a default that passes their own check, but for the money, which has none', () => {
    const without = SETTING_KEYS.filter((key) => readSetting(key, undefined) === undefined)
    expect(without.sort()).toEqual(['ai.monthly_cap_usd', 'ai.provider_limit_usd'])
    for (const key of SETTING_KEYS.filter((k) => !without.includes(k))) expect(settingDef(key).schema.safeParse(readSetting(key, undefined)).success, key).toBe(true)
  })

  it('fall back to the default when a stored value can not be read', () => {
    expect(readSetting('ask.picks', '4')).toBe(4)
    for (const broken of ['', 'four', '"4"', '-1']) expect(readSetting('ask.picks', broken), broken).toBe(readSetting('ask.picks', undefined))
    expect(readSetting('ai.monthly_cap_usd', 'lots')).toBeUndefined()
  })
})

describe('the shared answers', () => {
  it('lets the cards speak before the guess about isolated', () => {
    expect(isolatedAnswer({ isolated_cards: 'no', isolated_guess: 'yes' })).toBe('no')
    expect(isolatedAnswer({ isolated_cards: null, isolated_guess: 'yes' })).toBe('yes')
  })

  it('ranks the owner over a card over every other source', () => {
    expect(['owner', 'card', 'padus', 'seed', 'dig'].map(sourceRank)).toEqual([3, 2, 1, 1, 1])
  })

  it('reads the ask the app sends, and refuses one with no start point', () => {
    const ask = { version: 1, start_point_id: newId(), drive_min: 40, walk_min: 60, tags: ['ruins'], isolated: true }
    expect(Ask.parse(ask)).toEqual(ask)
    expect(Ask.safeParse({ ...ask, start_point_id: 'home' }).success).toBe(false)
  })
})
