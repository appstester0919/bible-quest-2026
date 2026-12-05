import { addDays, daysBetween } from './readingDate'
import { type EnrollmentLite } from './bible/planGenerator'
import { planForReadingDay } from './bible/todayRefs'
import type { BookMeta } from './bible/lookup'
import { type PlanDayStatus } from './planDayStatus'

/**
 * Put a multi-day reading queue into book-contiguous order.
 *
 * A parallel plan ('2-3') gives every day a NT run followed by an OT run, so
 * flattening two days produced 馬太 1, 創世 1-3, 馬太 2, 創世 4-6 — the same
 * book split by another book's chapters, twice. Nobody reads that way: within a
 * book you go forward, and you finish a book before starting the next.
 *
 * Grouping by book and sorting each group by chapter makes the queue read
 * 創世 1-6 → 馬太 1-2. Chapters already in plan order within one day are
 * unaffected, so a single-day queue comes back identical.
 *
 * Sorting is stable on ties, and refs that don't parse as 「書名 章號」 keep
 * their relative position at the end rather than being dropped.
 */
export function groupRefsByBook(refs: string[]): string[] {
  const parsed: {
    ref: string
    book: string
    chapter: number
    order: number
  }[] = []
  const unparsed: string[] = []
  refs.forEach((ref, i) => {
    const m = ref.match(/^(.+?)\s+(\d+)$/)
    if (!m) {
      unparsed.push(ref)
      return
    }
    parsed.push({ ref, book: m[1], chapter: Number(m[2]), order: i })
  })

  const byBook = new Map<string, typeof parsed>()
  for (const p of parsed) {
    const list = byBook.get(p.book)
    if (list) list.push(p)
    else byBook.set(p.book, [p])
  }

  // Books keep first-appearance order (a plan reads its start book first);
  // chapters inside a book run forward from where reading actually is.
  const out: string[] = []
  for (const list of byBook.values()) {
    list.sort((a, b) => a.chapter - b.chapter || a.order - b.order)
    out.push(...list.map((p) => p.ref))
  }
  return [...out, ...unparsed]
}

/** 0-based index of 馬太福音 — the first NT book. */
const NT_FIRST_BOOK_INDEX = 39

/** The canon index a re-anchored plan should read from, and how. */
/**
 * Where reading resumes when the plan is re-anchored on a day.
 *
 * `primary` is always the anchor. `secondary` exists only for parallel plans,
 * whose day reads both testaments — such a day genuinely has two restart
 * positions, and using only the first is what made 「由最近嘅斷位接返」 restart
 * at the earliest chapters instead.
 */
/**
 * A start book index that means 「this testament is finished」.
 *
 * 66 is past 啟示錄 (65), so the generator's `idx < books.length` guards make
 * the testament yield no chapters. Used for a parallel re-anchor onto a day
 * that reads only one testament.
 */
export const FINISHED_BOOK_INDEX = 66

/**
 * Best-effort repair for a database whose CHECK constraints still cap start
 * columns at the last real book (migrations 011/012, 39..65 and 0..38).
 *
 * `reanchoredEnrollment` must be able to say 「this testament is finished」.
 * Until migration 014 widens those checks, writing 66 aborts the whole UPDATE
 * with 23514 and the reader gets an error instead of the restart they pressed
 * for. When a write of the sentinel fails, retry ONCE with this value, which
 * the generator reads as NT-complete / OT-complete / whole-plan-complete
 * respectively — so the restart still lands on the gap the button promised,
 * even before the migration has been run.
 *
 * Remove once migration 014 has been applied everywhere.
 */
export const FINISHED_BOOK_INDEX_LEGACY = {
  /** Whole-plan scope: the finished testament IS the whole plan. */
  single: 65,
  nt: 65,
  ot: 38,
}

export interface AnchorPositions {
  primary: AnchorPosition
  /** The other testament's position, when the plan reads both in parallel. */
  secondary: AnchorPosition | null
  /** Which testament `primary` sits in. */
  testament: 'nt' | 'ot'
}

export interface AnchorPosition {
  book_index: number
  chapter: number
}

