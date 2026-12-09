// ============================================================================
// The single per-day plan-ref resolver.
//
// WHY THIS EXISTS
//
// The calendar, the dashboard catch-up card and the read page each used to
// answer 「邊啲章未讀」 their own way:
//   - the calendar closed a day when ANY reading_sessions row carried its
//     date_local (a DATE ledger), so an ahead-of-plan write — 12-02's chapters
//     booked against 12-01 — marked 12-01 done while 馬太 25,26 + 出埃及記
//     11-15 sat in no session at all;
//   - the catch-up card walked a CHAPTER ledger but then kept only the
//     earliest owed day and collapsed everything else through groupRefsByBook,
//     so its lines and its href disagreed with the calendar's day detail;
//   - the read page re-expanded first-ref → last-ref into a continuous range
//     across books, loading chapters the plan never scheduled.
// Same concept, three implementations, three different chapter sets — exactly
// the class of bug todayRefs.ts was carved out to stop. This module is that
// one answer for 「which days are done and which chapters do they owe」.
//
// THE RULE IT ENCODES (2026-12-10, live-verified)
//
//   A plan day D is COMPLETED iff the reader has a reading_sessions row with
//   date_local == D — the DATE ledger decides completion. The chapter_ref set
//   must NEVER decide it: from 2026-11-30 on, every session of the real
//   account carried the NEXT plan day's chapters (ahead-of-plan write), so a
//   chapter-ledger rule closed 12/01 and 12/02 wrongly and analyseCatchUp()
//   then returned kind='on_track' for a reader 7 days behind.
//
//   completedDates === null means no ledger is available: nothing can be
//   proven read, so every day reports completed = false (fail-open on
//   display, never a false completion).
//
//   A day with no refs — before the plan starts is never iterated (the walk
//   begins at startDate), after the plan ended is omitted, an empty scheduled
//   day is omitted.
//
// Day keys are reading dates: planForReadingDay / generateReadingPlan key the
// schedule by HKT calendar date, and `today` must come from readingDate() (the
// 05:00 HKT cutoff in lib/readingDate.ts) so a session finished at 03:00 still
// belongs to yesterday on every surface alike. Date arithmetic goes through
// addDays / daysBetween only — never raw new Date() math, which jsdom breaks
// under vitest.
// ============================================================================

import { addDays, daysBetween } from './readingDate'
// The Calendar's exact day formatter. Called, never re-implemented, so
// 「same wording as the Calendar」 is true by construction, not by copy —
// see lib/chineseBibleAbbreviations.ts.
import { formatReadingPlanFull } from './chineseBibleAbbreviations'

/** One elapsed plan day and whether the reader has read all of it. */
export interface PlanDayStatus {
  /** The reading date (YYYY-MM-DD) this entry describes. */
  date: string
  /** The chapters the plan scheduled for that day, in plan order. */
  refs: string[]
  /** True when a reading_sessions row carries this day's date_local. */
  completed: boolean
}

/**
 * Per-day completion for the whole elapsed span of a plan — the ONE set the
 * calendar cells, the catch-up card's owed-day lines and the read page's
 * chapter queue are all derived from.
 *
 * @param plan          date → that day's plan refs (build it with
 *                      planForReadingDay from lib/bible/todayRefs.ts so the
 *                      horizon is the shared derived one, never a hardcoded
 *                      number)
 * @param startDate     enrollment started_at — only its YYYY-MM-DD part is
 *                      used; pass `started_at.split('T')[0]`
 * @param today         the reader's current reading date (from readingDate(),
 *                      05:00 HKT cutoff), inclusive
 * @param completedDates every date_local present in this enrollment's
 *                      reading_sessions. A plan day D is COMPLETED iff the
 *                      reader has a row with date_local == D — the DATE
 *                      ledger decides completion, never chapter_ref: from
 *                      2026-11-30 on every session of the real account
 *                      carried the NEXT plan day's chapters (ahead-of-plan
 *                      write), so a chapter-ledger rule closed 12/01 and
 *                      12/02 wrongly. null when no ledger is available, in
 *                      which case completed is false for every day
 * @returns days in ascending date order from startDate to today (inclusive);
 *          days the plan never scheduled are omitted
 */
