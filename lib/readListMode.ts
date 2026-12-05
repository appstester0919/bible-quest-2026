import type { BookMeta } from './bible/lookup'

/**
 * One chapter of a reading queue.
 */
export interface QueueChapter {
  book: BookMeta
  chapter: number
}

/**
 * A manual picker selection: start half + end half (end half is null in
 * single-chapter mode).
 */
export interface PickerSelection {
  startBook: BookMeta | null
  startChapter: number | null
  endBook: BookMeta | null
  endChapter: number | null
}

/**
 * Parse a flat list of 「書名 章號」 refs into a chapter queue — one entry
 * per ref, in the order given.
 *
 * This is the read page's URL contract: `?refs=創 1,創 2,馬太 3` is an
 * EXPLICIT list of chapters, not a range. A parallel plan's day spans two
 * testaments and is generally non-contiguous, so first-ref → last-ref
 * expansion silently loads chapters the plan never scheduled.
 *
 * Refs whose book is unknown are skipped (a stale URL must not crash the
 * queue); a ref with an unparseable chapter falls back to chapter 1.
 */
export function parseRefQueue(
  refs: string[],
  books: BookMeta[],
): QueueChapter[] {
  const queue: QueueChapter[] = []
  for (const ref of refs) {
    const parts = ref.trim().split(/\s+/)
    const book = books.find((b) => b.name === parts[0])
    if (!book) continue
    const chapter =
      parseInt((parts[1] || '1').replace(/:\d+$/, ''), 10) || 1
    queue.push({ book, chapter })
  }
  return queue
}

/**
 * The first and last chapter of a ref list — the endpoints the read page
 * writes into its picker when it auto-loads a URL list.
 */
export function refListEndpoints(
  refs: string[],
  books: BookMeta[],
): { first: QueueChapter; last: QueueChapter } | null {
  const queue = parseRefQueue(refs, books)
  if (queue.length === 0) return null
  return { first: queue[0], last: queue[queue.length - 1] }
}

/**
 * Is the page in 「explicit chapter list」 mode?
 *
 * True only when ALL of these hold:
 *  - a URL ref list was supplied (the dashboard's catch-up href);
 *  - the reader has NOT touched the manual picker;
 *  - the picker still holds exactly the list's own first/last chapter.
 *
 * The last condition matters: the moment the reader changes the selection —
 * including toggling range mode OFF, which clears the end half — the page
 * must fall back to normal range behaviour. Without it, 「顯示經文」 becomes
 * a no-op and a reader who arrived from the catch-up link could not read
 * anything else on that page.
 */
export function isListModeActive(
  refs: string[] | null,
  books: BookMeta[],
  selection: PickerSelection,
  manualSelection: boolean,
): boolean {
  if (!refs || refs.length === 0) return false
  if (manualSelection) return false
  const endpoints = refListEndpoints(refs, books)
  if (!endpoints) return false
  const { startBook, startChapter, endBook, endChapter } = selection
  if (!startBook || !startChapter || !endBook || !endChapter) return false
  return (
    startBook.abbr === endpoints.first.book.abbr &&
    startChapter === endpoints.first.chapter &&
    endBook.abbr === endpoints.last.book.abbr &&
    endChapter === endpoints.last.chapter
  )
}
