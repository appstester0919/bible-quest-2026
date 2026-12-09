// ============================================================================
// REGRESSION: the real account's catch-up, pinned to the user's acceptance
// date (2026-12-09).
//
// This is the reader whose preview failed: enrollment
// 4b34f268-0bee-491e-8bd2-62e4d3734b63, scope=nt_ot, reading_order='2-5'
// (NT 2 chapters/day + OT 5 chapters/day), started 2026-11-19.
//
// The real ledger (91 sessions over 13 dates, 2026-11-19 … 2026-12-01) is in
// fixtures/realEnrollmentLedger.json — anonymised to {d, r} only: the date a
// session was booked and the chapter it booked. No user_id, no enrollment_id.
//
// THE BUG THIS PINS (live-verified against the real ledger):
//   From 2026-11-30 on, EVERY session carried the NEXT plan day's chapters
//   (an ahead-of-plan write). The old chapter-ledger rule therefore saw the
//   chapters of 12-02 and 12-03 sitting in the ledger and closed 12-01 AND
//   12-02 — two owed days disappeared, and analyseCatchUp() answered
//   kind='on_track' for a reader who was 7 days behind.
//
// THE RULE (2026-12-10): a plan day D is COMPLETED iff a reading_sessions row
// carries D's date_local. The chapter ledger NEVER closes a day. An unpaid day
// owes its FULL planned refs — nothing is subtracted because a chapter was
// read early on another date.
//
// THE ACCEPTANCE (what the user asked for, verbatim): unpaid from 2026-12-02,
// 7 elapsed days + today = 8 plan days, 56 chapters, union
// NT 馬太福音 27-28 + 馬可福音 1-14 / OT 出埃及記 16-40 + 利未記 1-15.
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

// The real enrollment shape (anonymised: no id, no email).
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

/** The real ledger: [{ d: date_local, r: chapter_ref }]. */
type LedgerRow = { d: string; r: string }
const LEDGER: LedgerRow[] = JSON.parse(
  readFileSync(
    join(__dirname, 'fixtures', 'realEnrollmentLedger.json'),
    'utf-8',
  ),
)

/** The DATE ledger: the distinct date_local values that have a session. */
const COMPLETED_DATES = [...new Set(LEDGER.map((row) => row.d))].sort()

/** The plan, built exactly as the Calendar builds it. */
const PLAN = planForReadingDay(ENROLLMENT, BOOKS, TODAY)

/** ── THE ORACLE ──────────────────────────────────────────────────────────
 * Each owed day's FULL planned refs, day by day, exactly as the plan
 * generator produces them (NT run first, then OT run).
 */
const ORACLE: Record<string, string[]> = {
  '2026-12-02': [
    '馬太福音 27',
    '馬太福音 28',
    '出埃及記 16',
    '出埃及記 17',
    '出埃及記 18',
    '出埃及記 19',
    '出埃及記 20',
  ],
  '2026-12-03': [
    '馬可福音 1',
    '馬可福音 2',
    '出埃及記 21',
    '出埃及記 22',
    '出埃及記 23',
    '出埃及記 24',
    '出埃及記 25',
  ],
  '2026-12-04': [
    '馬可福音 3',
    '馬可福音 4',
    '出埃及記 26',
    '出埃及記 27',
    '出埃及記 28',
    '出埃及記 29',
    '出埃及記 30',
  ],
  '2026-12-05': [
    '馬可福音 5',
    '馬可福音 6',
    '出埃及記 31',
    '出埃及記 32',
    '出埃及記 33',
    '出埃及記 34',
    '出埃及記 35',
  ],
  '2026-12-06': [
    '馬可福音 7',
    '馬可福音 8',
    '出埃及記 36',
    '出埃及記 37',
    '出埃及記 38',
    '出埃及記 39',
    '出埃及記 40',
  ],
  '2026-12-07': [
    '馬可福音 9',
    '馬可福音 10',
    '利未記 1',
    '利未記 2',
    '利未記 3',
    '利未記 4',
    '利未記 5',
  ],
  '2026-12-08': [
    '馬可福音 11',
    '馬可福音 12',
    '利未記 6',
    '利未記 7',
    '利未記 8',
    '利未記 9',
    '利未記 10',
  ],
  '2026-12-09': [
    '馬可福音 13',
    '馬可福音 14',
    '利未記 11',
    '利未記 12',
    '利未記 13',
    '利未記 14',
    '利未記 15',
  ],
}

/** The 7 elapsed owed days, then today. */
const OWED_ELAPSED_DATES = [
  '2026-12-02',
  '2026-12-03',
  '2026-12-04',
  '2026-12-05',
  '2026-12-06',
  '2026-12-07',
  '2026-12-08',
]

const STATUSES = planDayStatuses(PLAN, START, TODAY, new Set(COMPLETED_DATES))
const RAW_ANALYSIS = analyseCatchUp(
  ENROLLMENT.started_at,
  TODAY,
  COMPLETED_DATES,
  (d: string) => PLAN.get(d) ?? [],
)
// Narrow once: this reader MUST be in catch-up mode for the card to offer
// anything at all (the old rule answered 'on_track' — that was the bug).
if (RAW_ANALYSIS.kind !== 'catch_up') {
  throw new Error(
    `expected catch_up for the real account, got ${RAW_ANALYSIS.kind}`,
  )
}
const ANALYSIS = RAW_ANALYSIS

