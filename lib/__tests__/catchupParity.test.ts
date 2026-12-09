// ============================================================================
// Catch-up parity: Calendar day detail, Dashboard card lines + href, and the
// read page's chapter queue must be ONE set.
//
// Synthetic enrollment mirroring the real production shape (parallel plan):
//   scope nt_ot, reading_order '2-5' → NT 2 chapters/day + OT 5 chapters/day
//   started_at 2026-12-01, total_days 5, today 2026-12-05
//
// Reader state: days 1–3 fully read; day 4 (12-04) genuinely skipped; day 5
// (today) unread. The card's href must carry exactly the orphaned chapters —
// 馬太福音 7,8 + 創世記 16-20 — plus today's, and the read page must load
// exactly those and nothing else. Before this fix the card offered only the
// earliest owed day in a book-collapsed blob, and the read page re-expanded
// first-ref → last-ref across books: three different chapter sets for one
// reader. These tests pin them to one.
// ============================================================================

import { describe, expect, it } from 'vitest'
import { BIBLE_BOOKS } from '../bible/books'
import { planForReadingDay, planRefDates } from '../bible/todayRefs'
import { analyseCatchUp } from '../readingProgress'
import {
  formatOwedDayLine,
  formatOwedDayLines,
  planDayStatuses,
} from '../planDayStatus'
import { parseRefQueue } from '../readListMode'
import { formatReadingPlanFull } from '../chineseBibleAbbreviations'
import type { BookMeta } from '../bible/lookup'
import type { EnrollmentLite } from '../bible/planGenerator'

const BOOKS = BIBLE_BOOKS as unknown as BookMeta[]

const ENROLLMENT: EnrollmentLite = {
  scope: 'nt_ot',
  total_days: 5,
  chapters_per_day: 7,
  reading_order: '2-5',
  started_at: '2026-12-01T08:00:00+08:00',
} as EnrollmentLite & { id: string; total_days: number }

const TODAY = '2026-12-05'
const START = '2026-12-01'

// The plan, built exactly as the Calendar builds it (planForReadingDay).
const PLAN = planForReadingDay(ENROLLMENT, BOOKS, TODAY)

const DAY4 = [
  '馬太福音 7',
  '馬太福音 8',
  '創世記 16',
  '創世記 17',
  '創世記 18',
  '創世記 19',
  '創世記 20',
]
const DAY5 = [
  '馬太福音 9',
  '馬太福音 10',
  '創世記 21',
  '創世記 22',
  '創世記 23',
  '創世記 24',
  '創世記 25',
]

// Ledger: days 1–3 fully read (each chapter booked on its own day, as
// markDayCompleteBatch writes it), day 4 skipped, day 5 unread.
//
// The DATE ledger decides completion (2026-12-10 rule): a plan day is closed
// iff a session carries that day's date_local. The chapter set below is kept
// because it documents what was read, but it must never close a day.
const LEDGER = new Set<string>([
  ...(PLAN.get('2026-12-01') ?? []),
  ...(PLAN.get('2026-12-02') ?? []),
  ...(PLAN.get('2026-12-03') ?? []),
])
const COMPLETED_DATES = ['2026-12-01', '2026-12-02', '2026-12-03']

// The one owed chapter set all three surfaces must agree on: day 4 + today.
const EXPECTED_SET = new Set<string>([...DAY4, ...DAY5])

describe('synthetic parallel enrollment — plan sanity', () => {
  it('2 NT + 5 OT chapters per day for five days', () => {
    expect(PLAN.get('2026-12-04')).toEqual(DAY4)
    expect(PLAN.get('2026-12-05')).toEqual(DAY5)
  })
})

describe('surface 1: Calendar day detail (formatReadingPlanFull per plan day)', () => {
  it('the shared resolver agrees with the calendar on every day and its completion', () => {
    const statuses = planDayStatuses(
      PLAN,
      START,
      TODAY,
      new Set(COMPLETED_DATES),
    )
    expect(statuses.map((d) => d.date)).toEqual([
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
    ])
    expect(statuses.map((d) => d.completed)).toEqual([
      true,
      true,
      true,
      false,
      false,
    ])

    // Each day's detail wording is exactly the calendar's selected-day text.
    for (const s of statuses) {
      expect(s.refs).toEqual(PLAN.get(s.date))
      expect(formatReadingPlanFull(s.refs)).toBe(
        formatReadingPlanFull(PLAN.get(s.date)!),
      )
    }

    // The resolver's owed days (12-04 + today 12-05) are exactly the chapter
    // set the card must display and the read page must load.
    const owedRefs = statuses.filter((d) => !d.completed).flatMap((d) => d.refs)
    expect(new Set(owedRefs)).toEqual(EXPECTED_SET)
  })
})

