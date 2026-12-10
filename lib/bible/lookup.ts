/**
 * Bible data lookup utilities.
 *
 * The corpus is served as a tiny index plus one file per chapter:
 *   /bible-index.json              -> { books: [...] }          (~2 KB)
 *   /bible-data/<abbr>/<abbr><ch>.json -> { c, v }        (~3.5 KB each)
 * generated from public/bible-data.json by scripts/split-bible-data.mjs.
 *
 * WHY: the old loader pulled the whole 4.2 MB /bible-data.json to render one
 * day (and /dashboard + /calendar pulled all 4.2 MB just to read 66 book
 * records). Splitting cuts a normal read to ~2 KB + a few KB per chapter.
 * See scripts/split-bible-data.mjs for the full rationale.
 */

export interface BookMeta {
  abbr: string // 2-char abbr e.g. "創", "太"
  name: string // full name e.g. "創世記", "馬太福音"
  chapters: number
  /** 0-based index in canonical order (創 = 0) */
  index: number
}

export interface BibleIndex {
  books: BookMeta[]
}

let _bibleCache: BibleIndex | null = null

/** In-memory cache of already-fetched chapters: "abbr/chapter" -> verses. */
const _chapterCache = new Map<string, [number, string][]>()
/** In-flight fetches, so N concurrent callers for the same chapter issue
 *  ONE network request instead of N. */
const _chapterInFlight = new Map<string, Promise<[number, string][]>>()

/**
 * Load the book index only. This is all the client needs for the book
 * selector, the plan generator and the dashboard/calendar book grids.
 *
 * The old signature returned `{ books, data }` where `data` held the whole
 * corpus; `data` is now always empty. Callers that used `bible.data` should
 * use getChapter() instead.
 */
export async function loadBible(): Promise<{
  books: BookMeta[]
  /** @deprecated always empty — use getChapter() for verse text. */
  data: Record<string, Record<string, [number, string][]>>
}> {
  if (_bibleCache) {
    return { books: _bibleCache.books, data: {} }
  }
  const res = await fetch('/bible-index.json')
  if (!res.ok) {
    throw new Error(`bible-index.json fetch failed: ${res.status}`)
  }
  const json = await res.json()
  const books: BookMeta[] = json.books.map(
    (b: { a: string; n: string; c: number }, i: number) => ({
      abbr: b.a,
      name: b.n,
      chapters: b.c,
      index: i,
    }),
  )
  _bibleCache = { books }
  return { books, data: {} }
}

/**
 * Get a single chapter's verses.
 *
 * Fetches /bible-data/<abbr>/<abbr><ch>.json on first use, then serves from
 * an in-memory map. Concurrent calls for the same chapter share one request.
 *
 * @param bookAbbr  2-char abbreviation e.g. "創", "太"
 * @param chapter   1-based chapter number
 * @returns Array of [verseNum, text] tuples
 */
export async function getChapter(
  bookAbbr: string,
  chapter: number,
): Promise<[number, string][]> {
  const key = `${bookAbbr}/${chapter}`
  const cached = _chapterCache.get(key)
  if (cached) return cached

  const pending = _chapterInFlight.get(key)
  if (pending) return pending

  const request = (async () => {
    const res = await fetch(
      `/bible-data/${bookAbbr}/${bookAbbr}${chapter}.json`,
    )
    if (!res.ok) {
      throw new Error(`chapter fetch failed: ${key} (${res.status})`)
    }
    const json = await res.json()
    const verses = json.v as [number, string][]
    _chapterCache.set(key, verses)
    return verses
  })()

  _chapterInFlight.set(key, request)
  try {
    return await request
  } finally {
    _chapterInFlight.delete(key)
  }
}

/**
 * Get all books metadata (synced, for use in components that already loaded bible data).
 */
export function getBooksMeta(bibleJson: {
  books: { a: string; n: string; c: number }[]
}): BookMeta[] {
  return bibleJson.books.map((b, i) => ({
    abbr: b.a,
    name: b.n,
    chapters: b.c,
    index: i,
  }))
}

/**
 * Audio URL for a chapter.
 * Audio files live at /audio/{abbr}/{abbr}{chapter}.mp3
 * e.g. /audio/創/創1.mp3, /audio/太/太1.mp3
 */
export function getAudioUrl(bookAbbr: string, chapter: number): string {
  return `/audio/${bookAbbr}/${bookAbbr}${chapter}.mp3`
}

/**
 * Get the total chapter count for a scope.
 */
export function getTotalChapters(scope: 'nt' | 'ot' | 'nt_ot'): number {
  const counts: Record<string, number> = { nt: 260, ot: 929, nt_ot: 1189 }
  return counts[scope] ?? 1189
}
