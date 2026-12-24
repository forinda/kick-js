import { describe, expect, it } from 'vitest'
import { dateStringDecoder, nestedDateDecoder } from '../../src/client/nested-dates'

describe('nested date decoders', () => {
  it('Postgres: offsets kept, zone-less values and dates read as local time', () => {
    const decode = nestedDateDecoder('postgres')!
    expect(decode('timestamptz')!('2026-03-04T05:06:07.123+00:00')).toEqual(
      new Date('2026-03-04T05:06:07.123Z'),
    )
    expect(decode('timestamp')!('2026-03-04T05:06:07.123')).toEqual(
      new Date(2026, 2, 4, 5, 6, 7, 123),
    )
    expect(decode('date')!('2026-03-04')).toEqual(new Date(2026, 2, 4))
    expect(decode('text')).toBeUndefined()
  })

  it("MySQL: read in the pool's time zone", () => {
    const utc = nestedDateDecoder('mysql', { timezone: 'Z', dateStrings: false })!
    expect(utc('timestamp')!('2026-03-04 05:06:07.000000')).toEqual(
      new Date('2026-03-04T05:06:07Z'),
    )
    const plus2 = nestedDateDecoder('mysql', { timezone: '+02:00', dateStrings: false })!
    expect(plus2('timestamp')!('2026-03-04 05:06:07')).toEqual(new Date('2026-03-04T03:06:07Z'))
    const local = nestedDateDecoder('mysql')!
    expect(local('date')!('2026-03-04')).toEqual(new Date(2026, 2, 4))
  })

  it('MySQL: types dateStrings keeps as strings stay strings', () => {
    expect(
      nestedDateDecoder('mysql', { timezone: 'Z', dateStrings: true })!('timestamp'),
    ).toBeUndefined()
    const onlyDate = nestedDateDecoder('mysql', { timezone: 'Z', dateStrings: ['DATE'] })!
    expect(onlyDate('date')).toBeUndefined()
    expect(onlyDate('timestamp')).toBeDefined()
  })

  it('leaves anything it cannot parse as it was', () => {
    expect(nestedDateDecoder('postgres')!('timestamp')!('not a date')).toBe('not a date')
  })
})

describe("date({ mode: 'string' }) decoder (#1195)", () => {
  it('takes the calendar day in the zone the driver read the date in', () => {
    // node-postgres and mysql2 ('local'): local midnight, whatever the process zone.
    expect(dateStringDecoder('local')(new Date(2015, 2, 2))).toBe('2015-03-02')
    // mysql2 with timezone 'Z': UTC midnight.
    expect(dateStringDecoder('Z')(new Date('2015-03-02T00:00:00Z'))).toBe('2015-03-02')
    // mysql2 with timezone '+02:00': midnight there is 22:00 UTC the day before.
    expect(dateStringDecoder('+02:00')(new Date('2015-03-01T22:00:00Z'))).toBe('2015-03-02')
    expect(dateStringDecoder('-05:00')(new Date('2015-03-02T05:00:00Z'))).toBe('2015-03-02')
  })

  it('keeps a string as its calendar day, and leaves anything else alone', () => {
    const decode = dateStringDecoder('local')
    expect(decode('2015-03-02')).toBe('2015-03-02')
    expect(decode('2015-03-02T00:00:00.000Z')).toBe('2015-03-02')
    expect(decode(42)).toBe(42)
  })
})
