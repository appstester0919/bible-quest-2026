/**
 * The Supabase columns the app actually uses from two hot tables.
 *
 * Why these exist (2026-12-11): both `user_plan_enrollments` and
 * `reading_sessions` were queried with `.select('*')`. For a reader with
 * 2,266 reading sessions that is ~655 KB per paged scan instead of ~206 KB,
 * across three paged requests - on every page load.
 *
 * The catch: `reading_sessions` and `user_plan_enrollments` do NOT have the
 * same shape, and the plan functions need fields the pages' local interfaces
 * never declared:
 *
 *   - `planForReadingDay()` / `planRefDates()` / `todayRequiredRefs()` read
 *     `EnrollmentLite`: scope, chapters_per_day, reading_order, started_at,
 *     start_book_index, start_chapter, nt_start_book_index,
 *     ot_start_book_index, nt_start_chapter, ot_start_chapter. Narrowing the
 *     query to only the fields a page's own interface declared would
 *     SILENTLY reset every plan to the 創世記 / 馬太福音 defaults.
 *   - `user_plan_enrollments` has no `created_at` column (verified against the
 *     live PostgREST schema: `column user_plan_enrollments.created_at does not
 *     exist`); `reading_sessions` has no `book_zh`/`chapter` requirement, but
 *     it DOES have `chapter_ref`, which `docs/schema.sql` omits.
 *
 * Verified column lists (live PostgREST probe, control group with a bogus
 * column confirmed the probe reports "does not exist" correctly):
 *
 *   user_plan_enrollments: id, user_id, scope, reading_order, total_days,
 *     chapters_per_day, start_book_index, start_chapter, nt_start_book_index,
 *     ot_start_book_index, nt_start_chapter, ot_start_chapter, status,
 *     started_at, updated_at
 *
 *   reading_sessions: id, user_id, enrollment_id, chapter_ref, book_zh,
 *     chapter, day_number, completed_at, date_local, xp_earned, duration_sec
 *
 * Only the four session columns below are read by the app (date_local for the
 * streak/calendar ledger, chapter_ref for the "today" row, id +
 * enrollment_id for identity).
 */

/** Columns of user_plan_enrollments the app reads. */
export const ENROLLMENT_COLUMNS =
  'id, user_id, scope, chapters_per_day, total_days, status, started_at, ' +
  'reading_order, start_book_index, start_chapter, nt_start_book_index, ' +
  'ot_start_book_index, nt_start_chapter, ot_start_chapter'

/** Columns of reading_sessions the app reads. */
export const READING_SESSION_COLUMNS =
  'id, enrollment_id, chapter_ref, date_local'
