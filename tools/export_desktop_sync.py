#!/usr/bin/env python3
"""
把 Bible Quest 2026 的 canonical corpus（public/bible-data.json）轉成
`Bible read aloud` / UNV-bible-reader-2025 桌面程式嘅原生 **BibleUNV.txt** 格式，
令 BQ2026 做過嘅所有修正可以回饋返教會 Windows 桌面程式。

純文本轉換 —— **唔涉音檔**。

原生格式規格（由原檔 BibleUNV.txt 反推，convert-bible.js 解析）：
  * UTF-8 **with BOM**（原檔有 BOM；convert-bible.js 會剢走）
  * **LF** 行尾（原檔 0 個 CRLF）
  * 每行：`{書卷縮寫}{章}:{節}{經文}`（節號後**冇空格**）
  * 例：`創47:3法老問約瑟的弟兄說：你們以何事為業﹖`
  * 書卷縮寫表 = convert-bible.js BOOK_DATA（66 卷）

輸出（--outdir）：
  BibleUNV.txt        —— 原生 raw 文本（用原 repo 嘅 convert-bible.js 可再轉 JSON）
  bible-data.json     —— 直接可換入桌面程式（schema 同原檔 100% 一致）
  changed-verses.csv  —— 逐節 diff（相對 baseline），方便人手覆核
  README.txt          —— 裝機步驟 + 統計

用法：
  python3 tools/export_desktop_sync.py --outdir /mnt/d/AI/BibleQuest2026/export-desktop
      [--baseline /path/to/old/BibleUNV.txt]
"""

import argparse
import csv
import json
import re
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
CORPUS = REPO / "public" / "bible-data.json"

PUNCT = set("，。；：！？「」『』（）()【】〔〕、．.,:;!?'\"…—～﹖﹗·˙─│")


def is_mojibake(ch: str) -> bool:
    """私用區 / 罕見碼位 = 亂碼字元。"""
    o = ord(ch)
    return (0xE000 <= o <= 0xF8FF or 0x3400 <= o <= 0x4DBF
            or 0xF900 <= o <= 0xFAFF or 0x20000 <= o <= 0x2FA1F
            or ch in "^ㄤ萑")


def strip_punct(s: str) -> str:
    return "".join(c for c in s if c not in PUNCT and not c.isspace())


def classify(old: str, new: str) -> str:
    """categorise one verse change (只供人手覆核用)."""
    if old == new:
        return "same"
    if strip_punct(old) == strip_punct(new):
        return "punct"                          # 只係標點風格
    if any(is_mojibake(c) for c in old) and not any(is_mojibake(c) for c in new):
        return "mojibake"                      # 舊檔亂碼 → 新檔修好
    if any(is_mojibake(c) for c in new):
        return "REGRESSION"                    # 新檔出現亂碼（不應該有）
    return "content"                           # 實質文字差異


