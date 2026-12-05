import { describe, it, expect } from 'vitest'
import { getBooksMeta } from '../bible/lookup'
import { type EnrollmentLite } from '../bible/planGenerator'
import { planForReadingDay } from '../bible/todayRefs'
import { analyseCatchUp, type CatchUpCase } from '../readingProgress'
import bibleData from '../../public/bible-data.json'

const books = getBooksMeta(bibleData as never)

// ============================================================================
// The chapter ledger vs the date ledger.
//
// Real production case (家豪, enrollment 4b34f268-0bee-491e-8bd2-62e4d3734b63).
// A parallel '2-5' plan started 2026-11-19. At some point the reader ran a day
// AHEAD: markDayCompleteBatch booked 馬太 27,28 + 出埃及記 16-20 (the plan's
// 2026-12-02 chapters) against date_local 2026-12-01, and 馬可 1,2 + 出埃及
// 21-25 (plan 2026-12-03) against 2026-12-02.
//
// Consequence under a pure DATE ledger: any day with a session on its date is
// closed — even when the sessions carry the WRONG chapters. The plan day whose
// own chapters were never written (here 2026-12-01: 馬太 25,26 + 出埃及記 11-15)
// disappears from the gap walk entirely and is orphaned permanently: no surface
// ever offers it again, so it stays unread forever even though the reader read
// every chapter once. markDayCompleteBatch's `own || dateLocal` fallback was
// the write that caused it; fixing the mapping stops new occurrences but
// cannot recover chapters already orphaned.
//
// Fix: analyseCatchUp takes an optional completedRefs ledger and compares at
// chapter granularity — queue = every plan chapter from started_at to today
// MINUS every chapter_ref present in any session. A day whose scheduled
// chapters are all in the ledger closes exactly as a date_local closed it, so
// kind / behindDays / block semantics only change where the two ledgers
// genuinely disagree.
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

/** The real ledger's date_local values. */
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

/** The orphaned chapters: plan 2026-12-01, in no session at all. */
const ORPHANS = [
  '馬太福音 25',
  '馬太福音 26',
  '出埃及記 11',
  '出埃及記 12',
  '出埃及記 13',
  '出埃及記 14',
  '出埃及記 15',
]

/** The ledger as the DB actually holds it: every plan day up to 2026-12-02's
 *  chapters, MINUS the orphans (never written), PLUS the ahead-of-plan write —
 *  plan 2026-12-03's chapters booked against 2026-12-02. */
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

/** Narrow to a case that carries gap fields; throw if the analysis is clean. */
function expectGap(a: CatchUpCase): Exclude<CatchUpCase, { kind: 'on_track' }> {
  if (a.kind === 'on_track') throw new Error('expected a gap, got on_track')
  return a
}

