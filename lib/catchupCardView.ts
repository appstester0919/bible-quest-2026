/**
 * THE CARD'S VIEW — one place that decides what the dashboard's catch-up card
 * displays and what its link carries.
 *
 * The card used to compose this in three different branches, and two of them
 * described only the EARLIEST gap block: the Dashboard and the Calendar then
 * disagreed about the same reader (the complaint that started this work). The
 * branches still differ in what they OFFER — 「補讀」 reads, 「調整進度」
 * rewrites the plan — but they must never differ in WHAT THEY OWE.
 *
 * So the composition lives here, derived from the SAME shared resolver the
 * Calendar uses (lib/planDayStatus):
 *
 *   - a plan day D is completed iff a reading_sessions row carries D's
 *     date_local (the date ledger — never the chapter ledger);
 *   - every still-owed day owes its FULL planned refs, in day order;
 *   - today is owed too when its own day is unread, and it rides last.
 *
 * `refs` is therefore exactly the set `lines` names, in the same order, so a
 * card can never display one set and link to another.
 */

import {
  formatOwedDayLines,
  planDayStatuses,
  type PlanDayStatus,
} from './planDayStatus'

export type CatchupCardView = {
  /** Every still-owed ELAPSED plan day, ascending. */
  owedElapsed: PlanDayStatus[]
  /** Today's own plan day, whether or not it is still owed. */
  todayDay?: PlanDayStatus
  /** True when today is still unread, so today's chapters are owed. */
  todayOwed: boolean
  /** One line per owed day (plus a 今日 line), in the calendar's wording. */
  lines: string[]
  /** Every owed chapter, in day order — what the href must carry. */
  refs: string[]
  /** How many chapters the owed set holds. */
  count: number
}

/**
 * @param plan          the plan map (planForReadingDay)
 * @param startDate     the enrollment's start date (YYYY-MM-DD)
 * @param today         the reader's current reading date (YYYY-MM-DD)
 * @param completedDates every date_local that has a reading session
 */
export function catchupCardView(
  plan: Map<string, string[]>,
  startDate: string,
  today: string,
  completedDates: Iterable<string>,
): CatchupCardView {
  if (!startDate) {
    return {
      owedElapsed: [],
      todayDay: undefined,
      todayOwed: false,
      lines: [],
      refs: [],
      count: 0,
    }
  }
  const statuses = planDayStatuses(
    plan,
    startDate,
    today,
    new Set(completedDates),
  )
  const owedElapsed = statuses.filter((d) => !d.completed && d.date < today)
  const todayDay = statuses.find((d) => d.date === today)
  const todayOwed =
    !!todayDay && !todayDay.completed && todayDay.refs.length > 0
  const todayRefs = todayOwed ? todayDay!.refs : []
  const refs = [
    ...owedElapsed.flatMap((d) => d.refs),
    ...(todayOwed ? todayRefs : []),
  ]
  return {
    owedElapsed,
    todayDay,
    todayOwed,
    lines: formatOwedDayLines(
      owedElapsed,
      todayOwed ? '今日' : undefined,
      todayOwed ? todayRefs : undefined,
    ),
    refs,
    count: refs.length,
  }
}
