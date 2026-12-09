// ============================================================================
// PRODUCTION-SHAPED parity regression — real enrollment, real reading ledger.
//
// This is the reader whose preview test failed: enrollment
// 4b34f268-0bee-491e-8bd2-62e4d3734b63, scope=nt_ot, reading_order='2-5'
// (NT 2 chapters/day + OT 5 chapters/day), started 2026-11-19.
//
// The real ledger (91 sessions over 13 dates, 2026-11-19 … 2026-12-01, 7
// chapters per date) is in fixtures/realEnrollmentLedger.json — anonymised to
// {d, r}: the date a session was booked and the chapter it booked.
//
// THE BUG (live-verified 2026-12-10): the Calendar judged completion by DATE
// while the Dashboard card judged it by CHAPTER, then kept only the earliest
// owed day, and the read page re-expanded first-ref → last-ref across books.
// Three different chapter sets for one reader.
//
// The chapter-ledger rule was then removed entirely: a plan day D is
// COMPLETED iff a reading_sessions row carries D's date_local. From
// 2026-11-30 on, every session of this reader carried the NEXT plan day's
// chapters (an ahead-of-plan write), so the chapter ledger closed 12-01 AND
// 12-02 — hiding two owed days and answering 'on_track' for a reader who was
// 7 days behind.
//
// These tests pin all three surfaces to ONE set, using the real plan and the
// real ledger rather than a synthetic stand-in. The authoritative pinned
// regression for this account (today pinned to the user's acceptance date
// 2026-12-09 → 8 owed days, 56 refs) lives in catchupRealAccount.test.ts; this
// file keeps the three-surface parity on the same real ledger.
// ============================================================================

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BIBLE_BOOKS } from '../bible/books'
import { planForReadingDay, planRefDates } from '../bible/todayRefs'
import { analyseCatchUp } from '../readingProgress'
import { formatOwedDayLines, planDayStatuses } from '../planDayStatus'
import { parseRefQueue } from '../readListMode'
import type { BookMeta } from '../bible/lookup'
import type { EnrollmentLite } from '../bible/planGenerator'

const BOOKS = BIBLE_BOOKS as unknown as BookMeta[]

const ENROLLMENT = {
  scope: 'nt_ot',
  chapters_per_day: 7,
  reading_order: '2-5',
  started_at: '2026-11-19T00:00:00+00:00',
  nt_start_book_index: 39, // 馬太福音
  nt_start_chapter: 1,
  ot_start_book_index: 0, // 創世記
  ot_start_chapter: 1,
} as unknown as EnrollmentLite

/** PINNED to the user's acceptance date — the environment clock moves on. */
const TODAY = '2026-12-09'
const START = '2026-11-19'

const PLAN = planForReadingDay(ENROLLMENT, BOOKS, TODAY)

/** The REAL ledger, anonymised: [{ d: date_local, r: chapter_ref }]. */
type LedgerRow = { d: string; r: string }
const LEDGER_ROWS: LedgerRow[] = JSON.parse(
  readFileSync(
    join(__dirname, 'fixtures', 'realEnrollmentLedger.json'),
    'utf-8',
  ),
)

/** The DATE ledger — the only thing that decides completion now. */
const SESSION_DATES = [...new Set(LEDGER_ROWS.map((row) => row.d))].sort()

const STATUSES = planDayStatuses(PLAN, START, TODAY, new Set(SESSION_DATES))
const RAW_ANALYSIS = analyseCatchUp(
  ENROLLMENT.started_at,
  TODAY,
  SESSION_DATES,
  (d: string) => PLAN.get(d) ?? [],
)
// Narrow once: this reader must be in catch-up mode for the card to offer
// anything at all (the old chapter-ledger rule answered 'on_track' here).
if (RAW_ANALYSIS.kind !== 'catch_up') {
  throw new Error(
    `expected catch_up for the production-shaped reader, got ${RAW_ANALYSIS.kind}`,
  )
}
const ANALYSIS = RAW_ANALYSIS

/** The days owed, elapsed first, then today — the card's own composition. */
const OWED_ELAPSED = ANALYSIS.owedDays.filter((d) => !d.completed)
const HREF_REFS = [
  ...OWED_ELAPSED.flatMap((d) => d.refs),
  ...(!ANALYSIS.todayCompleted ? ANALYSIS.today : []),
]

/** Helper: which plan day holds this ref. */
function refDay(ref: string): string | undefined {
  for (const [date, refs] of PLAN) {
    if (refs.includes(ref)) return date
  }
  return undefined
}

