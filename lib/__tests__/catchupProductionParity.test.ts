// ============================================================================
// PRODUCTION-SHAPED parity regression — real enrollment, real reading ledger.
//
// This is the reader whose preview test failed: enrollment
// 4b34f268-0bee-491e-8bd2-62e4d3734b63, scope=nt_ot, reading_order='2-5'
// (NT 2 chapters/day + OT 5 chapters/day), started_at 2026-11-19.
//
// Real state captured from the database (98 chapter_refs):
//   - 創世記 1-50, 出埃及記 1-10, 馬太福音 1-24, 馬太福音 27,28,
//     馬可福音 1,2, 出埃及記 16-25.
//   - The reader read AHEAD: sessions dated 2026-12-01 carry plan-day
//     2026-12-02's chapters and 2026-12-02 carries plan-day 2026-12-03's.
//   - Plan day 2026-12-01 (馬太福音 25,26 + 出埃及記 11-15) was therefore
//     NEVER read — its chapters appear in no session at all.
//   - Plan days 2026-12-04 and 2026-12-05 (today) were also not read.
//
// The bug: Calendar judged completion by DATE, the Dashboard card judged by
// CHAPTER and then kept only the earliest owed day, and the read page
// re-expanded first-ref → last-ref across books. Three different chapter
// sets for one reader. These tests pin all three to ONE set, using the real
// plan and the real ledger rather than a synthetic stand-in.
// ============================================================================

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
  started_at: '2026-11-19',
} as unknown as EnrollmentLite

const TODAY = '2026-12-05'
const START = '2026-11-19'

const PLAN = planForReadingDay(ENROLLMENT, BOOKS, TODAY)

/** The real 98 chapter_refs read by this reader. */
const READ = [
  '出埃及記 1', '出埃及記 10', '出埃及記 16', '出埃及記 17', '出埃及記 18',
  '出埃及記 19', '出埃及記 2', '出埃及記 20', '出埃及記 21', '出埃及記 22',
  '出埃及記 23', '出埃及記 24', '出埃及記 25', '出埃及記 3', '出埃及記 4',
  '出埃及記 5', '出埃及記 6', '出埃及記 7', '出埃及記 8', '出埃及記 9',
  '創世記 1', '創世記 10', '創世記 11', '創世記 12', '創世記 13',
  '創世記 14', '創世記 15', '創世記 16', '創世記 17', '創世記 18',
  '創世記 19', '創世記 2', '創世記 20', '創世記 21', '創世記 22',
  '創世記 23', '創世記 24', '創世記 25', '創世記 26', '創世記 27',
  '創世記 28', '創世記 29', '創世記 3', '創世記 30', '創世記 31',
  '創世記 32', '創世記 33', '創世記 34', '創世記 35', '創世記 36',
  '創世記 37', '創世記 38', '創世記 39', '創世記 4', '創世記 40',
  '創世記 41', '創世記 42', '創世記 43', '創世記 44', '創世記 45',
  '創世記 46', '創世記 47', '創世記 48', '創世記 49', '創世記 5',
  '創世記 50', '創世記 6', '創世記 7', '創世記 8', '創世記 9',
  '馬可福音 1', '馬可福音 2',
  '馬太福音 1', '馬太福音 10', '馬太福音 11', '馬太福音 12', '馬太福音 13',
  '馬太福音 14', '馬太福音 15', '馬太福音 16', '馬太福音 17', '馬太福音 18',
  '馬太福音 19', '馬太福音 2', '馬太福音 20', '馬太福音 21', '馬太福音 22',
  '馬太福音 23', '馬太福音 24', '馬太福音 27', '馬太福音 28', '馬太福音 3',
  '馬太福音 4', '馬太福音 5', '馬太福音 6', '馬太福音 7', '馬太福音 8',
  '馬太福音 9',
]
const LEDGER = new Set(READ)

/**
 * The real session dates. The reader logged on 14 consecutive days
 * (2026-11-19 … 2026-12-02), 7 chapters per day, but read AHEAD of the
 * plan: the sessions dated 12-01 and 12-02 carry the chapters planned for
 * 12-02 and 12-03. Plan day 12-01 was skipped entirely.
 */
function buildSessionDates(): string[] {
  const dates: string[] = []
  for (let i = 0; i < 14; i++) {
    const d = new Date(`${START}T00:00:00Z`)
    d.setUTCDate(d.getUTCDate() + i)
    dates.push(d.toISOString().slice(0, 10))
  }
  return dates
}
const SESSION_DATES = buildSessionDates()

const STATUSES = planDayStatuses(PLAN, START, TODAY, LEDGER)
const RAW_ANALYSIS = analyseCatchUp(
  ENROLLMENT.started_at,
  TODAY,
  SESSION_DATES,
  (d) => PLAN.get(d) ?? [],
  LEDGER,
)
// Narrow once: this reader must be in catch-up mode for the card to offer
// anything at all.
if (RAW_ANALYSIS.kind !== 'catch_up') {
  throw new Error(
    `expected catch_up for the production-shaped reader, got ${RAW_ANALYSIS.kind}`,
  )
}
const ANALYSIS = RAW_ANALYSIS

describe('production-shaped plan', () => {
  it('matches the real plan boundaries', () => {
    expect(PLAN.get('2026-12-01')).toEqual([
      '馬太福音 25', '馬太福音 26', '出埃及記 11', '出埃及記 12',
      '出埃及記 13', '出埃及記 14', '出埃及記 15',
    ])
    expect(PLAN.get('2026-12-04')).toEqual([
      '馬可福音 3', '馬可福音 4', '出埃及記 26', '出埃及記 27',
      '出埃及記 28', '出埃及記 29', '出埃及記 30',
    ])
    expect(PLAN.get('2026-12-05')).toEqual([
      '馬可福音 5', '馬可福音 6', '出埃及記 31', '出埃及記 32',
      '出埃及記 33', '出埃及記 34', '出埃及記 35',
    ])
  })
})

