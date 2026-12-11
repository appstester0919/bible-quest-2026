#!/usr/bin/env python3
"""
聖經 TTS 批量生成腳本 (BibleQuest2026 校對版 v2)
- Edge TTS (zh-HK)
- 男女聲梅花間竹：單數章=女 (HiuGaaiNeural)，雙數章=男 (WanLungNeural)
- 輸入: 校對後 bible-data.json (66 卷含約參)
- 輸出: /mnt/d/AI/BibleQuest2026/public/audio/{abbr}/{abbr}{ch}.mp3
- 斷點續傳: .tts_gen_log.json
- 並發: --workers N 個 worker (預設 8), 全域 rate limit --rate N 次/秒
  (v3: 原本係 1 個 worker + 每章 3 秒延遲, 實測 3 秒延遲佔咗 95% 執行時間)
"""
import asyncio
import edge_tts
import os
import json
import subprocess
import time
import sys
from datetime import datetime
from pathlib import Path
from typing import Optional
# TTS-only homophone substitution for archaic CUV chars (櫺繙鬮捫 → 靈翻鳩悶)
# bible-data.json stays untouched — this only affects the text passed to edge_tts
sys.path.insert(0, str(Path(__file__).parent))
from tts_char_substitutions import tts_text, contains_affected_chars

VOICE_FEMALE = "zh-HK-HiuGaaiNeural"
VOICE_MALE = "zh-HK-WanLungNeural"
BASE_DIR = "/mnt/d/AI/BibleQuest2026/public/audio"
LOG_FILE = "/mnt/d/AI/BibleQuest2026/.tts_gen_log.json"
BIBLE_DATA = "/mnt/d/AI/BibleQuest2026/public/bible-data.json"
DELAY_BETWEEN_BATCHES = 3

# --- v3: parallel driver (2026-12-11) -------------------------------------
# Measured on this machine (2026-12-11, tools/generate_tts_v2.py):
#   - the 3s sleep between chapters was 95% of the wall time of a run
#   - edge-tts synthesises ~1.9x-37x faster than realtime per request
#   - the corpus is 1,189 chapters / 75.7 hours of audio
# A pool of N workers with a global start-rate cap replaces the blanket
# sleep: throughput scales with N, and the sleep disappears entirely.
DEFAULT_WORKERS = 8
DEFAULT_RATE_LIMIT = 6          # new edge-tts connections per second
PROGRESS_SAVE_EVERY = 20        # chapters between .tts_gen_log.json writes


class _RateLimiter:
    """Caps how many edge-tts connections may START per second.

    A semaphore bounds concurrency; this bounds the arrival rate, which is
    what an upstream 429 actually cares about. Requests are spaced evenly
    rather than bursty.
    """

    def __init__(self, rate_per_sec: float):
        self._interval = 1.0 / rate_per_sec if rate_per_sec > 0 else 0.0
        self._next_at = 0.0
        self._lock = asyncio.Lock()

    async def acquire(self) -> None:
        if self._interval <= 0:
            return
        async with self._lock:
            now = time.monotonic()
            wait = self._next_at - now
            if wait > 0:
                await asyncio.sleep(wait)
                now = time.monotonic()
            self._next_at = now + self._interval

