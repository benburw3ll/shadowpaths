import { describe, expect, it } from 'vitest'
import { addDays, ago, distance, minutes, pointText } from './format.ts'

describe('how things read', () => {
  it('says a distance in feet when it is short and in miles when it is not', () => {
    expect(distance(60)).toBe('200 ft')
    expect(distance(644)).toBe('0.4 mi')
    expect(distance(19_312)).toBe('12 mi')
  })

  it('says minutes, and hours once there are many', () => {
    expect([minutes(40), minutes(95), minutes(120)]).toEqual(['40 min', '1 h 35 min', '2 h'])
  })

  it('writes a point with the five decimal places a maps app needs', () => {
    expect(pointText(30.563, -39.412)).toBe('30.56300, -39.41200')
  })

  it('steps over a month, a year and a clock change by whole days', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-07', 2)).toBe('2026-03-09')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('says how long ago in the largest whole unit', () => {
    const now = new Date('2026-12-31T12:00:00Z')
    expect(ago('2026-12-31T11:59:40Z', now)).toBe('just now')
    expect(ago('2026-12-31T10:00:00Z', now)).toMatch(/^2 /)
    expect(ago('2026-12-28T10:00:00Z', now)).toMatch(/^3 /)
  })
})