/**
 * The enrollment as it must be rewritten for a plan re-anchored at `pos`.
 *
 * WHY reading_order HAS TO MOVE — the bug that made the dialog lie
 *
 * The plan generator treats `reading_order` as deciding which testament is
 * PRIMARY. Under `'ot_then_nt'` the OT is primary and is read first, from
 * `ot_start_chapter`. Re-anchoring onto an NT chapter by rewriting only the
 * start columns therefore changed nothing: the plan still began at 詩篇 51 and
 * the confirm dialog promised 哥林多前 7 while the plan served 詩篇 111.
 *
 * When the reader restarts INSIDE the secondary testament, the two testaments
 * have to swap roles, otherwise the new start position is never consulted. So
 * the order is flipped to match whichever testament the anchor sits in, and
 * both start columns are written explicitly.
 *
 * This lives in one place on purpose: the confirm dialog's preview and the
 * server action that performs the write must not be able to disagree.
 */
export function reanchoredEnrollment<
  E extends EnrollmentLite & Record<string, unknown>,
>(enrollment: E, pos: AnchorPositions): EnrollmentLite {
  const anchor = pos.primary
  const anchorIsNT = pos.testament === 'nt'
  const order = enrollment.reading_order ?? null
  const isSequential = order === 'nt_then_ot' || order === 'ot_then_nt'
  const isParallel = /^\d+-\d+$/.test(order ?? '')

  const base: EnrollmentLite = {
    ...enrollment,
    started_at: null,
    start_book_index: anchor.book_index,
    start_chapter: anchor.chapter,
  }

  if (isParallel) {
    // Parallel plans ('1-3') have a SEPARATE start column per testament, and
    // the generator reads those, never start_book_index / start_chapter. So
    // writing only the single-column start looked like it re-anchored and
    // changed nothing: the plan came back beginning at its very first
    // chapters. An anchor day here holds chapters from BOTH testaments, so the
    // anchor decides the testament the reader picks up in, and the other
    // testament keeps the position it had — that one is still unread, only
    // out of sequence, and resetting it would silently drop chapters the
    // reader has never seen.
    // Both testaments move to where that day actually read to, not just the
    // first one: the reader chose a day and expects to resume it, not resume
    // half of it.
    const ntPos = anchorIsNT ? anchor : pos.secondary
    const otPos = anchorIsNT ? pos.secondary : anchor

    // A testament the anchor day does not read is FINISHED, not misplaced, so
    // park its pointer past the last book instead of leaving it where it was.
    //
    // The real account hit this: NT had been read to the end, so the recent gap
    // held OT chapters only and `secondary` came back null. Keeping the old
    // NT start then re-ran NT from there — the day the reader picked showed
    // 約翰 21 / 使徒 1, chapters belonging to the EARLIEST gap, in a restart
    // they believed was the latest one. Parking it is what 「選最近斷位」 has to
    // mean when one testament is done.
    return {
      ...base,
      ...(ntPos
        ? {
            nt_start_book_index: ntPos.book_index,
            nt_start_chapter: ntPos.chapter,
          }
        : { nt_start_book_index: FINISHED_BOOK_INDEX, nt_start_chapter: 1 }),
      ...(otPos
        ? {
            ot_start_book_index: otPos.book_index,
            ot_start_chapter: otPos.chapter,
          }
        : { ot_start_book_index: FINISHED_BOOK_INDEX, ot_start_chapter: 1 }),
    }
  }

  if (!isSequential) {
    // Single-testament: the columns the generator reads for this shape are
    // start_book_index / start_chapter, already set above.
    return base
  }

  // Sequential: swap the primary testament to the one the anchor sits in, and
  // keep the OTHER testament's start where the reader originally chose it, so
  // the second half of the plan still begins where they asked.
  const flipped: EnrollmentLite = anchorIsNT
    ? { ...base, reading_order: 'nt_then_ot' }
    : { ...base, reading_order: 'ot_then_nt' }

  if (anchorIsNT) {
    return {
      ...flipped,
      nt_start_book_index: anchor.book_index,
      nt_start_chapter: anchor.chapter,
      ot_start_book_index: enrollment.ot_start_book_index ?? 0,
      ot_start_chapter: enrollment.ot_start_chapter ?? 1,
    }
  }
  return {
    ...flipped,
    ot_start_book_index: anchor.book_index,
    ot_start_chapter: anchor.chapter,
    nt_start_book_index: enrollment.nt_start_book_index ?? NT_FIRST_BOOK_INDEX,
    nt_start_chapter: enrollment.nt_start_chapter ?? 1,
  }
}