# Edge TTS zh-HK speaking rate, MEASURED across all 1,189 committed files
# (tools/verify_scripture_audio.py, 2026-10-08):
#
#   female HiuGaaiNeural  0.297 s/char = 3.37 chars/sec  (odd chapters)
#   male   WanLungNeural  0.214 s/char = 4.67 chars/sec  (even chapters)
#
# The previous comment here claimed ~5.5 and ~4.83 chars/sec. The male figure
# was close; the female voice is 39% SLOWER than documented, and because a
# single conservative constant was used for both, every female chapter was
# expected to be ~60% shorter than it really is. That is why 但以理書 11 — an
# ODD, female chapter — came out at 114.6s for 1,887 characters instead of
# ~560s, and passed the 90% floor: the floor was measuring against a duration
# the female voice could never reach.
#
# The constant is now per-voice, and MIN_DURATION_RATIO is derived rather than
# guessed: the slowest real speech is 0.297 s/char, and a genuine half-length
# truncation lands near 0.45 s/char, so 0.85 tolerance clears all real
# variation while still catching a real cut.
SECONDS_PER_CHAR = {"female": 0.297, "male": 0.214}
MIN_DURATION_RATIO = 0.85
# A single edge-tts stream is capped at ~600 s. Split a chapter into parts
# once its estimated audio exceeds this (40 s of headroom for the estimate's
# own error margin).
EDGE_TTS_MAX_SECONDS = 600
SPLIT_SAFETY_SECONDS = 560
MAX_RETRIES_PER_CHAPTER = 3  # 2 attempts + 1 spare; 但11 was accepted on a bad check

# Back-compat: regen_round11_yan.py imports this name. It is the SLOWER voice,
# which is still the correct conservative choice for a single-constant estimate.
CHARS_PER_SEC_CONSERVATIVE = 1 / SECONDS_PER_CHAR["female"]  # ≈ 3.37


def _probe_duration(path: str) -> float:
    """Probe mp3 duration via ffprobe; returns 0.0 on failure."""
    try:
        r = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration",
             "-of", "default=noprint_wrappers=1:nokey=1", path],
            capture_output=True, text=True, timeout=10,
        )
        return float(r.stdout.strip())
    except Exception:
        return 0.0


async def _save_and_verify(text: str, voice: str, output_path: str) -> tuple[bool, float, int]:
    """Save Edge TTS audio, then verify duration matches expected. Returns (ok, duration, size)."""
    per_char = SECONDS_PER_CHAR["female" if voice == VOICE_FEMALE else "male"]
    # Apply TTS-only homophone substitution so archaic CUV chars are pronounced correctly
    # (櫺繙鬮捫 → 靈翻鳩悶). bible-data.json is unchanged; only the text passed to TTS is modified.
    tts_input = tts_text(text)
    comm = edge_tts.Communicate(tts_input, voice)
    await comm.save(output_path)
    d = _probe_duration(output_path)
    size = os.path.getsize(output_path) if os.path.exists(output_path) else 0
    expected = len(text) * per_char
    ok = d >= expected * MIN_DURATION_RATIO
    return ok, d, size


async def generate_chapter(book_abbr: str, chapter: int, verses: list,
                           sem: Optional[asyncio.Semaphore] = None,
                           limiter: Optional["_RateLimiter"] = None) -> dict:
    """Synthesise one chapter and verify it.

    `sem` and `limiter` are optional, so the historical single-chapter
    callers (tools/regen_round11_yan.py) keep working unchanged.

    v3 changes:
      - audio is written to a temp file and moved into place with
        os.replace(), so an interrupted run can never leave a half-written
        mp3 at the committed path (and a TRUNCATED file is discarded rather
        than left on top of the previous good audio).
      - the ffprobe duration check runs OUTSIDE the semaphore: it is local
        CPU/IO and must not hold a network slot.
    """
    try:
        if isinstance(verses[0], list):
            text = "".join(v[1] for v in verses)
        else:
            text = "".join(verses)

        voice = VOICE_FEMALE if chapter % 2 == 1 else VOICE_MALE
        output_path = os.path.join(BASE_DIR, book_abbr, f"{book_abbr}{chapter}.mp3")
        os.makedirs(os.path.dirname(output_path), exist_ok=True)
        per_char = SECONDS_PER_CHAR["female" if voice == VOICE_FEMALE else "male"]
        expected = len(text) * per_char

        # A single edge-tts stream is capped at ~600 s. Chapters whose
        # estimate exceeds the cap are rendered as several parts and
        # concatenated, so a full-corpus regen can never silently truncate
        # the long tail (the longest chapter is 3,729 chars ~= 1,107 s).
        if expected > SPLIT_SAFETY_SECONDS:
            return await _generate_split_chapter(
                book_abbr, chapter, verses, voice, per_char, output_path,
                sem, limiter,
            )

        # Always overwrite (bible data has been calibrated, audio needs regen)
        # Retry loop: silent truncation protection (book 10 had ~13% missing
        # without raise in edge_tts==7.2.7; verify duration before accepting).
        tmp_path = f"{output_path}.tmp{os.getpid()}"
        ok, duration, size, last_err = await _synth_to_file(
            text, voice, tmp_path, sem, limiter
        )
        if ok:
            os.replace(tmp_path, output_path)
            return {
                "book": book_abbr, "chapter": chapter, "size": size,
                "duration": duration, "voice": voice, "status": "ok",
                "attempts": 1,
            }
        return {
            "book": book_abbr, "chapter": chapter,
            "error": last_err, "status": "fail",
        }
    except Exception as e:
        return {"book": book_abbr, "chapter": chapter, "error": str(e), "status": "fail"}