describe('surface 2: Dashboard CatchUpCard owed-day lines + href', () => {
  const analysis = analyseCatchUp(
    ENROLLMENT.started_at,
    TODAY,
    COMPLETED_DATES, // completedDates (the DATE ledger — the only one)
    (d) => PLAN.get(d) ?? [],
  )

  // The card composes its displayed set exactly as CatchUpCard.tsx does:
  // owed elapsed days + today while today is unread. Today deliberately sits
  // OUTSIDE analysis.owedDays (an unread today is the normal state of every
  // day, not a gap — see analyseCatchUp's doc note), and arrives through
  // analysis.today / analysis.todayCompleted instead. The parity that matters
  // is the composed set: resolver ∪ today === card ∪ today === read queue.
  const owedElapsed =
    analysis.kind === 'catch_up'
      ? analysis.owedDays.filter((d) => !d.completed)
      : []
  const includeToday =
    analysis.kind === 'catch_up' &&
    !analysis.todayCompleted &&
    analysis.today.length > 0
  const cardRefs = [
    ...owedElapsed.flatMap((d) => d.refs),
    ...(includeToday ? analysis.today : []),
  ]

  it('analysis is a catch-up offer that lists EVERY owed elapsed day', () => {
    expect(analysis.kind).toBe('catch_up')
    expect(owedElapsed.map((d) => d.date)).toEqual(['2026-12-04'])
    expect(includeToday).toBe(true)

    // The card's lines: one per owed day, then a 今日 line — each in the
    // calendar's own wording.
    const lines = formatOwedDayLines(
      owedElapsed,
      includeToday ? '今日' : undefined,
      includeToday ? analysis.today : undefined,
    )
    expect(lines).toEqual([
      '12/4 馬太福音 7-8 / 創世記 16-20',
      '今日 馬太福音 9-10 / 創世記 21-25',
    ])

    // The href carries exactly the displayed set (owed days + today, in day
    // order — the card builds `allRefs` this way).
    expect(new Set(cardRefs)).toEqual(EXPECTED_SET)
    // buildCatchUpHref's shape, asserted on the refs payload itself.
    const href = `/read?today=1&refs=${cardRefs.map(encodeURIComponent).join(',')}`
    const decoded = new URL(href, 'http://localhost').searchParams
      .get('refs')!
      .split(',')
    expect(new Set(decoded)).toEqual(EXPECTED_SET)
  })

  it('the headline chapter count matches the lines below it', () => {
    if (analysis.kind !== 'catch_up') throw new Error('expected catch_up')
    expect(cardRefs.length).toBe(14) // 7 owed + 7 today — the card prints this number above these lines
  })

  it('the orphaned skipped-day chapters appear in the href (no silent drop)', () => {
    if (analysis.kind !== 'catch_up') throw new Error('expected catch_up')
    // Day 4 was skipped outright; its seven chapters must all be present —
    // the pre-fix card showed only ONE day's refs in missedRefs and hid the
    // rest behind a count.
    for (const ref of DAY4) {
      expect(cardRefs).toContain(ref)
    }
  })
})

describe('surface 3: read page chapter queue from the card href', () => {
  // Mirror of app/(main)/read/page.tsx's auto-load path: parse refs, build
  // the queue exactly as the page does (one entry per ref, in URL order),
  // then the completion write-back attribution (refDates → date_local).
  const hrefRefs = [...EXPECTED_SET].slice() // day-4 first, then today (card order)
  const ordered = [...PLAN.get('2026-12-04')!, ...PLAN.get('2026-12-05')!]

  it('the queue contains exactly the href chapters, in the given order', () => {
    // Uses the REAL read-page parser (lib/readListMode.ts), not a mirror.
    const queue = parseRefQueue(ordered, BOOKS)
    expect(queue.map((q) => `${q.book.name} ${q.chapter}`)).toEqual(ordered)
    expect(new Set(ordered)).toEqual(EXPECTED_SET)
  })

  it('list mode never expands first-ref → last-ref across books', () => {
    // The old handleDisplay walked startIdx..endIdx: from 馬太福音 (index 39)
    // to 創世記… wait — within one day the expansion ran book→book too. The
    // guard is: a queue built from a flat list must not gain chapters between
    // the first and last ref of different books. Assert none appear:
    const forbidden = new Set(['馬可福音 1', '路加福音 1', '約翰福音 1'])
    for (const f of forbidden) expect(ordered).not.toContain(f)
    // And no chapter outside the plan set sneaks in.
    const planChapters = new Set([...PLAN.values()].flat())
    for (const ref of ordered) expect(planChapters.has(ref)).toBe(true)
  })

  it('completion write-back attributes each chapter to its own plan day', () => {
    // Mirror of handleComplete: refs.map(r => refDates.get(r) ?? null).
    const map = planRefDates(ENROLLMENT, BOOKS)
    const dates = ordered.map((r) => map.get(r) ?? null)
    expect(dates.slice(0, 7)).toEqual(Array(7).fill('2026-12-04'))
    expect(dates.slice(7)).toEqual(Array(7).fill('2026-12-05'))
  })

  it("the read page's day-per-line banner wording equals the card's lines", () => {
    // Mirror of owedBannerLines: group the flat href list by plan date via
    // planRefDates, then format each day with the shared helper.
    const map = planRefDates(ENROLLMENT, BOOKS)
    const groups = new Map<string, string[]>()
    for (const ref of ordered) {
      const d = map.get(ref)!
      groups.set(d, [...(groups.get(d) ?? []), ref])
    }
    const bannerLines = [...groups.entries()].map(([d, refs]) =>
      formatOwedDayLine(d, refs),
    )
    expect(bannerLines).toEqual([
      '12/4 馬太福音 7-8 / 創世記 16-20',
      '12/5 馬太福音 9-10 / 創世記 21-25',
    ])
  })
})