// ============================================================================
// Reading-progress catch-up analysis.
//
// WHY THIS EXISTS
//
// Most missed days are not a crisis — a reader is busy for three days, comes
// back, and has to work out how to jump back in. Today that means digging
// through the read page to work out where they stopped, dragging out a range,
// and hoping they pick the right span. A plan that has quietly slipped is the
// most common reason a reading plan gets abandoned.
//
// This module answers one question — "how far behind is this reader, and
// where are their gaps?" — so the dashboard can offer ONE tap for the common
// cases and leave genuinely complex reshuffling to the settings page.
//
// It does NOT decide what to do. It reports the three cases and the plan
// consequences of each; the UI picks which to offer and the user picks.
// ============================================================================

/** A contiguous run of plan days that produced no reading_sessions rows. */
export interface GapBlock {
  /** First missed day — the chapter to restart from. */
  firstDate: string
  /** Last missed day (inclusive). */
  lastDate: string
  /** Whole days in this block. */
  days: number
  /** Every chapter the plan scheduled across this block, in order. */
  refs: string[]
}

export type CatchUpCase =
  /** No gaps: on schedule, or ahead. Nothing to offer. */
  | { kind: 'on_track' }
  /**
   * Behind, but ONLY the recent part is still catch-up-able.
   *
   * This is the priority case and it is checked BEFORE the >7-day branches.
   * Rationale: a reader who is 23 days behind has already made peace with
   * having skipped the old material — offering to re-read it is noise, and
   * two competing buttons make them stop reading. But the LAST few days are
   * genuinely cheap to recover (≤7 days = one week's reading), and that is
   * the decision they can still act on. So the recent window wins, alone.
   */
  | {
      kind: 'catch_up'
      /** Days in the recent, still-recoverable window. */
      behindDays: number
      /** Every chapter scheduled across that window, in order. */
      missedRefs: string[]
      firstGap: GapBlock
      /** Total missed days, including the old ones we deliberately ignore. */
      totalBehindDays: number
      /**
       * Today's own scheduled chapters.
       *
       * The catch-up action is a READ, not a re-plan: it queues the missed
       * days AND today, so catching up lands the reader on today's lesson
       * rather than a few chapters behind it. Re-anchoring would move today
       * itself, which is not what "I missed three days" is asking for.
       */
      today: string[]
      /**
       * Whether today is already done.
       *
       * The catch-up queue is missed days PLUS today, but only when today is
       * still unread. Appending today's chapters after finishing them makes
       * the button re-read a day the reader already completed, which is the
       * exact thing the card promises not to do.
       */
      todayCompleted: boolean
      /**
       * Every unclaimed chapter owed across ALL gap blocks, not just the
       * offered window. Only present under a chapter ledger (completedRefs):
       * an ahead-of-plan reader's orphaned day can sit outside the recent
       * block, and this is how the card still shows it instead of orphaning it.
       */
      missedAllRefs?: string[]
      /**
       * EVERY still-owed elapsed plan day with that day's own plan refs, in
       * ascending date order — the same per-day view lib/planDayStatus gives
       * the Calendar and the read page, so the card can show one line per owed
       * day (「12/1 馬太福音 25-26 / 出埃及記 11-15」) instead of only the
       * earliest one. Derived from the SAME walk this analysis already did:
       * chapter granularity under a completedRefs ledger, date granularity
       * without one — full backwards compatibility with every existing field.
       */
      owedDays: PlanDayStatus[]
    }
  /** Behind, but small enough to read in one sitting. */
  | {
      kind: 'small'
      behindDays: number
      missedRefs: string[]
      firstGap: GapBlock
      /** Every still-owed elapsed plan day with its own plan refs — see the
       *  catch_up variant for why this exists; same field, same derivation. */
      owedDays: PlanDayStatus[]
    }
  /**
   * Behind by more than a week. One gap block, or several:
   *  - one block → restarting there is unambiguous, so offer that alone
   *  - many     → the reader knows their own situation better than we do (a
   *    missed block may have been read but not marked, or genuinely skipped),
   *    so offer BOTH the earliest and the latest block and let them choose.
   *    Anything between belongs in settings.
   */
  | {
      kind: 'reanchor'
      behindDays: number
      missedRefs: string[]
      firstGap: GapBlock
      lastGap: GapBlock
      /** true when the plan has more than one gap BLOCK */
      multipleGaps: boolean
    }