def _plan_splits(verses: list, per_char: float, budget: float) -> list:
    """Greedily group verses so each group's estimated audio stays under
    `budget` seconds. Verse boundaries are the natural split points."""
    groups: list = []
    cur: list = []
    cur_chars = 0
    for v in verses:
        text = v[1] if isinstance(v, list) else v
        n = len(text)
        if cur and (cur_chars + n) * per_char > budget:
            groups.append(cur)
            cur = []
            cur_chars = 0
        cur.append(v)
        cur_chars += n
    if cur:
        groups.append(cur)
    return groups


async def _synth_to_file(text: str, voice: str, tmp_path: str,
                         sem, limiter) -> tuple:
    """Render `text` into tmp_path with retries and a duration check.

    Returns (ok, duration, size, error). The file is removed on every
    failure, so a truncated or partial render never survives.
    """
    per_char = SECONDS_PER_CHAR["female" if voice == VOICE_FEMALE else "male"]
    expected = len(text) * per_char
    last_err = None
    for attempt in range(MAX_RETRIES_PER_CHAPTER):
        try:
            if limiter is not None:
                await limiter.acquire()
            if sem is not None:
                async with sem:
                    comm = edge_tts.Communicate(tts_text(text), voice)
                    await comm.save(tmp_path)
            else:
                comm = edge_tts.Communicate(tts_text(text), voice)
                await comm.save(tmp_path)
        except Exception as e:
            if os.path.exists(tmp_path):
                os.remove(tmp_path)
            last_err = f"network error: {e}"
            if attempt < MAX_RETRIES_PER_CHAPTER - 1:
                # Brief backoff before retry (avoid rate-limit)
                await asyncio.sleep(2)
            continue

        # Verification runs outside the network slot.
        duration = _probe_duration(tmp_path)
        size = os.path.getsize(tmp_path) if os.path.exists(tmp_path) else 0
        if duration >= expected * MIN_DURATION_RATIO:
            return True, duration, size, None
        # Truncated: throw the bad file away, never leave it in place.
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
        last_err = (
            f"silent truncation: expected ≥{expected * MIN_DURATION_RATIO:.1f}s, "
            f"got {duration:.1f}s ({duration / expected * 100:.0f}%)"
        )
        if attempt < MAX_RETRIES_PER_CHAPTER - 1:
            # Brief backoff before retry (avoid rate-limit)
            await asyncio.sleep(2)
    return False, 0.0, 0, last_err