describe('production-shaped plan', () => {
  it('matches the real plan boundaries', () => {
    expect(PLAN.get('2026-12-02')).toEqual([
      '馬太福音 27',
      '馬太福音 28',
      '出埃及記 16',
      '出埃及記 17',
      '出埃及記 18',
      '出埃及記 19',
      '出埃及記 20',
    ])
    expect(PLAN.get('2026-12-04')).toEqual([
      '馬可福音 3',
      '馬可福音 4',
      '出埃及記 26',
      '出埃及記 27',
      '出埃及記 28',
      '出埃及記 29',
      '出埃及記 30',
    ])
    expect(PLAN.get('2026-12-05')).toEqual([
      '馬可福音 5',
      '馬可福音 6',
      '出埃及記 31',
      '出埃及記 32',
      '出埃及記 33',
      '出埃及記 34',
      '出埃及記 35',
    ])
  })

  it('reads AHEAD of the plan from 11-30 on (the cause of the old bug)', () => {
    const bookedOn12th = LEDGER_ROWS.filter((r) => r.d === '2026-12-01').map(
      (r) => r.r,
    )
    expect(bookedOn12th).toEqual(
      expect.arrayContaining([
        '馬太福音 27',
        '馬太福音 28',
        '出埃及記 16',
        '出埃及記 17',
        '出埃及記 18',
        '出埃及記 19',
        '出埃及記 20',
      ]),
    )
  })
})

describe('surface 1: Calendar (date granularity)', () => {
  const completed = STATUSES.filter((s) => s.completed).map((s) => s.date)
  const owed = STATUSES.filter((s) => !s.completed && s.date < TODAY)

  it('closes exactly the days the date ledger covers', () => {
    // 11-19 … 12-01 have a session each → closed. 12-02 and 12-03 have NO
    // session of their own → owed, even though their chapters were read early
    // (the old chapter-ledger rule closed them and hid two owed days).
    expect(completed).toEqual(SESSION_DATES)
    expect(completed).not.toContain('2026-12-02')
    expect(completed).not.toContain('2026-12-03')
  })

  it('reports exactly seven owed elapsed days, 12-02 … 12-08', () => {
    expect(owed.map((s) => s.date)).toEqual([
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
      '2026-12-07',
      '2026-12-08',
    ])
    expect(owed[0].refs).toEqual([
      '馬太福音 27',
      '馬太福音 28',
      '出埃及記 16',
      '出埃及記 17',
      '出埃及記 18',
      '出埃及記 19',
      '出埃及記 20',
    ])
    expect(owed[6].refs).toEqual([
      '馬可福音 11',
      '馬可福音 12',
      '利未記 6',
      '利未記 7',
      '利未記 8',
      '利未記 9',
      '利未記 10',
    ])
  })
})

describe('surface 2: Dashboard card (analysis + display + href)', () => {
  it('is in catch-up mode for this reader', () => {
    expect(ANALYSIS.kind).toBe('catch_up')
  })

  it('owes the SAME seven elapsed days as the Calendar', () => {
    expect(OWED_ELAPSED.map((d) => d.date)).toEqual([
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
      '2026-12-07',
      '2026-12-08',
    ])
  })

  it('shows one line per owed day plus a 今日 line — 8 lines', () => {
    const lines = formatOwedDayLines(OWED_ELAPSED, '今日', ANALYSIS.today)
    expect(lines).toHaveLength(8)
    expect(lines[0]).toBe('12/2 馬太福音 27-28 / 出埃及記 16-20')
    expect(lines[1]).toBe('12/3 馬可福音 1-2 / 出埃及記 21-25')
    expect(lines[6]).toBe('12/8 馬可福音 11-12 / 利未記 6-10')
    expect(lines[7]).toBe('今日 馬可福音 13-14 / 利未記 11-15')
  })

  it('the href carries every owed chapter, in day order, with no duplicates', () => {
    expect(HREF_REFS).toHaveLength(56)
    expect(new Set(HREF_REFS).size).toBe(56)
    // Never offer a chapter outside the plan.
    const planned = new Set([...PLAN.values()].flat())
    expect(HREF_REFS.filter((r) => !planned.has(r))).toEqual([])
    // Day order: the owed days ascending, then today.
    expect(HREF_REFS).toEqual([
      ...OWED_ELAPSED.flatMap((d) => d.refs),
      ...ANALYSIS.today,
    ])
  })
})

describe('surface 3: read page queue (real parser, real href)', () => {
  it('loads exactly the href chapters, in order', () => {
    const queue = parseRefQueue(HREF_REFS, BOOKS)
    expect(queue.map((q) => `${q.book.name} ${q.chapter}`)).toEqual(HREF_REFS)
    expect(queue).toHaveLength(56)
  })

  it('does not drag in chapters between the first and last ref', () => {
    // A first-ref → last-ref expansion would pull in every chapter between
    // 馬太福音 27 and 利未記 15 — many of which the plan never scheduled.
    const loaded = new Set(HREF_REFS)
    const planAll = new Set([...PLAN.values()].flat())
    const extra = [...planAll].filter((r) => !loaded.has(r))
    // Only chapters belonging to days outside the catch-up window may be absent.
    for (const ref of extra) {
      const day = refDay(ref)
      expect(
        day === undefined || day >= '2026-12-09' || day <= '2026-12-01',
      ).toBe(true)
    }
  })

  it('attributes each chapter back to its own plan day on write-back', () => {
    const map = planRefDates(ENROLLMENT, BOOKS)
    const dates = HREF_REFS.map((r) => map.get(r) ?? null)
    for (const day of [
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
    ]) {
      expect(dates.filter((d) => d === day)).toHaveLength(7)
    }
  })
})