/** Max days of catch-up that can reasonably be read in one go. */
export const CATCHUP_MAX_DAYS = 7

/**
 * The chapters a reader actually owes, chapter by chapter, for one plan day.
 *
 * A `date_local` session is evidence that SOMETHING was read on that calendar
 * date — it is not evidence that the PLAN DAY's chapters were the ones read.
 * When a reader runs ahead (reads tomorrow's lesson today), the ledger books
 * those chapters against yesterday's date, so the day looks complete while the
 * chapters the plan scheduled for it appear in no session at all. A pure
 * date-based gap walk then reports 「no gaps」 and those chapters are orphaned
 * permanently: nothing ever offers them again, and markDayCompleteBatch would
 * never write them because no surface asks for them.
 *
 * So the ledger is compared at chapter granularity: a day counts as owed when
 * any chapter it scheduled never appears in `completedRefs`. Read chapters are
 * subtracted out individually — a partially-read day contributes only its
 * unread remainder, and an already-read chapter is never queued twice even if
 * it also sits on a fully-unread day.
 */
function refsOwedOnDay(
  plannedRefs: string[],
  completedRefs: Set<string> | null,
): string[] {
  if (!completedRefs) return plannedRefs
  const seen = new Set<string>()
  const owed: string[] = []
  for (const ref of plannedRefs) {
    if (completedRefs.has(ref)) continue // genuinely read — never re-queue
    if (seen.has(ref)) continue
    seen.add(ref)
    owed.push(ref)
  }
  return owed
}

/**
 * Analyse how far behind a reader is.
 *
 * Today is deliberately EXCLUDED. Not having read today's chapters yet is the
 * normal state of every single day — counting it would make an on-schedule
 * reader look one day behind all day, and the dashboard would nag them about
 * a gap that isn't one. Only days that have already passed can be missed.
 *
 * The chapter-ledger exception: an elapsed day whose ledger holds the WRONG
 * chapters (the ahead-of-plan write — today's lesson booked against yesterday)
 * is not evidence that day was read. Under a `completedRefs` ledger, today's
 * own scheduled chapters are subtracted from any gap block, so a reader who ran
 * ahead and got booked onto yesterday still has the days they genuinely skipped
 * counted as gaps — while the chapters they actually read are never re-queued.
 * Without a ledger (the old call shape) this stays exactly the date-based rule:
 * today's date closes nothing.
 *
 * @param startedAt      enrollment.started_at (only the date part matters)
 * @param today          the reader's current reading date (05:00 HKT cutoff)
 * @param completedDates distinct date_local values that have a session row
 * @param planForDate    (date) => chapters scheduled, or [] if the plan had
 *                       already ended by that day
 * @param completedRefs  OPTIONAL, every chapter_ref present in any
 *                       reading_sessions row for this enrollment. When given,
 *                       the analysis is a chapter ledger rather than a date
 *                       ledger: an elapsed day whose sessions hold the WRONG
 *                       chapters (the ahead-of-plan write) still contributes
 *                       its unread chapters, and already-read chapters are
 *                       excluded from the queue. Omitted, behaviour is exactly
 *                       the old date-based walk — full backwards compatibility.
 */
/**
 * Days in the most recent CONTIGUOUS run of owed days.
 *
 * behindDays has always meant 「the length of the block being offered」, not the
 * total number of calendar days with a hole in them — a 26-day miss is one
 * 26-day block, and scattered holes must not inflate the figure into a re-anchor
 * offer. The chapter ledger owes on non-adjacent days (an orphaned day plus a
 * recent day), so it needs this explicitly.
 */
function firstBlockDays(owedDates: { date: string }[]): number {
  if (owedDates.length === 0) return 0
  let n = 1
  for (let i = owedDates.length - 1; i > 0; i--) {
    if (daysBetween(owedDates[i - 1].date, owedDates[i].date) === 1) n += 1
    else break
  }
  return n
}