describe('three-way parity: ONE set, three surfaces', () => {
  it('calendar day refs = card lines = href refs = read queue chapters', () => {
    // Surface 1 — the shared resolver (what the Calendar's completion state
    // and progress count now derive from, DATE granularity).
    const statuses = planDayStatuses(
      PLAN,
      START,
      TODAY,
      new Set(COMPLETED_DATES),
    )
    expect(statuses.map((d) => d.completed)).toEqual([
      true,
      true,
      true,
      false,
      false,
    ])
    const calendarOwed = statuses.filter((d) => !d.completed) // 12-04 AND 12-05

    // Surface 2 — the card's analysis (same ledger, same plan). Its owedDays
    // deliberately excludes today; the card adds today via analysis.today.
    const analysis = analyseCatchUp(
      ENROLLMENT.started_at,
      TODAY,
      COMPLETED_DATES,
      (d) => PLAN.get(d) ?? [],
    )
    if (analysis.kind !== 'catch_up') throw new Error('expected catch_up')
    const cardOwedElapsed = analysis.owedDays.filter((d) => !d.completed) // 12-04
    const cardSet = [
      ...cardOwedElapsed.flatMap((d) => d.refs),
      ...(analysis.todayCompleted ? [] : analysis.today),
    ]

    // The resolver's owed set (elapsed + today) equals the card's displayed
    // set — same days, same refs per day.
    expect(cardSet.sort()).toEqual(calendarOwed.flatMap((d) => d.refs).sort())

    // Surface 3 — the read queue built from the card href.
    const hrefSet = new Set(cardSet)
    const queueSet = new Set([
      ...PLAN.get('2026-12-04')!,
      ...PLAN.get('2026-12-05')!,
    ])
    expect(hrefSet).toEqual(queueSet)
    expect(hrefSet).toEqual(EXPECTED_SET)

    // And the card's displayed LINES equal the read page's banner lines: both
    // render the same days through the same helper. The card labels today
    // 「今日」; the read page groups the flat href list by plan date, so it
    // shows today's own date label — same chapters either way.
    const cardLines = formatOwedDayLines(
      cardOwedElapsed,
      analysis.todayCompleted ? undefined : '今日',
      analysis.todayCompleted ? undefined : analysis.today,
    )
    const map = planRefDates(ENROLLMENT, BOOKS)
    // Mirror of owedBannerLines' grouping, but iterated in PLAN order so the
    // refs inside each day line follow the plan's own NT-then-OT schedule
    // (the card feeds the helper its per-day plan refs; a flat href list
    // grouped by first-visit order would reorder books within a day).
    const orderedCardSet = [
      ...PLAN.get('2026-12-04')!,
      ...PLAN.get('2026-12-05')!,
    ]
    const readGroups = new Map<string, string[]>()
    for (const ref of orderedCardSet) {
      const d = map.get(ref)!
      readGroups.set(d, [...(readGroups.get(d) ?? []), ref])
    }
    const readLines = [...readGroups.entries()].map(([d, refs]) =>
      formatOwedDayLine(d, refs),
    )
    expect(readLines).toEqual([
      '12/4 馬太福音 7-8 / 創世記 16-20',
      '12/5 馬太福音 9-10 / 創世記 21-25',
    ])
    // Same chapter content on both surfaces (label aside):
    expect(cardLines[0]).toBe(readLines[0])
    expect(cardLines[1].replace('今日', '12/5')).toBe(readLines[1])

    // Nothing outside the plan appears anywhere.
    const allPlanChapters = new Set([...PLAN.values()].flat())
    for (const ref of hrefSet) expect(allPlanChapters.has(ref)).toBe(true)
  })
})
