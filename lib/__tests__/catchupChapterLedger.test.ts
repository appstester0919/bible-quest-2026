import { describe, it, expect } from 'vitest'
import { getBooksMeta } from '../bible/lookup'
import { type EnrollmentLite } from '../bible/planGenerator'
import { planForReadingDay } from '../bible/todayRefs'
import { analyseCatchUp, type CatchUpCase } from '../readingProgress'
import bibleData from '../../public/bible-data.json'

const books = getBooksMeta(bibleData as never)

// ============================================================================
// The date ledger decides completion — the chapter ledger does not.
//
// Real production case (家豪, enrollment 4b34f268-0bee-491e-8bd2-62e4d3734b63).
// A parallel '2-5' plan started 2026-11-19. At some point the reader ran a day
// AHEAD: markDayCompleteBatch booked 馬太 27,28 + 出埃及記 16-20 (the plan's
// 2026-12-02 chapters) against date_local 2026-12-01, and 馬可 1,2 + 出埃及
// 21-25 (plan 2026-12-03) against 2026-12-02.
//
// THE BUG (live-verified, 2026-12-10): under the old CHAPTER-ledger rule the
// chapters of 12-02 and 12-03 sitting in the ledger closed those two plan
// days — two owed days vanished, and analyseCatchUp() answered 'on_track' for
// a reader who was 7 days behind. The user's Calendar (the reference they
// trust) disagreed with the Dashboard card for exactly this reason.
//
// THE RULE NOW: a plan day D is COMPLETED iff a reading_sessions row carries
// D's date_local. The chapter ledger NEVER closes a day, and an unpaid day
// owes its FULL planned refs — nothing is subtracted because a chapter was
// read early on another date.
//
// Consequence worth stating plainly (it is the accepted behaviour): the
// chapters of a day whose chapters were read EARLY but which has no session of
// its own are still owed. So 12-03's 馬可 1,2 + 出埃及 21-25 are re-offered
// even though they were read on 12-02. Conversely a day that HAS a session is
// closed even when that session carried the next day's chapters.
// ============================================================================

/** The real enrollment, verified against the database. */
const REAL: EnrollmentLite & { id: string; chapters_per_day: number } = {
  id: '4b34f268-0bee-491e-8bd2-62e4d3734b63',
  scope: 'nt_ot',
  chapters_per_day: 7,
  reading_order: '2-5',
  started_at: '2026-11-19T00:00:00.000Z',
  nt_start_book_index: 39, // 馬太福音
  nt_start_chapter: 1,
  ot_start_book_index: 0, // 創世記
  ot_start_chapter: 1,
}

const TODAY = '2026-12-05'

// The plan as the app now builds it everywhere (planForReadingDay →
// horizonForPlan). No hardcoded horizon: a truncated map would itself orphan
// chapters by pretending they were never scheduled. Measured schedule:
//   11-30 馬太 23,24 + 出埃及 6-10 · 12-01 馬太 25,26 + 出埃及 11-15
//   12-02 馬太 27,28 + 出埃及 16-20 · 12-03 馬可 1,2 + 出埃及 21-25
//   12-04 馬可 3,4 + 出埃及 26-30 · 12-05 馬可 5,6 + 出埃及 31-35
const plan = planForReadingDay(REAL, books, TODAY)
const at = (d: string) => plan.get(d) ?? []

/** The real ledger's date_local values: every day 11-19 … 12-02 was logged. */
const completedDates = [
  '2026-11-19',
  '2026-11-20',
  '2026-11-21',
  '2026-11-22',
  '2026-11-23',
  '2026-11-24',
  '2026-11-25',
  '2026-11-26',
  '2026-11-27',
  '2026-11-28',
  '2026-11-29',
  '2026-11-30',
  '2026-12-01',
  '2026-12-02',
]

/** Plan day 2026-12-01's chapters — never written to any session. */
const ORPHANS = [
  '馬太福音 25',
  '馬太福音 26',
  '出埃及記 11',
  '出埃及記 12',
  '出埃及記 13',
  '出埃及記 14',
  '出埃及記 15',
]

/** The chapter ledger as the DB actually holds it (kept to prove it is NOT
 * consulted any more): every plan day up to 2026-12-02's chapters, MINUS the
 * orphans (never written), PLUS the ahead-of-plan write — plan 2026-12-03's
 * chapters booked against 2026-12-02. */
const completedRefs = new Set<string>([
  ...[
    '2026-11-19',
    '2026-11-20',
    '2026-11-21',
    '2026-11-22',
    '2026-11-23',
    '2026-11-24',
    '2026-11-25',
    '2026-11-26',
    '2026-11-27',
    '2026-11-28',
    '2026-11-29',
    '2026-11-30',
    '2026-12-02',
  ].flatMap(at),
  ...(at('2026-12-03') ?? []), // 馬可 1,2 + 出埃及 21-25 read early
])

/** Narrow to the catch-up case; throw if the analysis says otherwise. Every
 *  scenario in this file IS a catch-up, and the whole point of the regression
 *  is that the old rule answered 'on_track' here. */