describe('regression: the date ledger closed a day whose own chapters were never read', () => {
  it('the orphaned chapters are exactly plan day 2026-12-01', () => {
    // Guards the fixture itself: if the enrollment shape drifted, the scenario
    // below would no longer be the real bug.
    expect(at('2026-12-01')).toEqual(ORPHANS)
  })

  it('the date-only call closes 12-01 because a session sits on its date', () => {
    // The mechanism, asserted directly: 12-01 has a date_local but holds the
    // WRONG chapters, and the date ledger treats that as 「日讀咗」 — so 12-01
    // never enters the gap walk and its seven chapters are orphaned.
    const legacy = expectGap(
      analyseCatchUp(REAL.started_at, TODAY, completedDates, at),
    )
    expect(legacy.missedRefs.join()).not.toContain('馬太福音 25')
    expect(legacy.missedRefs.join()).not.toContain('出埃及記 11')
    // The gap the card offers is a LATER day — 12-01 is invisible to it.
    expect(legacy.firstGap.firstDate).toBe('2026-12-03')
  })

  it('the chapter ledger finds the orphaned chapters instead', () => {
    const a = expectGap(
      analyseCatchUp(REAL.started_at, TODAY, completedDates, at, completedRefs),
    )
    // The orphaned day is now inside the gap walk: behindDays counts it, and
    // its seven never-written chapters sit in the OFFERED queue — the ledger
    // offers the most recent owed CHAPTER (馬太 25 on 12-01), not a later
    // calendar day with no hole in it.
    expect(a.kind).toBe('catch_up')
    if (a.kind !== 'catch_up') return
    expect(a.behindDays).toBe(1)
    expect(a.totalBehindDays).toBe(2) // 12-01 + 12-04 both owed
    for (const ref of ORPHANS) expect(a.missedRefs).toContain(ref)
    expect(a.firstGap.firstDate).toBe('2026-12-01')
    expect(a.firstGap.lastDate).toBe('2026-12-01')
  })

  it('the queue is a pure subtraction: plan chapters − read chapters', () => {
    const a = expectGap(
      analyseCatchUp(REAL.started_at, TODAY, completedDates, at, completedRefs),
    )
    const queue = [...a.missedRefs, ...(a.kind === 'catch_up' ? a.today : [])]
    // Every queued chapter was scheduled by the plan at some point…
    const scheduled = new Set([...plan.values()].flat())
    expect(queue.filter((r) => !scheduled.has(r))).toEqual([])
    // …and none of them is already in the ledger.
    expect(queue.filter((r) => completedRefs.has(r))).toEqual([])
    // No duplicates — a chapter read early AND scheduled later must not be
    // offered twice.
    expect(new Set(queue).size).toBe(queue.length)
  })

  it('已讀嘅馬可 1,2 唔會再被 queue（佢哋喺 completedRefs 內）', () => {
    const a = expectGap(
      analyseCatchUp(REAL.started_at, TODAY, completedDates, at, completedRefs),
    )
    // The date ledger offered them (they sit on the 12-03/12-04 block days);
    // the ledger says they were read and drops them from every block.
    expect(a.missedRefs).not.toContain('馬可福音 1')
    expect(a.missedRefs).not.toContain('馬可福音 2')
    if (a.kind === 'catch_up') {
      // today = 2026-12-05 is genuinely unread in the ledger, so its own
      // chapters stay queued — 「missed days + today」 semantics unchanged.
      expect(a.todayCompleted).toBe(false)
      expect(a.today).toEqual(at(TODAY))
    }
  })

  it('the gap blocks name the days that actually went unread', () => {
    const a = expectGap(
      analyseCatchUp(REAL.started_at, TODAY, completedDates, at, completedRefs),
    )
    // Only two elapsed days owe chapters: 2026-12-01 (its seven, never
    // written) and 2026-12-04 (all of its own — the reader ran ahead past it).
    // 2026-12-02/03 owe nothing: their chapters WERE read, just booked onto
    // earlier dates, so the ledger closes them exactly as a date_local used to.
    expect(a.kind).toBe('catch_up')
    if (a.kind !== 'catch_up') return
    expect(a.behindDays).toBe(1)
    expect(a.totalBehindDays).toBe(2)
    // The offer is the most recent owed chapter: 12-01's run, plus today.
    expect(a.firstGap.firstDate).toBe('2026-12-01')
    expect(a.firstGap.lastDate).toBe('2026-12-01')
    expect([...a.missedRefs].sort()).toEqual([...ORPHANS].sort())
  })

  it('an orphaned day alone becomes the offered queue, in book-contiguous order', () => {
    // Same reader one day earlier (today = 2026-12-04): 12-04 is not yet
    // elapsed, so 12-01 is the only owed block and the card offers exactly its
    // seven chapters. This is what the catch-up button actually clicks through.
    const a = expectGap(
      analyseCatchUp(
        '2026-11-19',
        '2026-12-04',
        completedDates,
        at,
        completedRefs,
      ),
    )
    expect(a.kind).toBe('catch_up')
    expect(a.firstGap.firstDate).toBe('2026-12-01')
    expect(a.firstGap.lastDate).toBe('2026-12-01')
    expect([...a.missedRefs].sort()).toEqual([...ORPHANS].sort())
    // groupRefsByBook keeps each book contiguous: no book split by another.
    const seq = a.missedRefs.map((r) => r.split(' ')[0])
    expect(new Set(seq)).toEqual(new Set(['出埃及記', '馬太福音']))
    for (const b of new Set(seq)) {
      const idx = seq.map((x, i) => (x === b ? i : -1)).filter((i) => i >= 0)
      expect(idx[idx.length - 1] - idx[0] + 1).toBe(idx.length)
    }
    // today's own run is appended so catching up lands the reader on today.
    if (a.kind !== 'catch_up') return
    expect(a.today).toEqual(at('2026-12-04'))
  })
})