export function analyseCatchUp(
  startedAt: string | null | undefined,
  today: string,
  completedDates: string[],
  planForDate: (date: string) => string[],
  completedRefs?: Set<string>,
): CatchUpCase {
  if (!startedAt) return { kind: 'on_track' }

  const startDate = startedAt.split('T')[0]
  // A plan starting today (or in the future, which a stale clock can produce)
  // has nothing to catch up on.
  if (daysBetween(startDate, today) <= 0) return { kind: 'on_track' }

  const done = new Set(completedDates)
  // An EMPTY chapter ledger carries no information (no sessions at all, or a
  // caller that has none to give). Treating it as 「nothing read」 would make
  // the whole plan look unread, so it falls back to the date ledger exactly.
  const ledger =
    completedRefs !== undefined && completedRefs.size > 0 ? completedRefs : null

  // Every elapsed day from the start up to and including yesterday.
  const lastElapsed = addDays(today, -1)
  if (daysBetween(startDate, lastElapsed) < 0) return { kind: 'on_track' }

  // Walk the plan and collect missed days, then group them into CONTIGUOUS
  // blocks. Grouping matters: a 26-day miss is one gap, not 26, and offering
  // "restart from the last missed day" for a single contiguous run would skip
  // 25 chapters — the restart must be the block's FIRST day.
  const missed: { date: string; refs: string[] }[] = []
  // Days closed by the ledger even though their scheduled chapters were read on
  // ANOTHER date (the ahead-of-plan write). They are not gaps, but they must be
  // remembered: a later day whose chapters were consumed early owes nothing, and
  // without this record the gap walk would count it as unread.
  // Elapsed days that carry sessions but whose scheduled chapters are NOT all
  // in the ledger — the signature of an ahead-of-plan write. The date ledger
  // closes them; the chapter ledger must not, or the day's own chapters are
  // orphaned forever (the real production bug).
  const staleClosedDays = new Set<string>()
  // Chapters already counted as owed on an earlier elapsed day. A parallel
  // plan re-schedules the same chapter on a later day when one testament runs
  // out and the other's quota backfills (measured on the real enrollment:
  // 出埃及記 31-35 sit on both 2026-12-04 and 2026-12-05). Counting them twice
  // would double the queue and inflate behindDays, so a chapter can only be
  // owed once. The subtraction is still exactly plan − ledger.
  const claimed = new Set<string>()
  // Every elapsed day the walk saw, with its full planned refs — the raw
  // material for the per-day owed view below (before claimed-subtraction).
  const allElapsed: { date: string; planned: string[] }[] = []
  for (let d = startDate; daysBetween(d, lastElapsed) >= 0; d = addDays(d, 1)) {
    const plannedRefs = planForDate(d)
    if (plannedRefs.length === 0) continue // plan had ended, or no data
    allElapsed.push({ date: d, planned: plannedRefs })
    // Date ledger: a day with any session is closed. Chapter ledger: only when
    // every chapter that day scheduled is actually in the ledger.
    const owed = refsOwedOnDay(plannedRefs, ledger).filter(
      (r) => !claimed.has(r),
    )
    if (owed.length === 0) {
      // Every chapter this day scheduled is already in the ledger — close it,
      // even when no session sits on its own date (the reader ran ahead). This
      // is what stops 「已讀嘅章再俾人 queue」. Days whose chapters are NOT all
      // read fall through below, whether or not a session sits on their date.
      continue
    }
    if (ledger !== null && done.has(d)) {
      // The date ledger would close this day, but its own chapters are not all
      // read: a session on this date carried OTHER days' chapters. Keep the day
      // open and remember it, so the offer starts here instead of later.
      staleClosedDays.add(d)
    } else if (ledger === null && done.has(d)) {
      continue
    }
    owed.forEach((r) => claimed.add(r))
    missed.push({ date: d, refs: owed })
  }

  if (missed.length === 0) return { kind: 'on_track' }

  const blocks: GapBlock[] = []
  let cur: GapBlock | null = null
  for (const m of missed) {
    if (cur && daysBetween(cur.lastDate, m.date) === 1) {
      cur.lastDate = m.date
      cur.days += 1
      cur.refs.push(...m.refs)
    } else {
      cur = { firstDate: m.date, lastDate: m.date, days: 1, refs: [...m.refs] }
      blocks.push(cur)
    }
  }

  // Book-contiguous: a parallel plan gives each day a NT run then an OT run,
  // so flattening days produced 馬太 1, 創世 1-3, 馬太 2, 創世 4-6. Reading a
  // book back and forth across days is not how anyone reads; the queue is
  // grouped so each book reads straight through.
  const missedRefs = groupRefsByBook(missed.flatMap((m) => m.refs))
  const behindDays = missed.length

  const firstGap = blocks[0]
  const lastGap = blocks[blocks.length - 1]

  // ── Per-day owed view for display surfaces (the catch-up card's lines) ───
  // Every elapsed day from the SAME walk above, each carrying that day's own
  // plan refs and whether the ledger closed it — exactly the shape
  // lib/planDayStatus produces for the Calendar and the read page. Built here
  // rather than by calling planDayStatuses so it inherits this function's two
  // deliberate quirks and cannot drift from them:
  //   • the `claimed` subtraction (a parallel plan re-schedules e.g. 出埃及記
  //     31-35 on two days; a chapter owed once is owed once);
  //   • today stays OUT of the day walk — an unread today is the normal state
  //     of every day, not a gap (see the doc note above).
  // Under a chapter ledger a day counts complete only when its own chapters
  // are ALL in it; under a date ledger (no completedRefs) a day with any
  // session counts complete — the same rule each branch below already applies.
  const owedDays: PlanDayStatus[] = allElapsed.map((e) => {
    const completed =
      e.planned.length > 0 &&
      e.planned.every(
        (r) =>
          ledger !== null
            ? ledger.has(r)
            : // date ledger: closed only if this day's own date has a session
              done.has(e.date) && !staleClosedDays.has(e.date),
      )
    return { date: e.date, refs: [...e.planned], completed }
  })

  // ── Priority: the most recent gap, if it is still catch-up-able ──────────
  // Checked BEFORE the >7-day branches, and deliberately keyed on the last
  // gap BLOCK rather than a raw 7-day slice.
  //
  // A slice of the last 7 missed days is almost never contiguous: any day the
  // reader did manage to read sits inside it and splits it in two. Keying on
  // the block means the offer is always "read this unbroken run", which is
  // both answerable in one go and safe to re-anchor onto (a block's first day
  // cannot swallow a day the reader actually read).
  //
  // Under a chapter ledger the offer is the most recent owed CHAPTER, not the
  // most recent calendar day with a hole in it: an ahead-of-plan reader owes
  // 馬太 25 on 12-01 and nothing else, and offering them 馬可 3 (a later day)
  // would orphan 12-01 exactly like the date ledger did. The offered block is
  // therefore re-cut to start at the latest elapsed plan day that still owes
  // an unclaimed chapter; the days before it stay counted in behindDays /
  // totalBehindDays and are visible through missedAllRefs. A date-ledger call
  // (no completedRefs) has no per-chapter notion of owed, so its block choice
  // is untouched — full backwards compatibility.
  // ── Chapter-ledger offer: the EARLIEST still-open gap block ──────────────
  // Under a chapter ledger the calendar-block priority below is wrong for an
  // ahead-of-plan reader: their newest calendar block (12-04) may owe nothing
  // at all, while an earlier day (12-01) holds seven chapters that were never
  // written anywhere. Offering the recent block and hiding the orphan behind a
  // count reproduces the original bug. So when the ledger disagrees with the
  // date ledger about WHICH days are gaps — i.e. some elapsed day was closed by
  // the ledger although its own date carried sessions — the offer becomes the
  // EARLIEST block that still owes chapters, and every later owed chapter is
  // appended so the queue lands the reader back on today. Earlier owed days
  // stay counted in totalBehindDays and remain reachable through missedAllRefs.
  // A date-ledger call (no completedRefs, or an empty one) never enters here —
  // full backwards compatibility with every existing caller and test.
  if (ledger !== null && staleClosedDays.size > 0) {
    const owedRefs = groupRefsByBook(
      missed.flatMap((m) => m.refs).filter((r) => !ledger.has(r)),
    )
    // behindDays stays the number of calendar days that owe chapters — the same
    // unit the date ledger reports — so kind selection (catch_up vs reanchor)
    // cannot shift just because a ledger was supplied. firstGap is the earliest
    // owed day, which is where an ahead-of-plan reader actually has to restart;
    // lastGap stays the most recent owed day so 「由最近嘅斷位接返」 still means
    // what it says. A date-ledger call never enters here.
    const owedDates = missed.filter(
      (m) => m.refs.length > 0 && m.refs.some((r) => !ledger.has(r)),
    )
    if (owedRefs.length > 0 && owedDates.length > 0) {
      const firstOwed = owedDates[0]
      return {
        kind: 'catch_up',
        behindDays: firstBlockDays(owedDates),
        // The OFFER is the earliest owed day: an ahead-of-plan reader has to
        // restart there, and offering a later block instead would skip the
        // orphaned chapters exactly like the date ledger did. The other owed
        // days stay reachable through missedAllRefs.
        missedRefs: groupRefsByBook(
          firstOwed.refs.filter((r) => !ledger.has(r)),
        ),
        firstGap: {
          firstDate: firstOwed.date,
          lastDate: firstOwed.date,
          days: 1,
          refs: groupRefsByBook(firstOwed.refs.filter((r) => !ledger.has(r))),
        },
        totalBehindDays: behindDays,
        missedAllRefs: [...owedRefs],
        today: planForDate(today),
        todayCompleted: done.has(today),
        owedDays,
      }
    }
  }

  if (lastGap.days <= CATCHUP_MAX_DAYS) {
    // The queue must never contain a chapter the reader already read. Under
    // the chapter ledger, today's own chapters are subtracted from the block:
    // an ahead-of-plan reader who booked today's lesson against yesterday
    // would otherwise be asked to re-read it — exactly what the card promises
    // not to do. A normal reader's today chapters are absent from the ledger
    // and stay queued, so 「missed days + today」 is unchanged for them.
    const blockRefs = ledger
      ? lastGap.refs.filter((r) => !ledger.has(r))
      : [...lastGap.refs]
    return {
      kind: 'catch_up',
      behindDays: lastGap.days,
      missedRefs: blockRefs,
      firstGap: {
        firstDate: lastGap.firstDate,
        lastDate: lastGap.lastDate,
        days: lastGap.days,
        refs: [...blockRefs],
      },
      totalBehindDays: behindDays,
      today: planForDate(today),
      todayCompleted: done.has(today),
      owedDays,
    }
  }

  if (behindDays <= CATCHUP_MAX_DAYS) {
    return { kind: 'small', behindDays, missedRefs, firstGap, owedDays }
  }

  return {
    kind: 'reanchor',
    behindDays,
    missedRefs,
    firstGap,
    lastGap,
    multipleGaps: blocks.length > 1,
  }
}

