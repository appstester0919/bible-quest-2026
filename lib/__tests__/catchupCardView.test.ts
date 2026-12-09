// ============================================================================
// REGRESSION: the dashboard card's VIEW — what it displays and what it links.
//
// The card used to compose its display in three branches, and two of them
// described only the EARLIEST gap block. The Dashboard and the Calendar then
// disagreed about the same reader — the complaint that started this work.
// The composition now lives in ONE production helper (lib/catchupCardView.ts)
// derived from the SAME shared resolver the Calendar uses, so:
//   - every still-owed plan day gets a line, in the calendar's own wording;
//   - the href carries exactly the chapters those lines name, in day order.
//
// The real account is used throughout (enrollment
// 4b34f268-0bee-491e-8bd2-62e4d3734b63, 91 real sessions over 13 dates).
// ============================================================================

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BIBLE_BOOKS } from '../bible/books'
import { planForReadingDay } from '../bible/todayRefs'
import { catchupCardView } from '../catchupCardView'
import { analyseCatchUp } from '../readingProgress'
import type { BookMeta } from '../bible/lookup'
import type { EnrollmentLite } from '../bible/planGenerator'

const BOOKS = BIBLE_BOOKS as unknown as BookMeta[]
const ENROLLMENT = {
  scope: 'nt_ot',
  chapters_per_day: 7,
  reading_order: '2-5',
  started_at: '2026-11-19T00:00:00+00:00',
  nt_start_book_index: 39,
  nt_start_chapter: 1,
  ot_start_book_index: 0,
  ot_start_chapter: 1,
} as unknown as EnrollmentLite

const LEDGER = JSON.parse(
  readFileSync(
    join(__dirname, 'fixtures', 'realEnrollmentLedger.json'),
    'utf-8',
  ),
) as { d: string; r: string }[]
const DATES = [...new Set(LEDGER.map((r) => r.d))].sort()
const START = '2026-11-19'

function viewOn(today: string) {
  const plan = planForReadingDay(ENROLLMENT, BOOKS, today)
  return {
    plan,
    view: catchupCardView(plan, START, today, DATES),
    analysis: analyseCatchUp(
      ENROLLMENT.started_at,
      today,
      DATES,
      (d: string) => plan.get(d) ?? [],
    ),
  }
}

describe("the card view on the user's acceptance date (2026-12-09)", () => {
  const { view, analysis } = viewOn('2026-12-09')

  it('shows one line per owed day plus 今日 — 8 lines', () => {
    expect(view.lines).toHaveLength(8)
    expect(view.lines[0]).toBe('12/2 馬太福音 27-28 / 出埃及記 16-20')
    expect(view.lines[1]).toBe('12/3 馬可福音 1-2 / 出埃及記 21-25')
    expect(view.lines[2]).toBe('12/4 馬可福音 3-4 / 出埃及記 26-30')
    expect(view.lines[3]).toBe('12/5 馬可福音 5-6 / 出埃及記 31-35')
    expect(view.lines[4]).toBe('12/6 馬可福音 7-8 / 出埃及記 36-40')
    expect(view.lines[5]).toBe('12/7 馬可福音 9-10 / 利未記 1-5')
    expect(view.lines[6]).toBe('12/8 馬可福音 11-12 / 利未記 6-10')
    expect(view.lines[7]).toBe('今日 馬可福音 13-14 / 利未記 11-15')
  })

  it('the linked chapters are exactly the displayed set — 56, in order', () => {
    expect(view.count).toBe(56)
    expect(new Set(view.refs).size).toBe(56)
    expect(view.refs).toEqual([
      ...view.owedElapsed.flatMap((d) => d.refs),
      ...(view.todayOwed ? (view.todayDay?.refs ?? []) : []),
    ])
    // The union the user asked for: NT 太27-28 + 可1-14 / OT 出16-40 + 利1-15.
    expect(new Set(view.refs)).toEqual(
      new Set([
        '馬太福音 27',
        '馬太福音 28',
        ...Array.from({ length: 14 }, (_, i) => `馬可福音 ${i + 1}`),
        ...Array.from({ length: 25 }, (_, i) => `出埃及記 ${i + 16}`),
        ...Array.from({ length: 15 }, (_, i) => `利未記 ${i + 1}`),
      ]),
    )
  })

  it('the card and the analysis agree on the owed days', () => {
    expect(analysis.kind).toBe('catch_up')
    if (analysis.kind !== 'catch_up') return
    expect(view.owedElapsed.map((d) => d.date)).toEqual(
      analysis.owedDays.filter((d) => !d.completed).map((d) => d.date),
    )
  })
})

describe('the card view one day later (2026-12-10) — the reanchor branch', () => {
  const { view, analysis } = viewOn('2026-12-10')

  it('the reader is now 8 days behind, so the analysis re-anchors', () => {
    // 8 missed days > CATCHUP_MAX_DAYS (7) — the product's own threshold.
    expect(analysis.kind).toBe('reanchor')
  })

  it('but the card still names EVERY day it owes — 8 elapsed + 今日', () => {
    // This is the branch the reader actually lands in, and it used to show
    // only the earliest gap block. The data must still match the Calendar.
    expect(view.owedElapsed.map((d) => d.date)).toEqual([
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
    ])
    expect(view.lines).toHaveLength(9)
    expect(view.lines[0]).toBe('12/2 馬太福音 27-28 / 出埃及記 16-20')
    expect(view.lines[7]).toBe('12/9 馬可福音 13-14 / 利未記 11-15')
    expect(view.lines[8]).toBe('今日 馬可福音 15-16 / 利未記 16-20')
  })

  it('the linked chapters follow the display exactly — 63, one day more', () => {
    expect(view.count).toBe(63)
    expect(new Set(view.refs).size).toBe(63)
    expect(view.refs[0]).toBe('馬太福音 27')
    expect(view.refs[view.refs.length - 1]).toBe('利未記 20')
  })
})

describe('the card view when today is already read', () => {
  it("drops the 今日 line and today's chapters", () => {
    const plan = planForReadingDay(ENROLLMENT, BOOKS, '2026-12-09')
    // A ledger that also covers 12-09 — today is read, so today is not owed.
    const withToday = [...DATES, '2026-12-09']
    const view = catchupCardView(plan, START, '2026-12-09', withToday)
    expect(view.todayOwed).toBe(false)
    expect(view.lines).toHaveLength(7)
    expect(view.lines.some((l) => l.startsWith('今日'))).toBe(false)
    expect(view.count).toBe(49)
  })
})