describe('backwards compatibility: omitting the ledger keeps the date-based behaviour', () => {
  it('an empty ledger object behaves exactly like the old call', () => {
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
    if (legacy.kind === 'small' || withEmpty.kind === 'small') {
      expect(withEmpty.kind).toBe('small')
      return
    }
    expect(withEmpty.missedRefs).toEqual(legacy.missedRefs)
    expect(withEmpty.behindDays).toBe(legacy.behindDays)
  })

  it('a fully-read ledger closes every day and returns on_track', () => {
    // Ledger = every chapter the plan schedules from started_at through today.
    const allRead = new Set<string>([...plan.values()].flat())
    const a = analyseCatchUp(
      REAL.started_at,
      TODAY,
      completedDates,
      at,
      allRead,
    )
    expect(a.kind).toBe('on_track')
  })

  it('a fully-clean date ledger and a fully-clean chapter ledger agree', () => {
    // Two ledgers holding the SAME facts — every elapsed day read its own
    // chapters on its own date — must produce the same analysis. Isolates the
    // "no disagreement" case from the real, dirty DB state above.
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
    const clean = new Set<string>(dates.flatMap(at))
    const byDate = analyseCatchUp(REAL.started_at, TODAY, dates, at)
    const byChapter = analyseCatchUp(REAL.started_at, TODAY, dates, at, clean)
    expect(byDate.kind).toBe('on_track')
    expect(byChapter.kind).toBe('on_track')
  })

  it('a partially-read day contributes only its unread remainder', () => {
    // Same scenario plus one orphan marked as read. The subtraction is asserted
    // on every gap block's refs: a marked-read chapter never appears anywhere,
    // and the orphaned day still owes its remaining six chapters (it remains a
    // counted gap day).
    const partial = new Set(completedRefs)
    partial.add('出埃及記 11')
    const a = expectGap(
      analyseCatchUp(REAL.started_at, TODAY, completedDates, at, partial),
    )
    expect(a.missedRefs).not.toContain('出埃及記 11')
    const blocks =
      a.kind === 'reanchor' ? [a.firstGap, a.lastGap] : [a.firstGap]
    expect(blocks.flatMap((b) => b.refs)).not.toContain('出埃及記 11')
    if (a.kind === 'catch_up') {
      expect(a.behindDays).toBe(1) // the offered window is one day
      expect(a.totalBehindDays).toBe(2) // 12-01 still owes six chapters
      expect(a.missedRefs).toContain('出埃及記 12')
      expect(a.missedRefs).toContain('馬太福音 25')
    }
  })

  it('a day fully covered by the ledger closes even with no session on its own date', () => {
    // The ahead-of-plan reader's normal state: plan day 2026-12-03 has no
    // session dated 12-03, but every one of its chapters is in the ledger
    // (booked against 12-02). It must NOT be offered again.
    const a = expectGap(
      analyseCatchUp(REAL.started_at, TODAY, completedDates, at, completedRefs),
    )
    const blocks =
      a.kind === 'reanchor' ? [a.firstGap, a.lastGap] : [a.firstGap]
    const allBlockRefs = blocks.flatMap((b) => b.refs)
    expect(allBlockRefs).not.toContain('馬太福音 27') // plan 12-02, read early
    expect(allBlockRefs).not.toContain('出埃及記 16')
    expect(allBlockRefs).not.toContain('出埃及記 21') // plan 12-03…
    expect(allBlockRefs).not.toContain('出埃及記 25') // …read early
  })

  it('kind selection is unchanged when the ledgers agree about WHICH days are gaps', () => {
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
