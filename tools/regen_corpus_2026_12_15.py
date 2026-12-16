#!/usr/bin/env python3
"""Regenerate the TTS MP3 for 可 9 — 2026-12-16 round.

可 9:29 parenthetical note corrected:
  「或作：不能趕出他去來」 -> 「或譯：不能趕他出來」
User ruled that the audio MUST be regenerated because the content differs.

Reuses the project's verified regen path (regen_tts_affected_chapters.py):
TTS_CHAR_MAP substitutions + voice parity + duration verification +
split-regen fallback for long chapters.
"""
import asyncio
import json
import sys

sys.path.insert(0, '/mnt/d/AI/BibleQuest2026/tools')
from regen_tts_affected_chapters import regenerate_one  # noqa: E402

BIBLE_DATA = '/mnt/d/AI/BibleQuest2026/public/bible-data.json'

TARGETS = [
    ('可', 9),   # 9:29 「或作：不能趕出他去來」->「或譯：不能趕他出來」
    ('出', 32),  # 32:32 「罪，……不然」->「罪……不然」 (comma removed)
    ('歌', 2),   # 2:7 「或作…等他自發」->「或譯…等它自發」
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