async def _generate_split_chapter(book_abbr: str, chapter: int, verses: list,
                                  voice: str, per_char: float,
                                  output_path: str, sem, limiter) -> dict:
    """Render a chapter too long for one edge-tts stream as several parts and
    concatenate them with ffmpeg -c copy.

    The parts are joined at verse boundaries, and the concatenated result is
    duration-checked against the full-chapter estimate before it is moved
    into place.
    """
    groups = _plan_splits(verses, per_char, SPLIT_SAFETY_SECONDS)
    if len(groups) < 2:
        return {
            "book": book_abbr, "chapter": chapter, "status": "fail",
            "error": "chapter too long to split at verse boundaries",
        }
    part_paths: list = []
    # Keep the .mp3 extension: ffmpeg infers the muxer from it and refuses
    # a name like "詩119.mp3.tmp1376517" ("Invalid argument").
    tmp_path = f"{output_path}.tmp{os.getpid()}.mp3"
    try:
        for i, g in enumerate(groups):
            ptext = "".join((v[1] if isinstance(v, list) else v) for v in g)
            ppath = os.path.join(
                os.path.dirname(output_path),
                f".{book_abbr}{chapter}.p{i}.{os.getpid()}.mp3",
            )
            ok, _, _, err = await _synth_to_file(ptext, voice, ppath, sem, limiter)
            if not ok:
                raise RuntimeError(f"part {i + 1}/{len(groups)} failed: {err}")
            part_paths.append(ppath)

        list_file = f"{output_path}.concat{os.getpid()}.txt"
        with open(list_file, "w") as f:
            for p in part_paths:
                f.write(f"file '{p}'\n")
        r = subprocess.run(
            ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", list_file,
             "-c", "copy", tmp_path],
            capture_output=True, text=True,
        )
        os.remove(list_file)
        if r.returncode != 0:
            raise RuntimeError(f"ffmpeg concat failed: {r.stderr[-300:]}")

        duration = _probe_duration(tmp_path)
        size = os.path.getsize(tmp_path)
        total_chars = sum(
            len("".join((v[1] if isinstance(v, list) else v) for v in g))
            for g in groups
        )
        expected = total_chars * per_char
        if duration < expected * MIN_DURATION_RATIO:
            os.remove(tmp_path)
            raise RuntimeError(
                f"split concat too short: {duration:.1f}s "
                f"< {expected * MIN_DURATION_RATIO:.1f}s"
            )
        os.replace(tmp_path, output_path)
        return {
            "book": book_abbr, "chapter": chapter, "size": size,
            "duration": duration, "voice": voice, "status": "ok",
            "attempts": 1, "split_parts": len(groups),
        }
    except Exception as e:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
        return {"book": book_abbr, "chapter": chapter, "error": str(e),
                "status": "fail"}
    finally:
        for p in part_paths:
            if os.path.exists(p):
                os.remove(p)


