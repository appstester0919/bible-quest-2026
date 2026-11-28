#!/usr/bin/env python3
"""Regenerate ONE scripture chapter's mp3 into THIS worktree.

Why a separate script
---------------------
`tools/generate_tts_v2.py` writes to an absolute BASE_DIR (the main repo) and
drives the whole 1189-chapter corpus from the progress log. For a text fix that
touches exactly one verse, that is the wrong blast radius: it would regenerate
into the main checkout and skip the chapter because 創:45 is already in
`.tts_gen_log.json`.

So: read the text from THIS worktree's `public/bible-data.json`, synthesise
with the SAME calibration the corpus uses (edge-tts zh-HK, odd chapter = female
HiuGaaiNeural / even = male WanLungNeural, `tts_text()` substitution, silent
truncation guard), and write to THIS worktree's `public/audio/`.

Reuses `generate_tts_v2` helpers (voice choice, duration floor, retry) so the
regenerated file is byte-comparable in character to the committed corpus.

Usage
-----
    python3 tools/regen_one_chapter.py 創 45
    python3 tools/regen_one_chapter.py 創 45 --verify-only
"""
import argparse
import asyncio
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))


def force_ipv4() -> None:
    """Force IPv4 for Edge TTS without touching /etc/hosts.

    `tools/edge_tts_ipv4.py` pins the A record in /etc/hosts, but that needs
    root and this WSL user has no passwordless sudo. The same fix can be done
    inside the process: resolve the host, keep only AF_INET answers, and make
    every later getaddrinfo call return one of them.

    Without this, DNS resolves speech.platform.bing.com to IPv6 first and WSL2's
    IPv6 path cannot carry the WebSocket upgrade → WSServerHandshakeError 403
    while the service itself is healthy.
    """
    import socket

    real_getaddrinfo = socket.getaddrinfo
    pinned: list[tuple] = []

    def getaddrinfo(host, port, family=0, type=0, proto=0, flags=0):
        if host == "speech.platform.bing.com":
            if not pinned:
                try:
                    infos = real_getaddrinfo(host, port, socket.AF_INET, socket.SOCK_STREAM)
                    pinned.extend((i[4],) for i in infos)
                except socket.gaierror:
                    pinned.clear()
            if pinned:
                return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", a) for (a,) in pinned]
        return real_getaddrinfo(host, port, family, type, proto, flags)

    socket.getaddrinfo = getaddrinfo

from generate_tts_v2 import (  # noqa: E402
    VOICE_FEMALE, VOICE_MALE, _save_and_verify, tts_text,
)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("book", help="book abbreviation, e.g. 創")
    ap.add_argument("chapter", type=int)
    ap.add_argument("--verify-only", action="store_true",
                    help="report the source text and target path, synthesise nothing")
    args = ap.parse_args()

    force_ipv4()

    data = json.loads((ROOT / "public" / "bible-data.json").read_text(encoding="utf-8"))
    verses = data["data"][args.book][str(args.chapter)]
    text = "".join(v[1] for v in verses)
    tts = tts_text(text)

    voice = VOICE_FEMALE if args.chapter % 2 == 1 else VOICE_MALE
    out = ROOT / "public" / "audio" / args.book / f"{args.book}{args.chapter}.mp3"

    print(f"book={args.book} chapter={args.chapter} voice={voice}")
    print(f"verses={len(verses)} chars={len(text)}")
    print(f"source text contains 還有五年: {'還有五年' in text}")
    print(f"source text contains 還在五年: {'還在五年' in text}")
    print(f"tts_text() changed the text: {tts != text}")
    print(f"output: {out}")
    if args.verify_only:
        return 0

    out.parent.mkdir(parents=True, exist_ok=True)

    async def run() -> int:
        ok, duration, size = await _save_and_verify(tts, voice, str(out))
        print(f"ok={ok} duration={duration:.1f}s size={size} bytes")
        if not ok:
            print("FAILED: silent-truncation guard rejected the file")
            return 1
        return 0

    return asyncio.run(run())


if __name__ == "__main__":
    raise SystemExit(main())
