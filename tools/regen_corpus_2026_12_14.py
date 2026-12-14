#!/usr/bin/env python3
"""Regenerate the TTS MP3s for the chapters whose TEXT changed audibly in the
2026-12-14 corpus correction round.

Audible changes only. 「約但 -> 約旦」 is a homophone in Cantonese
(但 daan6 / 旦 daan6), so those chapters keep their existing audio.
「這個兩人 -> 這兩個人」 IS audible (個 go3 / 人 jan4), so 可3 is included.

Reuses the project's verified regen path (regen_tts_affected_chapters.py):
TTS_CHAR_MAP substitutions + voice parity + duration verification +
split-regen fallback for long chapters.
"""
import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, '/mnt/d/AI/BibleQuest2026/tools')
from regen_tts_affected_chapters import regenerate_one  # noqa: E402

BIBLE_DATA = '/mnt/d/AI/BibleQuest2026/public/bible-data.json'

# (book, chapter) pairs whose text changed audibly.
TARGETS = [
    ('可', 3),    # 3:17 「這個兩人」->「這兩個人」, 3:27 「家。。」->「家。」
    ('創', 40),   # 40:7 他們->你們, 40:12 他->你
    ('創', 41),   # 41:10 府佈->府內
    ('代上', 21),  # v31 removed (was 和合本 22:1)
    ('代上', 22),  # v1 added, renumbered to 19 verses
    ('代下', 1),   # 1:17 七百->六百舍客勒
]


async def main():
    with open(BIBLE_DATA, encoding='utf-8') as f:
        data = json.load(f)
    bible = data['data']

    ok, fail = 0, 0
    for abbr, chapter in TARGETS:
        verses = bible[abbr].get(str(chapter))
        if not verses:
            print(f'{abbr} {chapter}: NO VERSES — FAIL')
            fail += 1
            continue
        res = await regenerate_one(abbr, chapter, verses)
        if res['status'] in ('ok', 'ok-split'):
            print(f"{abbr} {chapter}: {res['status']} {res['size']:,}B "
                  f"{res['duration']:.1f}s voice={res['voice']}")
            ok += 1
        else:
            print(f"{abbr} {chapter}: FAIL {res.get('error')}")
            fail += 1
        await asyncio.sleep(2)

    print(f'\nDone: {ok} ok, {fail} failed')
    return 1 if fail else 0


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