def load_progress():
    completed = set()
    failed = []
    started_at = datetime.now().isoformat()
    if os.path.exists(LOG_FILE):
        with open(LOG_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
            for item in data.get("completed", []):
                parts = item.split(":")
                completed.add((parts[0], int(parts[1])))
            failed = data.get("failed", [])
            started_at = data.get("started_at", started_at)
    return completed, failed, started_at

def save_progress(completed, failed, started_at):
    with open(LOG_FILE, "w", encoding="utf-8") as f:
        json.dump({
            "completed": [f"{b}:{c}" for b, c in sorted(completed)],
            "failed": failed,
            "started_at": started_at,
            "version": "v2-calibrated"
        }, f, ensure_ascii=False, indent=2)

async def _drive(jobs, workers, rate, completed, failed, started_at,
                 total_done, total_remaining):
    """Run every job through a worker pool and report progress live."""
    sem = asyncio.Semaphore(workers)
    limiter = _RateLimiter(rate)
    n = len(jobs)
    t0 = time.time()
    done_since_save = 0

    async def one(job):
        abbr, chapter, verses, name, voice = job
        return await generate_chapter(abbr, chapter, verses,
                                      sem=sem, limiter=limiter)

    tasks = [asyncio.create_task(one(j)) for j in jobs]
    for i, fut in enumerate(asyncio.as_completed(tasks), start=1):
        result = await fut
        abbr = result["book"]
        chapter = result["chapter"]
        key = (abbr, chapter)
        if result["status"] == "ok":
            size_kb = result["size"] / 1024
            print(f"[{total_done + i}/{total_done + total_remaining}] "
                  f"{abbr}{chapter} OK {size_kb:.0f}KB", flush=True)
            completed.add(key)
        elif result["status"] == "skip":
            print(f"[{total_done + i}/{total_done + total_remaining}] "
                  f"{abbr}{chapter} SKIP (exists)", flush=True)
            completed.add(key)
        else:
            print(f"[{total_done + i}/{total_done + total_remaining}] "
                  f"{abbr}{chapter} FAIL {result.get('error', '?')}", flush=True)
            failed.append({"book": abbr, "chapter": chapter,
                           "error": result.get("error", "?")})
        done_since_save += 1
        if done_since_save >= PROGRESS_SAVE_EVERY:
            save_progress(completed, failed, started_at)
            done_since_save = 0

    save_progress(completed, failed, started_at)
    elapsed = time.time() - t0
    print(f"\n{len(jobs)} chapters in {elapsed:.1f}s "
          f"({elapsed / max(len(jobs), 1):.2f}s/chapter, {workers} workers)")


def main():
    import argparse
    ap = argparse.ArgumentParser(description="BibleQuest2026 scripture TTS")
    ap.add_argument("--workers", type=int, default=DEFAULT_WORKERS,
                    help=f"concurrent edge-tts requests (default {DEFAULT_WORKERS})")
    ap.add_argument("--rate", type=float, default=DEFAULT_RATE_LIMIT,
                    help=f"max new edge-tts connections per second "
                         f"(default {DEFAULT_RATE_LIMIT}; 0 = unlimited)")
    ap.add_argument("--limit", type=int, default=0,
                    help="only process the first N remaining chapters (testing)")
    ap.add_argument("--base-dir", default="",
                    help="write audio here instead of public/audio (testing)")
    ap.add_argument("--log-file", default="",
                    help="write the progress log here instead of .tts_gen_log.json")
    args = ap.parse_args()

    global BASE_DIR, LOG_FILE
    if args.base_dir:
        BASE_DIR = args.base_dir
    if args.log_file:
        LOG_FILE = args.log_file

    with open(BIBLE_DATA, "r", encoding="utf-8") as f:
        data = json.load(f)

    completed, failed, started_at = load_progress()
    bible_data = data["data"]
    books = data["books"]

    # Total remaining
    total_remaining = 0
    for book in books:
        abbr = book["a"]
        if abbr not in bible_data:
            continue
        for ch_str in bible_data[abbr]:
            if (abbr, int(ch_str)) not in completed:
                total_remaining += 1

    total_done = len(completed)
    print(f"[BIBLEQUEST 2026 TTS v3 — parallel]")
    print(f"Started at: {started_at}")
    print(f"Books: {len(books)}")
    print(f"Already done: {total_done}")
    print(f"Remaining: {total_remaining}")
    print(f"Workers: {args.workers}   Rate limit: {args.rate}/s"
          + (f"   Limit: {args.limit}" if args.limit else ""))
    print(f"Output: {BASE_DIR}")
    print()

    if total_remaining == 0:
        print("All chapters done!")
        return

    # Build the job list first, so the pool can be filled immediately
    # instead of waiting for a book to finish before starting the next.
    jobs = []
    for book in books:
        abbr = book["a"]
        name = book["n"]
        if abbr not in bible_data:
            print(f"SKIP {name} ({abbr}) — not in bible data")
            continue
        for ch_str, verses in bible_data[abbr].items():
            chapter = int(ch_str)
            key = (abbr, chapter)
            if key in completed:
                continue
            voice = "F" if chapter % 2 == 1 else "M"
            jobs.append((abbr, chapter, verses, name, voice))
    if args.limit:
        jobs = jobs[: args.limit]

    asyncio.run(_drive(jobs, args.workers, args.rate, completed, failed,
                       started_at, total_done, total_remaining))

    print(f"\nDone! {len(completed)} chapters done.")

if __name__ == "__main__":
    main()