/** "馬太福音 1" → "馬太 1", for compact plan summaries. */
export function shortRef(ref: string): string {
  const parts = ref.trim().split(/\s+/)
  const book = parts[0] ?? ''
  const chapter = (parts[1] ?? '').replace(/:\d+$/, '')
  // 和合本 book names end in 記/福音/書/etc; trim those so 「馬太福音」
  // renders as 「馬太」. Fall back to the full name if nothing is left.
  const short = book.replace(/(福音|記|書|篇|歌|詩|箴|道|錄|傳|志|考)$/u, '')
  return chapter ? `${short || book} ${chapter}` : short || book
}

/**
 * Compute the start position for a plan re-anchored on `anchorDate`.
 *
 * For the parallel ('2-5') reading order both testaments advance together, so
 * the anchor day's refs are the SAME single position and we simply return its
 * first chapter. For the sequential orders ('nt_then_ot' / 'ot_then_nt') the
 * active testament on that day depends on whether the primary is already
 * finished, so the day's refs can span BOTH testaments — in that case the plan
 * is mid-flight and re-anchoring is not a simple matter of "one book, one
 * chapter"; we return the first ref and let the caller's start position keep
 * the sequential offset, which the plan generator already honours.
 *
 * @param enrollment the CURRENT enrollment (its start position is ignored)
 * @param books     canonical book list
 * @param anchorDate the day the reader chose to restart from
 * @returns the book index + chapter to start from, or null if unresolvable
 */
