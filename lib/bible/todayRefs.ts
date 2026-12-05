// ============================================================================
// Today's required chapters — the single answer to 「今日讀經係咩」
//
// Extracted from app/(main)/read/page.tsx so it can be unit-tested. That file is
// 2683 lines of client component with zero exported functions: its logic could
// only be exercised by rendering the page against a live Supabase and the
// 44MB bible JSON. Three of this session's bugs (8770dd3, faf375f, f6b7121)
// were all 「同一個概念喺兩個地方各寫一次」 and none of them had a test that
// could have caught them. This module is the fix for that class, not just for
// this one function.
//
// The rule it encodes: 今日讀經 always comes from generateReadingPlan. Never
// replay the plan by hand. The hand-rolled replay that lived here before walked
// a flat book list from 創 1 and ignored reading_order, nt_start_book_index,
// ot_start_book_index and start_book_index entirely, so every parallel plan and
// every mid-Bible start — i.e. every plan the catch-up button produces —
// showed a range that disagreed with the dashboard.
// ============================================================================

import {
  generateReadingPlan,
  type BookMeta,
  type EnrollmentLite,
} from './planGenerator'
import { readingDate } from '../readingDate'

/** Days of slack added past today / past the plan length so a lookup always
 *  covers the whole thing it is being asked about. */
const HORIZON_SLACK_DAYS = 30
/** Used when the enrollment has no usable started_at. */
const FALLBACK_HORIZON_DAYS = 400
/** Probe cap for `planLengthDays`'s measurement pass. The longest real plan is
 *  1189 days (1189 chapters at one a day), so this probe sees every plan end
 *  before the cap binds; see MAX_PLAN_DAYS below. */
const PLAN_LENGTH_PROBE_DAYS = 1500
/** Hard ceiling on any horizon: the probe slack plus the longest possible plan
 *  (1189 days). Bounds every generateReadingPlan call so no caller can ask for
 *  an unbounded horizon. */
export const MAX_PLAN_DAYS = PLAN_LENGTH_PROBE_DAYS + HORIZON_SLACK_DAYS

/** Days between two YYYY-MM-DD strings, negative when `to` is earlier. */
function daysBetween(from: string, to: string): number {
  const a = new Date(from + 'T00:00:00').getTime()
  const b = new Date(to + 'T00:00:00').getTime()
  if (Number.isNaN(a) || Number.isNaN(b)) return 0
  return Math.floor((b - a) / 86400000)
}

/**
 * How far ahead the plan must be generated so that `today` is inside it.
 *
 * A fixed horizon silently truncates for exactly the readers who need catch-up
 * most — someone 400+ days behind gets no entry for today and the caller falls
 * through to a wrong fallback. Sizing the horizon from the actual gap makes the
 * lookup correct at any distance behind.
 */
export function horizonForToday(
  enrollment: EnrollmentLite,
  today: string,
): number {
  const started = enrollment.started_at?.split('T')[0]
  if (!started) return FALLBACK_HORIZON_DAYS
  const behind = daysBetween(started, today)
  return Math.max(1, behind + 1) + HORIZON_SLACK_DAYS
}

/**
 * The chapters required today.
 *
 * `autoLoadedRefs` short-circuits: when the reader arrived with an explicit
 * range in the URL (今日功課 link, a shared range, a catch-up queue) those refs
 * ARE today's work, even if they cover several days. That is the whole point
 * of the catch-up feature, so it must win over the plan lookup.
 *
 * Otherwise ask the generator. Returns [] when nothing is due — before the
 * plan starts, or after it runs out of chapters — rather than guessing.
 */
export function todayRequiredRefs(
  autoLoadedRefs: string[] | null | undefined,
  enrollment: EnrollmentLite | null | undefined,
  books: BookMeta[],
  today: string,
): string[] {
  if (autoLoadedRefs && autoLoadedRefs.length > 0) return autoLoadedRefs
  if (!enrollment || books.length === 0) return []

  const plan = generateReadingPlan(
    enrollment,
    books,
    horizonForToday(enrollment, today),
  )
  return plan.get(today) ?? []
}

// ============================================================================
// Plan length — the second half of the 「同一個概念兩個地方」 problem.
//
// getRequiredDays(scope, cpd) answers 「if I read from 創 1, how many days?」
// because it divides the scope's FULL chapter count (260 NT / 929 OT) by the
// daily quota. That is the wrong question once a start position exists: a plan
// starting at 詩篇 96 has far fewer chapters ahead of it, so the real length is
// much shorter.
//
// Three places had drifted apart on this:
//   - settings/page.tsx copied getRequiredDays' hard-coded 260/929 inline, and
//     for nt_ot fell back to `total_days = cpd` with a comment promising the
//     generator would re-derive it — it never did.
//   - onboarding/page.tsx multiplied getRequiredDays by cpd to recover a
//     chapter count, double-applying the ceil.
//   - the dashboard and calendar use plan.size, which is right.
//
// This asks the generator, so 總天數 cannot disagree with the calendar again.
// ============================================================================

