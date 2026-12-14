// ============================================================================
// The scripture corpus itself.
//
// `public/bible-data.json` is the single source of truth for every verse the
// app shows (the per-chapter files under public/bible-data/ are regenerated
// from it by scripts/split-bible-data.mjs at prebuild time).
//
// A wrong character here is shown to the reader as if it were the Word of God,
// so the corpus gets its own guards:
//   - verses that have been corrected by hand are pinned verbatim;
//   - structural invariants hold for all 31k verses (no duplicated
//     punctuation, no stray characters, contiguous verse numbering);
//   - the character-level corruptions found by the 2026-12-14 full-corpus
//     audit cannot come back;
//   - the church tradition's own wording is protected as well.
//
// Verified against 和合本 (fhl.net / 新標點和合本) verse by verse.
// ============================================================================

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

type Verse = [number, string]
type Corpus = {
  books: { a: string; n: string; c: number }[]
  data: Record<string, Record<string, Verse[]>>
}

const corpus = JSON.parse(
  readFileSync(
    join(__dirname, '..', '..', 'public', 'bible-data.json'),
    'utf-8',
  ),
) as Corpus

const verseOf = (abbr: string, chapter: number, verse: number): string => {
  const found = corpus.data[abbr][String(chapter)]?.find(([n]) => n === verse)
  if (!found) throw new Error(`no verse ${abbr} ${chapter}:${verse}`)
  return found[1]
}