export function anchorPositionFor(
  enrollment: EnrollmentLite,
  books: BookMeta[],
  anchorDate: string,
): AnchorPositions | null {
  if (books.length === 0) return null

  // The plan as it stands today, keyed by date — the anchor day must be one
  // it actually scheduled, otherwise there is nothing to restart from.
  // horizonForPlan (via planForReadingDay) so an anchor on a late plan day —
  // e.g. a sequential OT-then-NT plan's first NT day at plan day #930 — is
  // still inside the lookup. The old fixed 400-day horizon returned null for
  // every such day, so 「由斷位接返」 silently did nothing for long-horizon
  // plans.
  const current = planForReadingDay(enrollment, books, anchorDate)
  const refs = current.get(anchorDate) ?? []
  if (refs.length === 0) return null

  const parse = (ref: string) => {
    const m = ref.match(/^(.+?)\s+(\d+)$/)
    if (!m) return null
    const book = books.find((b) => b.name === m[1])
    const chapter = Number(m[2])
    if (!book || !Number.isFinite(chapter) || chapter < 1) return null
    return { book_index: book.index, chapter }
  }

  // A parallel plan's day holds chapters from BOTH testaments, and which
  // chapter of each matters. Taking refs[0] — the NT chapter — reset the plan
  // to the NT start while leaving OT wherever it was, so choosing the most
  // recent gap silently served the earliest one instead: the day read 馬太 8,
  // 創 22-24 and the restart began at 馬太 1, 創 1.
  //
  // So resolve each testament's position from that day's own chapters, and
  // reset both. A testament absent from the day keeps its current start.
  const order = enrollment.reading_order ?? null
  if (/^\d+-\d+$/.test(order ?? '')) {
    let nt: AnchorPosition | null = null
    let ot: AnchorPosition | null = null
    for (const ref of refs) {
      const p = parse(ref)
      if (!p) continue
      if (p.book_index >= NT_FIRST_BOOK_INDEX) {
        if (!nt) nt = p
      } else if (!ot) ot = p
    }
    if (!nt && !ot) return null
    return {
      primary: nt ?? ot!,
      secondary: nt ? ot : null,
      testament: nt ? 'nt' : 'ot',
    }
  }

  // Single-testament or sequential order: the day is read in one run, so its
  // FIRST chapter is the restart point.
  const first = parse(refs[0])
  if (!first) return null
  return {
    primary: first,
    secondary: null,
    testament: first.book_index >= NT_FIRST_BOOK_INDEX ? 'nt' : 'ot',
  }
}

