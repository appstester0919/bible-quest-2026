import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import { getBooksMeta, type BookMeta } from '../bible/lookup'
import {
  isListModeActive,
  parseRefQueue,
  refListEndpoints,
} from '../readListMode'

const bibleData = JSON.parse(
  fs.readFileSync('/mnt/d/AI/BibleQuest2026/public/bible-data.json', 'utf8'),
)
const BOOKS: BookMeta[] = getBooksMeta(bibleData as never)

const byName = (n: string) => BOOKS.find((b) => b.name === n)!

describe('parseRefQueue — the URL refs contract', () => {
  it('produces one chapter per ref, in the order given', () => {
    const refs = ['馬太福音 25', '馬太福音 26', '出埃及記 11', '馬可福音 3']
    const queue = parseRefQueue(refs, BOOKS)
    expect(queue.map((q) => `${q.book.name} ${q.chapter}`)).toEqual(refs)
  })

  it('does NOT expand a multi-book list into the books in between', () => {
    // 馬太福音 25 → 出埃及記 11 spans from NT book 39 back to OT book 1.
    // A range expansion would drag in every OT chapter in between.
    const refs = ['馬太福音 25', '出埃及記 11']
    const queue = parseRefQueue(refs, BOOKS)
    expect(queue).toHaveLength(2)
    expect(queue[0].book.name).toBe('馬太福音')
    expect(queue[1].book.name).toBe('出埃及記')
  })

  it('skips a ref whose book is unknown (stale URL must not crash)', () => {
    const queue = parseRefQueue(['不存在的書 1', '馬太福音 3'], BOOKS)
    expect(queue).toHaveLength(1)
    expect(queue[0].book.name).toBe('馬太福音')
  })

  it('falls back to chapter 1 for an unparseable chapter part', () => {
    const queue = parseRefQueue(['馬太福音'], BOOKS)
    expect(queue[0].chapter).toBe(1)
  })

  it('handles a colon suffix (創 1:3)', () => {
    const queue = parseRefQueue(['創世記 1:3'], BOOKS)
    expect(queue[0].chapter).toBe(1)
  })
})

describe('refListEndpoints', () => {
  it('is the first and last chapter of the list', () => {
    const ep = refListEndpoints(['馬太福音 25', '出埃及記 11', '馬可福音 3'], BOOKS)
    expect(ep!.first.book.name).toBe('馬太福音')
    expect(ep!.first.chapter).toBe(25)
    expect(ep!.last.book.name).toBe('馬可福音')
    expect(ep!.last.chapter).toBe(3)
  })

  it('is null for an empty list', () => {
    expect(refListEndpoints([], BOOKS)).toBeNull()
  })
})

describe('isListModeActive — list mode must never disable the manual picker', () => {
  const refs = ['馬太福音 25', '出埃及記 11', '馬可福音 3']
  const ep = refListEndpoints(refs, BOOKS)!
  const untouched = {
    startBook: ep.first.book,
    startChapter: ep.first.chapter,
    endBook: ep.last.book,
    endChapter: ep.last.chapter,
  }

  it('is active for an untouched URL list', () => {
    expect(isListModeActive(refs, BOOKS, untouched, false)).toBe(true)
  })

  it('is inactive with no URL refs', () => {
    expect(isListModeActive(null, BOOKS, untouched, false)).toBe(false)
    expect(isListModeActive([], BOOKS, untouched, false)).toBe(false)
  })

  it('is inactive once the reader touches the manual picker', () => {
    expect(isListModeActive(refs, BOOKS, untouched, true)).toBe(false)
  })

  it('is inactive when the picker no longer holds the list endpoints', () => {
    // The reader picked a different start chapter.
    expect(
      isListModeActive(
        refs,
        BOOKS,
        { ...untouched, startChapter: 1 },
        false,
      ),
    ).toBe(false)
    // Toggling range mode OFF clears the end half — the page must fall back
    // to normal behaviour, or 「顯示經文」 becomes a no-op.
    expect(
      isListModeActive(
        refs,
        BOOKS,
        { ...untouched, endBook: null, endChapter: null },
        false,
      ),
    ).toBe(false)
  })

  it('is inactive when the picker holds a different book entirely', () => {
    expect(
      isListModeActive(
        refs,
        BOOKS,
        { ...untouched, startBook: byName('路加福音') },
        false,
      ),
    ).toBe(false)
  })
})