function expectGap(a: CatchUpCase): Extract<CatchUpCase, { kind: 'catch_up' }> {
  if (a.kind !== 'catch_up') throw new Error(`expected catch_up, got ${a.kind}`)
  return a
}

describe('the ahead-of-plan reader: the date ledger decides', () => {
  it('the orphaned chapters are exactly plan day 2026-12-01', () => {
    // Guards the fixture itself: if the enrollment shape drifted, the scenario
    // below would no longer be the real bug.
    expect(at('2026-12-01')).toEqual(ORPHANS)
  })

  it('a day with a session on its date is closed, whatever chapters it carries', () => {
    // 12-01 and 12-02 both have a session (dated 12-01 and 12-02) even though
    // those sessions carried the NEXT day's chapters. The date ledger closes
    // them — it never asks which chapters were read.
    const a = expectGap(
      analyseCatchUp(REAL.started_at, TODAY, completedDates, at),
    )
    const closed = a.owedDays.filter((d) => d.completed).map((d) => d.date)
    expect(closed).toContain('2026-12-01')
    expect(closed).toContain('2026-12-02')
    // 12-03 and 12-04 have NO session of their own → still owed.
    expect(closed).not.toContain('2026-12-03')
    expect(closed).not.toContain('2026-12-04')
  })

  it('the owed elapsed days are exactly 12-03 and 12-04', () => {
    const a = expectGap(
      analyseCatchUp(REAL.started_at, TODAY, completedDates, at),
    )
    const owed = a.owedDays.filter((d) => !d.completed)
    expect(owed.map((d) => d.date)).toEqual(['2026-12-03', '2026-12-04'])
    expect(a.kind).toBe('catch_up')
    if (a.kind !== 'catch_up') return
    expect(a.behindDays).toBe(2)
    expect(a.totalBehindDays).toBe(2)
    expect(a.firstGap.firstDate).toBe('2026-12-03')
    expect(a.firstGap.lastDate).toBe('2026-12-04')
  })

  it('an unpaid day owes its FULL planned refs — nothing is subtracted', () => {
    const a = expectGap(
      analyseCatchUp(REAL.started_at, TODAY, completedDates, at),
    )
    const owed = a.owedDays.filter((d) => !d.completed)
    // 12-03's chapters were read early (booked on 12-02) yet the whole day is
    // still owed, in full — the plan scheduled them for THIS day.
    expect(owed[0].refs).toEqual(at('2026-12-03'))
    expect(owed[0].refs).toContain('馬可福音 1')
    expect(owed[0].refs).toContain('出埃及記 21')
    expect(owed[1].refs).toEqual(at('2026-12-04'))
  })

  it('the queue holds every owed chapter, with no duplicates', () => {
    const a = expectGap(
      analyseCatchUp(REAL.started_at, TODAY, completedDates, at),
    )
    const queue = [...a.missedRefs, ...(a.kind === 'catch_up' ? a.today : [])]
    // Every queued chapter was scheduled by the plan…
    const scheduled = new Set([...plan.values()].flat())
    expect(queue.filter((r) => !scheduled.has(r))).toEqual([])
    // …no duplicates — a chapter read early AND scheduled later must not be
    // offered twice.
    expect(new Set(queue).size).toBe(queue.length)
    // The two owed days' full runs are all present.
    for (const ref of [...at('2026-12-03'), ...at('2026-12-04')]) {
      expect(a.missedRefs).toContain(ref)
    }
  })

  it('a closed day is NOT re-offered even if its chapters were never written', () => {
    // 12-01 has a session, so the date ledger closes it and its orphaned
    // chapters are not re-offered. This is the accepted trade-off: the
    // Calendar the user trusts shows exactly the same day set.
    const a = expectGap(
      analyseCatchUp(REAL.started_at, TODAY, completedDates, at),
    )
    for (const ref of ORPHANS) {
      expect(a.missedRefs).not.toContain(ref)
    }
  })

  it('an orphaned day alone becomes the offered queue, in book-contiguous order', () => {
    // Same reader one day earlier (today = 2026-12-04): 12-04 is not yet
    // elapsed, so 12-03 is the only owed block and the card offers exactly its
    // seven chapters. This is what the catch-up button actually clicks through.
    const a = expectGap(
      analyseCatchUp('2026-11-19', '2026-12-04', completedDates, at),
    )
    expect(a.kind).toBe('catch_up')
    expect(a.firstGap.firstDate).toBe('2026-12-03')
    expect(a.firstGap.lastDate).toBe('2026-12-03')
    expect([...a.missedRefs].sort()).toEqual([...at('2026-12-03')].sort())
    // groupRefsByBook keeps each book contiguous: no book split by another.
    const seq = a.missedRefs.map((r) => r.split(' ')[0])
    expect(new Set(seq)).toEqual(new Set(['出埃及記', '馬可福音']))
    for (const b of new Set(seq)) {
      const idx = seq.map((x, i) => (x === b ? i : -1)).filter((i) => i >= 0)
      expect(idx[idx.length - 1] - idx[0] + 1).toBe(idx.length)
    }
    // today's own run is appended so catching up lands the reader on today.
    if (a.kind !== 'catch_up') return
    expect(a.today).toEqual(at('2026-12-04'))
  })
})

