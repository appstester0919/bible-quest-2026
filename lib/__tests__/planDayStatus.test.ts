import { describe, expect, it } from 'vitest'
import {
  planDayStatuses,
  owedPlanDays,
  formatOwedDayLine,
  formatOwedDayLines,
} from '../planDayStatus'

// A tiny hand-built plan (date → refs) keeps these unit tests independent of
// the generator; parity with the REAL generator lives in catchupParity.test.ts.
const PLAN = new Map<string, string[]>([
  ['2026-12-01', ['馬太福音 1', '馬太福音 2', '創世記 1']],
  ['2026-12-02', ['馬太福音 3', '創世記 2', '創世記 3']],
  ['2026-12-03', ['馬太福音 4', '創世記 4', '創世記 5']],
  // 2026-12-04 deliberately absent: the plan had not started / had ended there
])

describe('planDayStatuses — DATE-granularity completion (the date ledger decides)', () => {
  it("marks a day complete when a session carries that day's date_local", () => {
    const partial = new Set(['2026-12-01']) // the day itself has a session
    const full = new Set(['2026-12-01', '2026-12-02'])

    const withPartial = planDayStatuses(
      PLAN,
      '2026-12-01',
      '2026-12-03',
      partial,
    )
    expect(withPartial.find((d) => d.date === '2026-12-01')?.completed).toBe(
      true,
    )
    expect(withPartial.find((d) => d.date === '2026-12-02')?.completed).toBe(
      false,
    )

    const withFull = planDayStatuses(PLAN, '2026-12-01', '2026-12-03', full)
    expect(withFull.find((d) => d.date === '2026-12-01')?.completed).toBe(true)
    expect(withFull.find((d) => d.date === '2026-12-02')?.completed).toBe(true)
  })

  it('a session on ANOTHER day never closes this day (chapter granularity is dead)', () => {
    // The chapter-ledger rule closed a day because its CHAPTERS appeared in
    // the ledger, even when the session carried a different date_local. The
    // date ledger must never do that: the day's own date_local is the only
    // evidence.
    const otherDay = new Set(['2026-12-02'])
    const out = planDayStatuses(PLAN, '2026-12-01', '2026-12-03', otherDay)
    expect(out.find((d) => d.date === '2026-12-01')?.completed).toBe(false)
    expect(out.find((d) => d.date === '2026-12-02')?.completed).toBe(true)
  })

  it('returns days in ascending order from startDate to today inclusive', () => {
    const out = planDayStatuses(PLAN, '2026-12-01', '2026-12-05', new Set())
    expect(out.map((d) => d.date)).toEqual([
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
    ]) // 12-04 has no plan entry → omitted; 12-05 likewise
  })

  it('omits days with no refs (plan ended / gap day)', () => {
    const out = planDayStatuses(PLAN, '2026-12-03', '2026-12-05', new Set())
    expect(out.map((d) => d.date)).toEqual(['2026-12-03'])
  })

  it('completedRefs = null → nothing is proven read, every day is open', () => {
    const out = planDayStatuses(PLAN, '2026-12-01', '2026-12-03', null)
    expect(out).toHaveLength(3)
    expect(out.every((d) => !d.completed)).toBe(true)
  })

  it('an empty ledger behaves like a real ledger: nothing read', () => {
    const out = planDayStatuses(PLAN, '2026-12-01', '2026-12-03', new Set())
    expect(out.every((d) => !d.completed)).toBe(true)
  })

  it('a day completed via the calendar button (its own date_local) closes', () => {
    // markDayCompleteBatch writes the DAY's OWN refs with its date_local — the
    // date ledger sees exactly that, so the tile closes immediately.
    const out = planDayStatuses(
      PLAN,
      '2026-12-01',
      '2026-12-02',
      new Set(['2026-12-01']),
    )
    expect(out.find((d) => d.date === '2026-12-01')?.completed).toBe(true)
    expect(out.find((d) => d.date === '2026-12-02')?.completed).toBe(false)
  })

  it('an ahead-of-plan write closes the day it was BOOKED on, not the day it skips', () => {
    // The production bug (real account): from 11/30 on, every session carried
    // the NEXT plan day's chapters. Under the chapter-ledger rule that closed
    // 12/01 AND 12/02, hiding two owed days. Under the date ledger a session
    // booked on 12/01 closes 12/01 only — 12/02 stays owed.
    const booked = new Set(['2026-12-01'])
    const out = planDayStatuses(PLAN, '2026-12-01', '2026-12-03', booked)
    expect(out.find((d) => d.date === '2026-12-01')?.completed).toBe(true)
    expect(out.find((d) => d.date === '2026-12-02')?.completed).toBe(false)
    expect(out.find((d) => d.date === '2026-12-03')?.completed).toBe(false)
  })

  it('accepts a started_at timestamp and uses only its date part', () => {
    const out = planDayStatuses(
      PLAN,
      '2026-12-02T15:30:00+08:00',
      '2026-12-03',
      null,
    )
    expect(out.map((d) => d.date)).toEqual(['2026-12-02', '2026-12-03'])
  })

  it('a today before startDate yields nothing (plan not started)', () => {
    expect(planDayStatuses(PLAN, '2026-12-05', '2026-12-01', null)).toEqual([])
  })

  it('refs are returned in plan order and copied, not aliased', () => {
    const out = planDayStatuses(PLAN, '2026-12-01', '2026-12-01', null)
    expect(out[0].refs).toEqual(['馬太福音 1', '馬太福音 2', '創世記 1'])
    out[0].refs.push('mutated')
    // The resolver copies each day's refs; mutating the returned array must
    // not reach back into the caller's plan map (or a later surface).
    expect(PLAN.get('2026-12-01')).toEqual([
      '馬太福音 1',
      '馬太福音 2',
      '創世記 1',
    ])
  })

  it('owedPlanDays filters to the still-open days', () => {
    const dates = new Set(['2026-12-01'])
    const owed = owedPlanDays(PLAN, '2026-12-01', '2026-12-03', dates)
    expect(owed.map((d) => d.date)).toEqual(['2026-12-02', '2026-12-03'])
  })
})

describe('formatOwedDayLine / formatOwedDayLines — the shared day wording', () => {
  it('prefixes M/D and uses the calendar day-detail formatter verbatim', () => {
    // 馬太福音 1,2 + 創世記 1 → 「馬太福音 1-2 / 創世記 1」 is exactly what
    // formatReadingPlanFull renders in the Calendar's selected-day panel.
    expect(formatOwedDayLine('2026-12-01', PLAN.get('2026-12-01')!)).toBe(
      '12/1 馬太福音 1-2 / 創世記 1',
    )
    expect(
      formatOwedDayLine('2026-12-04', [
        '馬可福音 3',
        '馬可福音 4',
        '出埃及記 26',
      ]),
    ).toBe('12/4 馬可福音 3-4 / 出埃及記 26')
  })

  it('one line per owed day, optional 今日 line last', () => {
    const lines = formatOwedDayLines(
      [{ date: '2026-12-01', refs: PLAN.get('2026-12-01')! }],
      '今日',
      ['馬太福音 4', '創世記 4'],
    )
    expect(lines).toEqual([
      '12/1 馬太福音 1-2 / 創世記 1',
      '今日 馬太福音 4 / 創世記 4',
    ])
  })

  it('no 今日 line when today is not supplied (already completed)', () => {
    const lines = formatOwedDayLines([
      { date: '2026-12-01', refs: PLAN.get('2026-12-01')! },
    ])
    expect(lines).toHaveLength(1)
  })
})