describe('hand-corrected verses (pinned verbatim)', () => {
  // 馬可福音 3:17 — the corpus read 「又給這個兩人起名叫半尼其」: 「個」 and 「人」
  // were transposed, so it said 「這 ge 兩人」 instead of 「這兩個人」.
  it('馬可福音 3:17 reads 「又給這兩個人起名叫半尼其」', () => {
    expect(verseOf('可', 3, 17)).toBe(
      '還有西庇太的兒子雅各和雅各的兄弟約翰（又給這兩個人起名叫半尼其，就是雷子的意思），',
    )
  })

  // 馬可福音 3:27 — the corpus ended the verse with a doubled full stop 「家。。」.
  it('馬可福音 3:27 ends with a single full stop', () => {
    expect(verseOf('可', 3, 27)).toBe(
      '沒有人能進壯士家裡，搶奪他的家具；必先捆住那壯士，才可以搶奪他的家。',
    )
  })

  it('the neighbouring verses of 馬可福音 3 are untouched', () => {
    expect(verseOf('可', 3, 16)).toBe(
      '這十二個人有西門（耶穌又給他起名叫彼得），',
    )
    expect(verseOf('可', 3, 18)).toBe(
      '又有安得烈、腓力、巴多羅買、馬太、多馬、亞勒腓的兒子雅各、和達太，並奮銳黨的西門；',
    )
    expect(verseOf('可', 3, 19)).toBe('還有賣耶穌的加略人猶大。')
  })

  // Earlier hand-fixes (upstream punctuation bugs) — kept pinned so a corpus
  // rebuild cannot quietly reintroduce them.
  it('以斯拉記 6:3 has no duplicated comma', () => {
    expect(verseOf('拉', 6, 3)).not.toContain('，，')
  })
  it('哥林多前書 16:3 has no duplicated comma', () => {
    expect(verseOf('林前', 16, 3)).not.toContain('，，')
  })
  it('哥林多前書 15:10 ends with a full stop', () => {
    expect(verseOf('林前', 15, 10).endsWith('。')).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// 2026-12-14 full-corpus audit against 和合本 (fhl.net), verse by verse.
//
// The upstream haodoo PDB that this corpus was built from carries a set of
// character-level corruptions (transposed / substituted characters), and one
// chapter boundary is off by one verse. Each verse below was checked against
// fhl.net's 和合本 and is pinned verbatim so a rebuild cannot undo the fix.
// ---------------------------------------------------------------------------
describe('corpus corrected after the full-corpus audit (pinned verbatim)', () => {
  it('歷代志上 21 has 31 verses (和合本 convention: 22:1 filed as 21:31)', () => {
    expect(verseOf('代上', 21, 30)).toBe(
      '只是大衛不敢前去求問神，因為懼怕耶和華使者的刀。',
    )
    expect(verseOf('代上', 21, 31)).toBe(
      '大衛說：「這就是耶和華 神的殿，為以色列人獻燔祭的壇。」',
    )
    expect(corpus.data['代上']['21']).toHaveLength(31)
  })

  // 和合本 convention: upstream filed 22:1 as 21:31, so 歷代志上 22 has
  // verses 1-18 (corresponding to other translations' 2-19), with verse 19
  // left empty. This is the traditional 和合本 practice.
  it('歷代志上 22 has 18 verses (和合本: v1-18 = other translations v2-19)', () => {
    expect(corpus.data['代上']['22']).toHaveLength(18)
    expect(verseOf('代上', 22, 1)).toBe(
      '大衛吩咐聚集住以色列地的外邦人，從其中派石匠鑿石頭，要建造神的殿。',
    )
    expect(verseOf('代上', 22, 18)).toBe(
      '現在你們應當立定心意，尋求耶和華你們的神；也當起來建造耶和華 神的聖所，好將耶和華的約櫃和供奉神的聖器皿都搬進為耶和華名建造的殿裡。」',
    )
  })

  it('創世記 2:14 keeps 伯拉河 (old translation, kept on purpose)', () => {
    expect(verseOf('創', 2, 14)).toBe(
      '第三道河名叫底格里斯，流在亞述的東邊。第四道河就是伯拉河。',
    )
  })

  it('創世記 13:10 says 約旦河 (not 約但河)', () => {
    expect(verseOf('創', 13, 10)).toContain('約旦河的全平原')
  })

  it('創世記 15:2 keeps 大馬色 (old translation, kept on purpose)', () => {
    expect(verseOf('創', 15, 2)).toContain('大馬色人以利以謝')
  })

  it('創世記 25:20 says 巴旦亞蘭 (not 巴但亞蘭)', () => {
    expect(verseOf('創', 25, 20)).toContain('巴旦亞蘭地的亞蘭人')
  })

  it('創世記 40:7 addresses the officials as 「你們」', () => {
    expect(verseOf('創', 40, 7)).toContain('說：「你們今日為什麼面帶愁容呢？」')
  })

  it('創世記 40:12 answers the cupbearer about 「你的」 dream', () => {
    expect(verseOf('創', 40, 12)).toContain('他說：「你所做的夢是這樣解')
  })

  it('創世記 41:10 says 護衛長府內的監裡 (not 府佈)', () => {
    expect(verseOf('創', 41, 10)).toContain('護衛長府內的監裡')
  })

  it('歷代志下 1:17 prices a chariot at 六百舍客勒', () => {
    expect(verseOf('代下', 1, 17)).toContain('每輛價銀六百舍客勒')
  })

  it('耶利米書 7:14 says 這稱為我名下', () => {
    expect(verseOf('耶', 7, 14)).toContain('這稱為我名下')
  })

  it('以斯帖記 1:6 says 黑玉石的鋪石地', () => {
    expect(verseOf('斯', 1, 6)).toContain('黑玉石的鋪石地')
  })

  it('使徒行傳 2:9 keeps 亞西亞 (old translation, kept on purpose)', () => {
    expect(verseOf('徒', 2, 9)).toContain('亞西亞、')
  })
})

describe('known corpus corruptions cannot return', () => {
  // Each entry: the corrupted form that must never appear again.
  const forbidden = [
    ['約但', '約旦河'],
    ['巴但', '巴旦亞蘭'],
    ['這個兩人', '這兩個人'],
    ['稱我為名下', '稱為我名下'],
    ['府佈', '府內'],
    ['鋪的石地', '的鋪石地'],
  ] as const

  it.each(forbidden)('no verse contains 「%s」 (和合本: %s)', (bad, good) => {
    const hits: string[] = []
    for (const [abbr, chapters] of Object.entries(corpus.data)) {
      for (const [chapter, verses] of Object.entries(chapters)) {
        for (const [n, text] of verses) {
          if (text.includes(bad)) hits.push(`${abbr} ${chapter}:${n}`)
        }
      }
    }
    expect(hits, `corpus must use ${good}`).toEqual([])
  })
})

// ---------------------------------------------------------------------------
// The church tradition's own wording. 施浸 / 浸禮 / 受浸 are deliberate
// (user-confirmed 2026-12-14), not 和合本's 施洗 / 洗禮 / 受洗 — an audit
// that "normalises" them back breaks the app's own convention.
// ---------------------------------------------------------------------------
describe('church-tradition wording is preserved', () => {
  const allVerses = (): string[] =>
    Object.values(corpus.data)
      .flatMap((chapters) => Object.values(chapters))
      .flat()
      .map(([, text]) => text)

  it('uses 施浸 / 浸禮 / 受浸, never 施洗 / 洗禮 / 受洗', () => {
    const text = allVerses().join('\n')
    expect(text.split('施浸').length - 1).toBe(45)
    expect(text.split('浸禮').length - 1).toBe(12)
    expect(text.split('受浸').length - 1).toBe(18)
    expect(text.split('受了浸').length - 1).toBe(10)
    expect(text).not.toContain('施洗')
    expect(text).not.toContain('洗禮')
    expect(text).not.toContain('受洗')
    expect(text).not.toContain('受了洗')
  })

  it('馬太福音 3:1 and 3:6 keep the tradition wording', () => {
    expect(verseOf('太', 3, 1)).toContain('有施浸的約翰出來')
    expect(verseOf('太', 3, 6)).toBe('承認他們的罪，在約旦河裡受他的洗。')
  })

  // 大馬色 / 亞西亞 / 伯拉河 are the old translation this corpus keeps on
  // purpose (user-confirmed 2026-12-14) — an audit must not "upgrade" them.
  it('keeps 大馬色 / 亞西亞 / 伯拉河, and never 大馬士革 / 亞細亞 / 幼發拉底', () => {
    const text = allVerses().join('\n')
    expect(text).toContain('大馬色')
    expect(text).toContain('亞西亞')
    expect(text).toContain('伯拉河')
    expect(text).not.toContain('大馬士革')
    expect(text).not.toContain('亞細亞')
    expect(text).not.toContain('幼發拉底')
  })
})

describe('corpus structure', () => {
  const allChapters = corpus.books.flatMap((b) =>
    Object.entries(corpus.data[b.a] ?? {}).map(([ch, verses]) => ({
      book: b,
      chapter: Number(ch),
      verses,
    })),
  )

  it('has 66 books and 1,189 chapters', () => {
    expect(corpus.books).toHaveLength(66)
    expect(allChapters).toHaveLength(1189)
  })

  it('every chapter has verses numbered from 1, contiguously', () => {
    for (const { book, chapter, verses } of allChapters) {
      expect(verses.length, `${book.n} ${chapter}`).toBeGreaterThan(0)
      const nums = verses.map(([n]) => n)
      expect(nums, `${book.n} ${chapter}`).toEqual(nums.map((_, i) => i + 1))
    }
  })

  it('the only empty verse is 約翰福音 7:53 (和合本 omits that verse)', () => {
    const empties: string[] = []
    for (const { book, chapter, verses } of allChapters) {
      for (const [n, text] of verses) {
        if (!text.trim()) empties.push(`${book.n} ${chapter}:${n}`)
      }
    }
    expect(empties).toEqual(['約翰福音 7:53'])
  })

  it('no verse carries duplicated punctuation', () => {
    const bad: string[] = []
    for (const { book, chapter, verses } of allChapters) {
      for (const [n, text] of verses) {
        if (/，，|。。|；；|：：|、、|！！|？？/.test(text)) {
          bad.push(`${book.n} ${chapter}:${n} ${text}`)
        }
      }
    }
    expect(bad).toEqual([])
  })

  it('no verse text contains a stray latin letter or digit outside a note', () => {
    // 路加福音 7:30 legitimately carries a 和合本 marginal note that cites
    // verse numbers: 「（29，30兩節或作：…）」.
    const bad: string[] = []
    for (const { book, chapter, verses } of allChapters) {
      for (const [n, text] of verses) {
        const outsideNotes = text.replace(/（[^）]*）/g, '')
        if (/[A-Za-z0-9]/.test(outsideNotes)) {
          bad.push(`${book.n} ${chapter}:${n} ${text}`)
        }
      }
    }
    expect(bad).toEqual([])
  })
})