describe('the chapter ledger is deprecated: it can no longer change anything', () => {
  it('omitting the ledger and passing it give the SAME analysis', () => {
    // The parameter is kept only so existing call sites keep compiling; it is
    // not consulted. A caller still passing a chapter set must not change a
    // single number.
    const legacy = expectGap(
      analyseCatchUp(REAL.started_at, TODAY, completedDates, at),
    )
    const withLedger = expectGap(
      analyseCatchUp(REAL.started_at, TODAY, completedDates, at, completedRefs),
    )
    expect(withLedger.kind).toBe(legacy.kind)
    expect(withLedger.missedRefs).toEqual(legacy.missedRefs)
    expect(withLedger.behindDays).toBe(legacy.behindDays)
    expect(withLedger.totalBehindDays).toBe(legacy.totalBehindDays)
    expect(withLedger.firstGap.firstDate).toBe(legacy.firstGap.firstDate)
    expect(withLedger.firstGap.lastDate).toBe(legacy.firstGap.lastDate)
    expect(withLedger.owedDays).toEqual(legacy.owedDays)
  })

  it('an empty chapter ledger behaves exactly like the omitted one', () => {
    const legacy = analyseCatchUp(REAL.started_at, TODAY, completedDates, at)
    const withEmpty = analyseCatchUp(
      REAL.started_at,
      TODAY,
      completedDates,
      at,
      new Set<string>(),
    )
    expect(withEmpty.kind).toBe(legacy.kind)
    if (legacy.kind === 'on_track' || withEmpty.kind === 'on_track') return
    expect(withEmpty.missedRefs).toEqual(legacy.missedRefs)
    expect(withEmpty.behindDays).toBe(legacy.behindDays)
  })

  it('a FULLY-read chapter ledger can no longer hide an unpaid day', () => {
    // Every chapter the plan schedules is in the ledger — under the old rule
    // that closed EVERY day and answered 'on_track'. Under the date ledger the
    // days without a session are still owed.
    const allRead = new Set<string>([...plan.values()].flat())
    const a = expectGap(
      analyseCatchUp(REAL.started_at, TODAY, completedDates, at, allRead),
    )
    expect(a.kind).toBe('catch_up')
    const owed = a.owedDays.filter((d) => !d.completed)
    expect(owed.map((d) => d.date)).toEqual(['2026-12-03', '2026-12-04'])
  })

  it('a clean date ledger closes every day and returns on_track', () => {
    // Every elapsed day has a session of its own — nothing is owed.
    const dates = [
      '2026-11-19',
      '2026-11-20',
      '2026-11-21',
      '2026-11-22',
      '2026-11-23',
      '2026-11-24',
      '2026-11-25',
      '2026-11-26',
      '2026-11-27',
      '2026-11-28',
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
    ]
    const a = analyseCatchUp(REAL.started_at, TODAY, dates, at)
    expect(a.kind).toBe('on_track')
  })

  it('a day whose chapters were all read early is STILL owed (no session of its own)', () => {
    // The ahead-of-plan reader's normal state: plan day 2026-12-03 has no
    // session dated 12-03, but every one of its chapters was read early
    // (booked against 12-02). Under the OLD chapter-ledger rule it was
    // silently dropped; under the date ledger it is offered in full — which
    // is exactly what the user asked for.
    const a = expectGap(
      analyseCatchUp(REAL.started_at, TODAY, completedDates, at, completedRefs),
    )
    const owed = a.owedDays.filter((d) => !d.completed)
    expect(owed.map((d) => d.date)).toContain('2026-12-03')
    expect(owed[0].refs).toContain('馬可福音 1')
    expect(owed[0].refs).toContain('出埃及記 25')
  })

  it('kind selection follows the date ledger alone', () => {
    // A clean two-day miss: both ledgers see the same gap block, so behindDays
    // / firstGap / catch_up priority must come out identical.
    const dates = [
      '2026-11-19',
      '2026-11-20',
      '2026-11-21',
      '2026-11-22',
      '2026-11-23',
      '2026-11-24',
      '2026-11-25',
      '2026-11-26',
      '2026-11-27',
      '2026-11-28',
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
      '2026-12-04',
    ]
    const read = new Set<string>(dates.flatMap(at))
    const byDate = analyseCatchUp(REAL.started_at, TODAY, dates, at)
    const byChapter = analyseCatchUp(REAL.started_at, TODAY, dates, at, read)
    expect(byDate.kind).toBe('catch_up')
    expect(byChapter.kind).toBe('catch_up')
    if (byDate.kind !== 'catch_up' || byChapter.kind !== 'catch_up') return
    expect(byChapter.behindDays).toBe(byDate.behindDays)
    expect(byChapter.firstGap.firstDate).toBe(byDate.firstGap.firstDate)
    expect(byChapter.firstGap.lastDate).toBe(byDate.firstGap.lastDate)
    expect(byChapter.missedRefs).toEqual(byDate.missedRefs)
    expect(byChapter.totalBehindDays).toBe(byDate.totalBehindDays)
  })
})