describe('the real ledger fixture is the real ledger', () => {
  it('has 91 sessions over 13 dates, 7 per date, anonymised', () => {
    expect(LEDGER).toHaveLength(91)
    expect(COMPLETED_DATES).toHaveLength(13)
    expect(COMPLETED_DATES[0]).toBe('2026-11-19')
    expect(COMPLETED_DATES[12]).toBe('2026-12-01')
    for (const d of COMPLETED_DATES) {
      expect(LEDGER.filter((row) => row.d === d)).toHaveLength(7)
    }
    // No account identifiers leaked into the repo.
    expect(Object.keys(LEDGER[0]).sort()).toEqual(['d', 'r'])
  })

  it('reads AHEAD of the plan from 11-30 on (the cause of the old bug)', () => {
    // The session dated 2026-12-01 carries 2026-12-02's chapters.
    const bookedOn12th = LEDGER.filter((r) => r.d === '2026-12-01').map(
      (r) => r.r,
    )
    expect(bookedOn12th).toEqual(expect.arrayContaining(ORACLE['2026-12-02']))
  })
})

describe('surface 1: the shared resolver (Calendar)', () => {
  it('closes exactly the days the date ledger covers', () => {
    const completed = STATUSES.filter((s) => s.completed).map((s) => s.date)
    // 11-19 … 12-01 have a session each → closed.
    expect(completed).toEqual(COMPLETED_DATES)
    // 12-02 and 12-03 have NO session → still owed. The chapter-ledger rule
    // closed them because their chapters were booked a day early.
    expect(completed).not.toContain('2026-12-02')
    expect(completed).not.toContain('2026-12-03')
  })

  it('owes exactly 12-02 … 12-09 (7 elapsed + today)', () => {
    const owed = STATUSES.filter((s) => !s.completed).map((s) => s.date)
    expect(owed).toEqual([...OWED_ELAPSED_DATES, TODAY])
  })

  it('each owed day carries its FULL planned refs, matching the oracle', () => {
    for (const [date, refs] of Object.entries(ORACLE)) {
      const day = STATUSES.find((s) => s.date === date)
      expect(day, `plan day ${date} missing`).toBeTruthy()
      expect(day!.refs, `refs for ${date}`).toEqual(refs)
    }
  })
})

describe('surface 2: the Dashboard card analysis', () => {
  it('is a catch-up offer, not on_track', () => {
    // The old chapter-ledger rule returned 'on_track' here — the bug.
    expect(ANALYSIS.kind).toBe('catch_up')
    expect(ANALYSIS.kind).not.toBe('on_track')
  })

  it('owes exactly the 7 elapsed days, each with its full refs', () => {
    const owed = ANALYSIS.owedDays.filter((d) => !d.completed)
    expect(owed.map((d) => d.date)).toEqual(OWED_ELAPSED_DATES)
    for (const day of owed) {
      expect(day.refs, `refs for ${day.date}`).toEqual(ORACLE[day.date])
    }
  })

  it('today is owed as well', () => {
    expect(ANALYSIS.todayCompleted).toBe(false)
    expect(ANALYSIS.today).toEqual(ORACLE[TODAY])
  })
})

describe('surface 3: what the card displays and its href carry', () => {
  const owedElapsed = ANALYSIS.owedDays.filter((d) => !d.completed)
  const includeToday = !ANALYSIS.todayCompleted && ANALYSIS.today.length > 0
  // The card composes exactly this (CatchUpCard.tsx, catch_up branch).
  const cardRefs = [
    ...owedElapsed.flatMap((d) => d.refs),
    ...(includeToday ? ANALYSIS.today : []),
  ]

  it('shows one line per owed day plus a 今日 line — 8 lines', () => {
    const lines = formatOwedDayLines(owedElapsed, '今日', ANALYSIS.today)
    expect(lines).toHaveLength(8)
    expect(lines[0]).toBe('12/2 馬太福音 27-28 / 出埃及記 16-20')
    expect(lines[6]).toBe('12/8 馬可福音 11-12 / 利未記 6-10')
    expect(lines[7]).toBe('今日 馬可福音 13-14 / 利未記 11-15')
  })

  it('the href carries exactly 56 refs, in day order, with no duplicates', () => {
    expect(cardRefs).toHaveLength(56)
    expect(new Set(cardRefs).size).toBe(56)
    // The union the user asked for: NT 太27-28 + 可1-14 / OT 出16-40 + 利1-15.
    const union = new Set(cardRefs)
    expect(union).toEqual(
      new Set([
        '馬太福音 27',
        '馬太福音 28',
        ...Array.from({ length: 14 }, (_, i) => `馬可福音 ${i + 1}`),
        ...Array.from({ length: 25 }, (_, i) => `出埃及記 ${i + 16}`),
        ...Array.from({ length: 15 }, (_, i) => `利未記 ${i + 1}`),
      ]),
    )
    // Stable order: day ascending, plan order within the day.
    expect(cardRefs).toEqual(
      OWED_ELAPSED_DATES.flatMap((d) => ORACLE[d]).concat(ORACLE[TODAY]),
    )
  })

  it('the read page loads exactly those 56 refs, in order, with no range expansion', () => {
    const queue = parseRefQueue(cardRefs, BOOKS)
    expect(queue.map((q) => `${q.book.name} ${q.chapter}`)).toEqual(cardRefs)
    expect(queue).toHaveLength(56)
    // A first-ref → last-ref expansion would drag in every 馬太福音 chapter
    // between 27 and 14 — none of which is planned here.
    for (const forbidden of ['馬可福音 15', '馬太福音 26', '創世記 50']) {
      expect(cardRefs).not.toContain(forbidden)
    }
  })

  it('write-back attributes every chapter to its own plan day', () => {
    const map = planRefDates(ENROLLMENT, BOOKS)
    const dates = cardRefs.map((r) => map.get(r) ?? null)
    for (const date of [...OWED_ELAPSED_DATES, TODAY]) {
      expect(dates.filter((d) => d === date)).toHaveLength(7)
    }
  })
})