export function planDayStatuses(
  plan: Map<string, string[]>,
  startDate: string,
  today: string,
  completedDates: Set<string> | null,
): PlanDayStatus[] {
  const start = startDate.split('T')[0]
  if (!start || !today) return []
  const out: PlanDayStatus[] = []
  // Ascending walk from the plan's first day through today. daysBetween is
  // whole-day arithmetic on date-only values (lib/readingDate), so DST and
  // jsdom's Date quirks cannot shift a step.
  for (let d = start; daysBetween(d, today) >= 0; d = addDays(d, 1)) {
    const refs = plan.get(d)
    if (!refs || refs.length === 0) continue // plan had not started / had ended
    const completed = completedDates !== null && completedDates.has(d)
    // Copied, never aliased: a surface that mutates its day's refs must not
    // reach back into the caller's plan map (both surfaces read the same map).
    out.push({ date: d, refs: [...refs], completed })
  }
  return out
}

/** PlanDayStatus entries that still owe at least one chapter. */
export function owedPlanDays(
  plan: Map<string, string[]>,
  startDate: string,
  today: string,
  completedDates: Set<string> | null,
): PlanDayStatus[] {
  return planDayStatuses(plan, startDate, today, completedDates).filter(
    (day) => !day.completed,
  )
}

/**
 * Group a day's refs by book, chapters ascending inside each run — the same
 * shape formatReadingPlanFull merges when the Calendar renders a whole day.
 * A plan day is normally already in this order (planGenerator emits NT quota
 * then OT quota); sorting only repairs a flat list regrouped out of order.
 */
function groupRefsByBookAscending(refs: string[]): string[] {
  const groups: Map<string, number[]> = new Map()
  for (const ref of refs) {
    const m = ref.match(/^(.+?)\s+(\d+)$/)
    if (!m) {
      if (!groups.has(ref)) groups.set(ref, [])
      continue
    }
    const list = groups.get(m[1])
    if (list) list.push(Number(m[2]))
    else groups.set(m[1], [Number(m[2])])
  }
  const out: string[] = []
  for (const [book, chapters] of groups) {
    if (chapters.length === 0) {
      out.push(book) // unparsed ref kept verbatim
      continue
    }
    chapters.sort((a, b) => a - b)
    for (const c of chapters) out.push(`${book} ${c}`)
  }
  return out
}

/**
 * 「12/1 馬太福音 25-26 / 出埃及記 11-15」 — one owed plan day as a display
 * line: M/D prefix + the exact wording the Calendar's selected-day detail
 * uses (formatReadingPlanFull). The catch-up card and the read-page banner
 * both render through this, so the two surfaces cannot word the same day
 * differently. A flat list regrouped out of book order is normalised first
 * so the wording depends on the SET, not on arrival order.
 */
export function formatOwedDayLine(date: string, refs: string[]): string {
  const [, m, d] = date.split('-')
  const label = `${Number(m)}/${Number(d)}`
  return `${label} ${formatReadingPlanFull(groupRefsByBookAscending(refs))}`
}

/**
 * The shared chapter-list summary for a multi-day queue: one day per line,
 * each in the Calendar's own day wording. When `todayRefs` is given and
 * non-empty it gets its own trailing line labelled 今日 — the card appends
 * today to the queue only while today is unread, and the label must match
 * what the href actually carries.
 */
export function formatOwedDayLines(
  owedDays: { date: string; refs: string[] }[],
  todayLabel?: string,
  todayRefs?: string[],
): string[] {
  const lines = owedDays.map((d) => formatOwedDayLine(d.date, d.refs))
  if (todayRefs && todayRefs.length > 0) {
    lines.push(`${todayLabel ?? '今日'} ${formatReadingPlanFull(todayRefs)}`)
  }
  return lines
}