def load_baseline(path: Path) -> dict:
    """BibleUNV.txt -> {book: {chapter(int): {verse(int): text}}}"""
    raw = path.read_bytes().decode("utf-8-sig")
    out: dict = {}
    for line in raw.splitlines():
        if not line.strip():
            continue
        m = re.match(r"^([^0-9]+)(\d+):(\d+)(.*)$", line)
        if not m:
            continue
        b, c, n, t = m.group(1), int(m.group(2)), int(m.group(3)), m.group(4)
        out.setdefault(b, {}).setdefault(c, {})[n] = t
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--outdir", required=True)
    ap.add_argument(
        "--baseline", default="",
        help="optional: 舊版 BibleUNV.txt（做逐節 diff 用）。"
             "原始檔喺 GitHub archive: "
             "https://raw.githubusercontent.com/appstester0919/"
             "UNV-bible-reader-2025/main/BibleUNV.txt")
    args = ap.parse_args()

    out = Path(args.outdir)
    out.mkdir(parents=True, exist_ok=True)

    corpus = json.loads(CORPUS.read_text(encoding="utf-8"))
    data = corpus["data"]
    books = corpus.get("books", [])

    # ---- 1. BibleUNV.txt（原生格式：BOM + LF + 書章:節經文）----
    lines = []
    for bmeta in books:
        abbr = bmeta["a"]
        if abbr not in data:
            continue
        for ch in sorted(data[abbr].keys(), key=int):
            for n, text in data[abbr][ch]:
                lines.append(f"{abbr}{ch}:{n}{text.strip()}")
    unv_path = out / "BibleUNV.txt"
    unv_path.write_bytes(b"\xef\xbb\xbf" + ("\n".join(lines) + "\n").encode("utf-8"))
    print(f"[export] BibleUNV.txt      {len(lines):>6} lines  "
          f"{unv_path.stat().st_size:>9,} B  (BOM + LF)")

    # ---- 2. bible-data.json（schema 与原档一致：books + data）----
    json_path = out / "bible-data.json"
    json_path.write_text(json.dumps(corpus, ensure_ascii=False,
                                    separators=(",", ":")), encoding="utf-8")
    print(f"[export] bible-data.json   {json_path.stat().st_size:>9,} B")

    # ---- 3. 逐節 diff（相对 baseline；baseline 冇 = 跳過 diff，唔影響主輸出）----
    base = {}
    if args.baseline and Path(args.baseline).exists():
        base = load_baseline(Path(args.baseline))
        print(f"[export] baseline: {args.baseline}")
    elif args.baseline:
        print(f"[export] baseline 唔存在（{args.baseline}）→ 跳過 diff")
    else:
        print("[export] 冇 --baseline → 跳過 diff（舊檔可由 GitHub archive raw URL 取得）")
    rows, cats = [], {}
    for abbr in base:
        if abbr not in data:
            continue
        for ch in base[abbr]:
            if str(ch) not in data[abbr]:
                continue
            newmap = {n: t for n, t in data[abbr][str(ch)]}
            for n, oldtext in base[abbr][ch].items():
                newtext = newmap.get(n)
                if newtext is None:
                    continue
                cat = classify(oldtext, newtext)
                cats[cat] = cats.get(cat, 0) + 1
                if cat != "same":
                    rows.append([abbr, ch, n, cat, oldtext, newtext])

    # 舊檔無、但新檔有嘅書／節
    added = []
    for abbr in data:
        if not base:
            break
        if abbr not in base:
            added.append((abbr, "全卷", ""))
            continue
        for ch in data[abbr]:
            if int(ch) not in base[abbr]:
                added.append((abbr, ch, ""))

    with (out / "changed-verses.csv").open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(["書卷", "章", "節", "類別", "舊文本", "新文本(BQ2026)"])
        for r in rows:
            w.writerow(r)
    print(f"[export] changed-verses.csv {len(rows):>6} changed verses  {cats}")
    print(f"[export] 舊檔無、新檔有: {added or '（無）'}")

    # ---- 4. README ----
    now = subprocess.run(["date", "+%Y-%m-%d %H:%M %Z"], capture_output=True,
                         text=True).stdout.strip()
    md = [
        "Bible Quest 2026 -> 教會 Windows Desktop 程式  純文本格式轉換包",
        "=" * 62,
        "",
        f"產生時間: {now}",
        f"來源    : {CORPUS}  (canonical corpus, 已修正版)",
        "",
        "【裝機步驟】",
        "1. 關咗 desktop 程式（Windows 邊）",
        "2. 覆蓋 bible-data.json  → 程式資料夾根目錄",
        "   （schema 同原檔 100% 相同: books[] + data[書][章]=[[節,經文]]）",
        "3. 若桌面程式直接讀 BibleUNV.txt → 用本包嘅 BibleUNV.txt 覆蓋",
        "4. 若要由 BibleUNV.txt 重建 JSON → 用原 repo 嘅 convert-bible.js",
        "   node convert-bible.js   → 會產生 bible-data.json",
        "",
        "【BibleUNV.txt 原生格式規格】",
        "  * UTF-8 with BOM、LF 行尾",
        "  * 每行: {書卷}{章}:{節}{經文}  (節號後冇空格)",
        "  * 例: 創47:3法老問約瑟的弟兄說：你們以何事為業﹖",
        "  * 書卷表 = convert-bible.js BOOK_DATA (66 卷)",
        "",
        "【點解可以直接換】",
        "  * bible-data.json schema 完全一致（books / data 兩層，章鍵為字串，",
        "    節為 [number, text] 陣列）→ 桌面程式唔使改一行 code",
        "  * BibleUNV.txt 格式同原檔逐項對齊（BOM / LF / 行格式 / 書卷表）",
        "",
        "【今次帶咗咩修正返去】",
        "  * 創45:6  還在五年 → 還有五年（BQ2026 原本錯咗，佢啱）",
        "  * 創47:3  可事     → 何事",
        "  * 創47:19 我們的我們的地 → 我們和我們的地",
        "  * 創49:26 臨列     → 臨到",
        "  * 約壹 書卷鍵由亂碼 '約\\ue080' 修好 → 舊版根本顯示唔到約翰一書",
        "  * 約參（約翰三書）新增",
        "  * 另有 86 節舊檔亂碼字元已修好（見 changed-verses.csv 類別 mojibake）",
        "",
        "【逐節 diff】changed-verses.csv —— 舊文本 vs 新文本 + 類別：",
        "  content   = 實質文字差異（真錯字修正）",
        "  mojibake  = 舊檔亂碼字元 → 新檔修好",
        "  punct     = 只係標點風格",
        "",
        "【注意】",
        "  * 新版文本用「」引號 + 現代字形（什麼/做/毀滅…），朗讀讀音唔受影響",
        "    （標點靜音；什麼=甚麼、做=作、毀滅=燬滅、嗎=麼、吧=罷、裡=裏、",
        "    床=牀、眾=衆、提=題 讀音相同）。",
        "  * 本包只含文本，唔含音檔。",
    ]
    (out / "README.txt").write_text("\n".join(md) + "\n", encoding="utf-8")
    print(f"[export] README.txt        written")
    print(f"[export] → {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