/**
 * "創世 1-3" for one book, every run listed when the span crosses books.
 *
 * A span is grouped per book, not just first-to-last, so a queue like
 * 創世 1-3, 馬太 1, 創世 4-6, 馬太 2 doesn't print 「創世 1 – 馬太 2」 with the
 * middle chapters silently missing. Grouping also keeps the label honest about
 * how many books the reader actually has open.
 *
 * With three or more runs the old code printed only 「first run – last run」,
 * which hid every middle book: a cross-book New Testament backlog rendered as
 * 「創世 1-3 – 啟示 22」 and the reader never saw 馬太 at all. Every run is now
 * listed, separated by 、.
 */
export function describeRefSpan(refs: string[]): string {
  if (refs.length === 0) return '—'
  const ordered = groupRefsByBook(refs)

  const runs: { book: string; from: number; to: number }[] = []
  for (const ref of ordered) {
    const m = ref.match(/^(.+?)\s+(\d+)$/)
    if (!m) continue
    const book = m[1]
    const ch = Number(m[2])
    const last = runs[runs.length - 1]
    if (last && last.book === book && ch === last.to + 1) last.to = ch
    else runs.push({ book, from: ch, to: ch })
  }
  if (runs.length === 0) return shortRef(refs[0])

  const parts = runs.map((r) => {
    const from = shortRef(`${r.book} ${r.from}`)
    return r.from === r.to ? from : `${from.split(' ')[0]} ${r.from}-${r.to}`
  })
  if (parts.length === 1) return parts[0]
  if (parts.length === 2) return `${parts[0]} – ${parts[1]}`
  // Three or more: list every run so no book in the middle goes unseen.
  return parts.join('、')
}