/**
 * How many days the plan actually takes, counting only the chapters ahead of
 * the enrollment's start position.
 *
 * `maxDays` bounds the generator's loop, so it must exceed the expected length
 * or this under-reports. The default probe is PLAN_LENGTH_PROBE_DAYS: the
 * longest possible real plan is 1189 days (1189 chapters at one a day), so the
 * probe sees every plan end before the cap binds. Callers that need the horizon
 * a plan will actually be generated at go through `horizonForPlan` /
 * `planForReadingDay`, which size this probe themselves.
 */
export function planLengthDays(
  enrollment: EnrollmentLite | null | undefined,
  books: BookMeta[],
  maxDays = PLAN_LENGTH_PROBE_DAYS,
): number {
  if (!enrollment || books.length === 0) return 0
  return generateReadingPlan(enrollment, books, maxDays).size
}

/** Total chapters the plan will cover, from its own start position. */
export function chaptersInPlan(
  enrollment: EnrollmentLite | null | undefined,
  books: BookMeta[],
  maxDays = PLAN_LENGTH_PROBE_DAYS,
): number {
  if (!enrollment || books.length === 0) return 0
  let n = 0
  for (const refs of generateReadingPlan(enrollment, books, maxDays).values()) {
    n += refs.length
  }
  return n
}

// ============================================================================
// The plan horizon — the third half of the 「同一個概念喺兩個地方各寫一次」
// problem.
//
// Every catch-up surface (the card, the dashboard's today count, the calendar,
// anchorPositionFor, the read page's completion write-back) used to hardcode
// its own horizon: 400 in five places, 730 in one. A fixed horizon truncates
// the plan for exactly the readers the catch-up feature exists for: a
// sequential OT-then-NT plan at one chapter a day puts 馬太 1 on plan day 930,
// so at horizon 400 the New Testament half is not in the plan at all — zero NT
// chapters visible, no backlog, and anchorPositionFor returns null for every
// day past 400. The read page's planRefDates then mapped every caught-up
// chapter to null and wrote them ALL against today's date_local, so the missed
// days stayed unread on the dashboard and calendar even after the reader did
// the work. horizonForToday already sized the lookup from the gap behind, but
// it only guarantees TODAY is inside the plan — it never guarantees the whole
// remaining schedule is, which is what a sequential plan's second testament
// needs.
//
// This is the one answer every caller now shares: enough days to cover today
// AND the entire plan the enrollment defines, derived from the generator itself
// (gap behind + slack + measured plan length), capped by MAX_PLAN_DAYS so no
// caller can ask for an unbounded horizon.
// ============================================================================

/**
 * The horizon a plan should be generated at for catch-up purposes: far enough
 * to contain `today`, and far enough to contain the WHOLE plan — every chapter
 * the enrollment still has scheduled, including a sequential plan's second
 * testament that only starts hundreds of days in.
 */
export function horizonForPlan(
  enrollment: EnrollmentLite | null | undefined,
  books: BookMeta[],
  today: string,
): number {
  if (!enrollment || books.length === 0) return FALLBACK_HORIZON_DAYS
  const length = planLengthDays(enrollment, books)
  const reach = Math.max(
    horizonForToday(enrollment, today),
    length > 0 ? length + HORIZON_SLACK_DAYS : 1,
  )
  return Math.min(MAX_PLAN_DAYS, Math.max(1, reach))
}

/**
 * THE plan for a reading day — the only way app code should build one.
 *
 * Wraps horizonForPlan so no call site ever passes a horizon number: the
 * schedule the dashboard shows, the calendar draws, the catch-up card analyses
 * and the read page writes completions against are then the same plan by
 * construction, not by agreement between five hardcoded numbers.
 */
export function planForReadingDay(
  enrollment: EnrollmentLite | null | undefined,
  books: BookMeta[],
  today: string,
): Map<string, string[]> {
  if (!enrollment || books.length === 0) return new Map<string, string[]>()
  return generateReadingPlan(
    enrollment,
    books,
    horizonForPlan(enrollment, books, today),
  )
}

/**
 * Map every chapter ref to the calendar date the plan scheduled it for.
 *
 * The generator only fills `maxDays` entries, so a ref far in the future is
 * absent and the caller falls back to today. Completion records written against
 * the wrong date are the bug this replaced. Omit `horizonDays` to get the full
 * catch-up horizon (see horizonForPlan); passing an explicit number is only for
 * tests that deliberately want a truncated map.
 */
export function planRefDates(
  enrollment: EnrollmentLite | null | undefined,
  books: BookMeta[],
  horizonDays?: number,
): Map<string, string> {
  if (!enrollment || books.length === 0) return new Map()
  const horizon =
    horizonDays ?? horizonForPlan(enrollment, books, readingDate())
  const plan = generateReadingPlan(enrollment, books, horizon)
  const map = new Map<string, string>()
  for (const [date, refs] of plan) {
    for (const r of refs) if (!map.has(r)) map.set(r, date)
  }
  return map
}