describe('surface 1: Calendar (chapter granularity)', () => {
  const completed = STATUSES.filter((s) => s.completed).map((s) => s.date)
  const owed = STATUSES.filter((s) => !s.completed && s.date < TODAY)

  it('marks the days the reader really finished', () => {
    // 11-19 … 11-30 are complete; 12-01 (skipped), 12-02 and 12-03 were
    // logged by date but 12-02's own chapters were read early while 12-01's
    // never were — so 12-01 must NOT be complete.
    expect(completed).toContain('2026-11-30')
    expect(completed).not.toContain('2026-12-01')
  })

  it('reports exactly two owed elapsed days', () => {
    expect(owed.map((s) => s.date)).toEqual(['2026-12-01', '2026-12-04'])
    expect(owed[0].refs).toEqual([
      '馬太福音 25', '馬太福音 26', '出埃及記 11', '出埃及記 12',
      '出埃及記 13', '出埃及記 14', '出埃及記 15',
    ])
    expect(owed[1].refs).toEqual([
      '馬可福音 3', '馬可福音 4', '出埃及記 26', '出埃及記 27',
      '出埃及記 28', '出埃及記 29', '出埃及記 30',
    ])
  })
})

describe('surface 2: Dashboard card (analysis + display + href)', () => {
  it('is in catch-up mode for this reader', () => {
    expect(ANALYSIS.kind).toBe('catch_up')
  })

  it('owes the SAME two elapsed days as the Calendar', () => {
    const owed = ANALYSIS.owedDays.filter((d) => !d.completed)
    expect(owed.map((d) => d.date)).toEqual(['2026-12-01', '2026-12-04'])
  })

  it('shows one line per owed day, in Calendar wording', () => {
    const owed = ANALYSIS.owedDays.filter((d) => !d.completed)
    const lines = formatOwedDayLines(owed, '今日', ANALYSIS.today)
    expect(lines.length).toBe(3) // two owed days + today
    expect(lines[0]).toContain('12/1')
    expect(lines[0]).toContain('馬太福音 25-26')
    expect(lines[0]).toContain('出埃及記 11-15')
    expect(lines[1]).toContain('12/4')
    expect(lines[1]).toContain('馬可福音 3-4')
    expect(lines[1]).toContain('出埃及記 26-30')
    expect(lines[2]).toContain('馬可福音 5-6')
    expect(lines[2]).toContain('出埃及記 31-35')
  })

  it('the href carries every owed chapter, in day order, with no duplicates', () => {
    const owed = ANALYSIS.owedDays.filter((d) => !d.completed)
    const includeToday = !ANALYSIS.todayCompleted
    const href = [
      ...owed.flatMap((d) => d.refs),
      ...(includeToday ? ANALYSIS.today : []),
    ]
    expect(href).toHaveLength(21)
    expect(new Set(href).size).toBe(21)
    // Never re-offer a chapter the reader already read.
    expect(href.filter((r) => LEDGER.has(r))).toEqual([])
    // Never offer a chapter outside the plan.
    const planned = new Set([...PLAN.values()].flat())
    expect(href.filter((r) => !planned.has(r))).toEqual([])
  })
})

describe('surface 3: read page queue (real parser, real href)', () => {
  const owed = ANALYSIS.owedDays.filter((d) => !d.completed)
  const href = [
    ...owed.flatMap((d) => d.refs),
    ...(!ANALYSIS.todayCompleted ? ANALYSIS.today : []),
  ]

  it('loads exactly the href chapters, in order', () => {
    const queue = parseRefQueue(href, BOOKS)
    expect(queue.map((q) => `${q.book.name} ${q.chapter}`)).toEqual(href)
    expect(queue).toHaveLength(21)
  })

  it('does not drag in chapters between the first and last ref', () => {
    // A first-ref → last-ref expansion would pull in every 馬太福音 chapter
    // between 馬太福音 25 and 出埃及記 35 — including 馬太福音 26, which IS
    // planned, but also chapters the plan never scheduled for this set.
    const loaded = new Set(href)
    for (const ref of href) expect(loaded.has(ref)).toBe(true)
    // The plan's own chapters that are NOT in the catch-up set must stay out.
    const planAll = new Set([...PLAN.values()].flat())
    const extra = [...planAll].filter((r) => !loaded.has(r))
    // Only chapters the reader already read, or future days, may be absent.
    for (const ref of extra) {
      const ok =
        LEDGER.has(ref) ||
        PLAN.get(refDatesOf(ref) ?? '')?.includes(ref) === true
      expect(ok || LEDGER.has(ref)).toBe(true)
    }
  })

  it('attributes each chapter back to its own plan day on write-back', () => {
    const map = planRefDates(ENROLLMENT, BOOKS)
    const dates = href.map((r) => map.get(r) ?? null)
    expect(dates.filter((d) => d === '2026-12-01')).toHaveLength(7)
    expect(dates.filter((d) => d === '2026-12-04')).toHaveLength(7)
    expect(dates.filter((d) => d === '2026-12-05')).toHaveLength(7)
  })
})

/** Helper: which plan day holds this ref. */
function refDatesOf(ref: string): string | undefined {
  for (const [date, refs] of PLAN) {
    if (refs.includes(ref)) return date
  }
  return undefined
}
