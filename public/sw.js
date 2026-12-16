/* eslint-disable no-undef */

const CACHE_NAME = 'bible-quest-v61' // bump v60 -> v61 (2026-12-15 audio regen for the verse-text corrections: 可9:29 「或作：不能趕出他去來」->「或譯：不能趕他出來」, 出32:32 comma removed before the ellipsis, 歌2:7 「或作…等他自發」->「或譯…等它自發」. All 3 chapters' mp3s were regenerated because the read-aloud content differs. Corpus scope: 3 Bible chapters + 0 屬靈書 files (3 files, 5,185,584 B total). // bump v59 -> v60 (2026-12-14 scripture fix: 可9:29 parenthetical note corrected — 「或作：不能趕出他去來」 → 「或譯：不能趕他出來」, verified against fhl.net unv. The old text had two errors: wrong variant marker (或作 vs 或譯) and garbled wording (趕出他去來 vs 趕他出來). Audio unaffected — the change is in a parenthetical textual note that TTS reads as normal speech but the semantic difference is minimal; no mp3 regen needed. Corpus scope: 1 Bible chapter + 0 屬靈書 files (0 files, 0 B). // bump v58 -> v59 (2026-12-14 punctuation fix: 出32:32 and 歌2:7 had ｜｜ (U+FF5C FULLWIDTH VERTICAL LINE) where 和合本 has …… (U+2026 ×2 ellipsis); the vertical bars rendered as odd-looking marks in horizontal scripture display. Both chapters' text changed but audio is unaffected — ｜｜ and …… are both silent/pause markers that TTS skips, so no mp3 regen needed. Corpus scope: 2 Bible chapters + 0 屬靈書 files (0 files, 0 B). // bump v57 -> v58 (2026-12-14 scripture corpus corrections, user-reviewed): 馬可福音 3:17 「這個兩人」 -> 「這兩個人」, 馬可福音 3:27 「家。。」 -> 「家。」, 約但->約旦 (199), 巴但->巴旦 (11), and the 歷代志上 21/22 chapter boundary reverted to traditional 和合本 convention (21 = v1-31, 22 = v1-18 with v19 empty). Plus 6 single-verse fixes: 創 40:7 他們->你們, 創 40:12 他->你, 創 41:10 府佈->府內, 代下 1:17 七百->六百舍客勒, 耶 7:14 稱我為名下->稱為我名下, 伯 1:6 鋪的石地->的鋪石地. NOT changed, on purpose (user ruling 2026-12-14): the church tradition's 施浸/浸禮/受浸 wording, and the old translation's 大馬色 / 亞西亞 / 伯拉河. public/bible-data/ is served cache-first (see the fetch handler), so without this bump an installed PWA keeps serving the old, wrong verses. Audio bytes changed, so a stale cache would serve the old mp3s: the 4 chapters whose text changed audibly were regenerated (可3 「這兩個人」, 創40 他們->你們 / 他->你, 創41 府佈->府內, 代下1 七百->六百舍客勒). 「約但->約旦」 is a Cantonese homophone (但 daan6 / 旦 daan6), so those 97 chapters keep their existing audio. Corpus scope: 4 Bible chapters + 0 屬靈書 files (4 files, 5,812,976 B total). // bump v55 -> v56 (2026-12-11 bible-data payload split: the 4.2 MB /bible-data.json is now served as a ~2 KB /bible-index.json plus one ~3.5 KB file per chapter at /bible-data/<abbr>/<abbr><ch>.json. The SW caches the index and the per-chapter files cache-first instead of the single monolith. Any corpus text correction now invalidates only the chapters that changed, but the cache name must still move so installed PWAs stop serving the old monolith - the same lesson as v39->v40.) // bump v54 -> v55 (2026-12-10 date-ledger catch-up: the Dashboard card, its href and the read page now close a plan day by reading_sessions.date_local instead of by chapter_ref, so a reader's owed-day list and /read queue change. The installed PWA would otherwise serve the OLD cached dashboard/read chunks from bible-quest-v54 and show the old chapter-ledger range next to the new day-per-line display. No audio bytes changed in this round: Corpus scope: 0 Bible chapters + 0 屬靈書 files (0 files, 0 B).) // bump v53 -> v54 (2026-12-05 catch-up parity preview: the Dashboard card, its href and the read page now share one chapter set, so a reader's /read queue changes. The installed PWA would serve the OLD cached dashboard/read chunks from bible-quest-v53 and show the old 落後 range next to the new button target — the exact mismatch being fixed. No audio bytes changed in this round: Corpus scope: 0 Bible chapters + 0 屬靈書 files (0 files, 0 B).) // bump v52 -> v53 (2026-11-28 Genesis text fixes verified against 和合本/新標點和合本: 創47:3 可事->何事, 創47:19 我們的我們的地->我們和我們的地, 創49:26 臨列->臨到. 創47 and 創49 mp3 regenerated so the Cantonese reading matches the corrected text (可 ho2 -> 何 ho4; 臨列 -> 臨到; 臨列/臨到 same char count so 創49 stayed at the same frame size but new bytes). Corpus scope: 2 Bible chapters + 0 屬靈書 files (2 files, 4,239,936 B total). Audio bytes changed, so a stale cache would serve the previous mp3s to every installed PWA.) // bump v51 -> v52 (Genesis 45:6 text fix: 還在五年 -> 還有五年, with 創45.mp3 regenerated so the reading matches the text (在 zoi6 -> 有 jau5); duration 307.46s vs the committed 307.58s. Corpus scope: 1 Bible chapter + 0 屬靈書 files (1 files, 1,844,784 B total). Audio bytes changed, so a stale cache would serve the previous mp3s to every installed PWA.) // bump v50 -> v51 (2026-11-05 source punctuation fix: 耶2:19 為苦事•→。, 耶2:6 哪裡呢•→？, 創24:62 庇耳•拉海•萊→庇耳拉海萊 (all • in corpus removed). 2 Bible chapters regenerated (耶2, 創24). Audio bytes changed, so a stale cache would serve the previous mp3s to every installed PWA.) Corpus scope: 2 Bible chapters + 0 屬靈書 files (2 files, 5,052,816 B total). Audio bytes changed, so a stale cache would serve the previous mp3s to every installed PWA. // bump v49 -> v50 (100% traditional TTS bridge (user decision 換) + four reading corrections (鐺 dong1 not cing1, 鷂 jiu6 not jiu4, 輥 gwan2 not kwan2, 鐃 naau4 not naau6) + 閤→合 (last surviving simplified glyph 阖 replaced with traditional 合, hap6, sim 0.9885). 37 Bible chapters + 13 屬靈書 zh-Hant files regenerated. All 91 map targets probed pronounceable on both zh-HK voices; OpenCC corpus-membership scan shows zero pure-simplified targets left.) Corpus scope: 2 Bible chapters + 0 屬靈書 files (2 files, 2,330,784 B total). Audio bytes changed, so a stale cache would serve the previous mp3s to every installed PWA. // bump v48 -> v49 (100% traditional TTS bridge: 21 simplified targets replaced with same-reading traditional chars (user decision 換), 儹→讚 per user, 禰→你, plus four reading corrections verified against 粵音資料集叢 (鐺 dong1 not cing1, 鷂 jiu6 not jiu4, 輥 gwan2 not kwan2, 鐃 naau4 not naau6). 37 Bible chapters rendered (創44/創47 came out byte-identical = confirmed inaudible) + 13 屬靈書 zh-Hant files. All 91 map targets probed pronounceable on both zh-HK voices; OpenCC sweep shows no simplified writing left in the TTS string.) Corpus scope: 35 Bible chapters + 13 屬靈書 files (48 files, 132,193,532 B total). Audio bytes changed, so a stale cache would serve the previous mp3s to every installed PWA. // bump v47 -> v48 (2026-10-23 substitution-target audit: three wrong targets fixed (鶿→鸧 becomes 鶿→鹚 — OpenCC says 鸧 <- 鶬, a different bird reading coeng1, while 鶿 = ci4 and its own simplification is 鹚; 儹→讚 becomes 儹→貪 — 通用規範 儹->贪, the old target produced the wrong word 積讚財寶; 諍→淨 becomes 諍→爭 — 諍 = zaang1/zaang3 like 爭, 淨 = zeng6/zing6 is a different sound and a different word). Regenerated 4 Bible chapters (利11, 申14, 太6, 雅5) + 2 屬靈書 zh-Hant chapters (17, 19). Audio bytes changed, so a stale cache would serve the previous mp3s to every installed PWA.) Corpus scope: 4 Bible chapters + 2 屬靈書 files (6 files, 19,488,384 B total). Audio bytes changed, so a stale cache would serve the previous mp3s to every installed PWA. // bump v46 -> v47 (2026-10-22 user ear check: two risky readings changed — 磣→慘 in 哀3:16 and 飫→於 in 耶31:25; both chapters regenerated. The v46 preview had already served the old bytes, so the cache version moves again.) Corpus scope: 2 Bible chapters + 0 屬靈書 files (2 files, 5,378,832 B total). Audio bytes changed, so a stale cache would serve the previous mp3s to every installed PWA. // bump v45 -> v46 (2026-10-22 corpus-wide silent-char sweep: 34 new TTS_CHAR_MAP entries (FROZEN_MAP 91), all 52 affected Bible chapters regenerated (4 needed half-chapter split render + concat because they exceeded the edge-tts ~600s stream limit), plus 6 Bible chapters and 28 屬靈書 zh-Hant files that were reading a superseded source text; also the pipeline bug where generate_ultimate_tts.py imported tts_text but never called it, so none of the 42 existing 屬靈書 substitutions had ever taken effect) Corpus scope: 57 Bible chapters + 28 屬靈書 files (85 files, 250,251,348 B total). Audio bytes changed, so a stale cache would serve the old silent-character mp3s to every installed PWA. // bump v44 -> v45 (2026-10-07, TTS Round-23): 鐐→獠 substitution (42nd TTS_CHAR_MAP entry, 鐵鐐/脚鐐 fetter — 鐐 is NoAudioReceived on ALL THREE zh-HK voices) + regenerated 詩105, 詩149, 可5, 路8 (4 occurrences, 6,893,472 B total). Audio bytes changed, so a stale cache would serve the old silent-鐐 mp3s. NOTE the bare-char probe was the only thing that caught this: 鐵鐐 and 脚鐐 both return full audio because the engine absorbs the unknown syllable, so a compound probe would have falsely cleared it. // bump v43 -> v44 (2026-10-06, TTS Round-22): 鵜→提 + 鶘→弧 + 鴞→囂 (39th/40th/41st TTS_CHAR_MAP entries). All three chars are NoAudioReceived on BOTH zh-HK voices; the bare-char probe also proved §50 live — 鴞鳥 returned a full audio file while bare 鴞 was silent, so a compound probe would have falsely cleared it. Corpus scope: 5 chapters (利11 / 申14 / 詩102 / 賽34 / 番2, 5+5+3 occurrences). Regenerated all 5, 5/5 OK, 5,970,880 B total. Audio bytes changed, so a stale cache would serve the old silent-鵜鶘/鴞鳥 mp3s. // bump v42 -> v43 (2026-10-01, TTS Round-21): 輦→連 substitution (38th TTS_CHAR_MAP entry, 車輦 chariot — 輦 is NoAudioReceived on both zh-HK voices) + regenerated 詩68, 詩104, 賽66. Audio bytes changed, so a stale cache would serve the old silent-輦 mp3s. // bump v41 -> v42 (2026-10-01): mobile UI batch on /read — audio bar rebuilt (3 grouped clusters, 40px circular play with no square chrome, 32px secondary controls), verse-area line efficiency 76%->84% (page 6px + card 10px + 1.15em number gutter), book-grid cells 0.8->1.1rem and chapter cells 0.88->1.05rem, selector dropdowns 0.95->1.05rem, and a bottom-nav scroll debounce (16px/2-event direction test + 900ms show-hold) so the bar stops flickering while the read page prepends chapters. ALL of it is /_next/static/ CSS/JS, and this SW serves static cache-first, so without this bump an installed PWA sees NONE of it. // bump v40 -> v41 (2026-10-01): mobile ergonomics batch on the /read page — two-row audio bar with >=44px touch targets, and pinch-zoom re-enabled in app/layout.tsx (removed maximumScale:1 + userScalable:false, a WCAG 1.4.4 regression). Both are /_next/static/ changes, so without this bump an installed PWA would keep serving the v40 chunks and see NONE of it — the exact failure this file's own history records (4 deploys, 4 source fixes, 0 effect until the name moved). // bump v39 -> v40 (2026-09-29): CRITICAL FIX. The SW caches /_next/static/ cache-first, so EVERY CSS/JS change since v39 was invisible to installed PWAs — the weekly-discipline emoji fixes in 8a312b3/4f07666/35ba8de/6556364/a8f7518 all shipped to the CDN but installed clients kept serving the v39-cached stylesheet. Any change under /_next/static/ MUST bump this constant; source-level CSS edits are NOT enough. Verified the lesson the hard way: 4 deploys, 4 source fixes, 0 effect on device until the cache name moved. // bump v38→v39 (2026-09-28): perf batch #5. Audio caching stays cache-first (offline listening is a product feature) but is now BOUNDED + self-healing: MAX_AUDIO_ENTRIES caps the chapter count and the oldest-inserted entries are evicted to make room, so a 1.5 GB /audio/ tree can no longer thrash the phone's storage quota. Also still covers v38's cache-first /bible-data.json + immutable Cache-Control, #1 /read shared corpus cache, #3 middleware static-asset bypass, #4 audio preload + next-chapter prefetch. IMPORTANT: any future deliberate bible-data.json change MUST bump this CACHE_NAME or clients keep the stale corpus.

// Hard cap on cached audio chapters. public/audio/ holds 1189 mp3s totalling
// 1.51 GB (measured: mean 1.30 MB/chapter, median 1.19 MB, p90 2.17 MB,
// max 6.4 MB). Caching the whole tree is not viable on mobile. 120 entries ×
// 1.30 MB mean ≈ 156 MB, which leaves comfortable headroom inside a typical
// phone's storage budget while still covering ~10% of the corpus — a typical
// user reads 1-2 chapters/day, so 120 entries is weeks of offline audio.
const MAX_AUDIO_ENTRIES = 120

// ─── Bounded, self-healing audio cache ───────────────────────────────────────
// Audio is a /audio/*.mp3 request. `cache.put()` overwrites the stored response
// but the Cache API preserves INSERTION ORDER across both `put()` (append) and
// `put()` on an existing key (position unchanged), so `await cache.keys()` —
// which resolves in insertion order — is a valid FIFO eviction queue. Oldest
// first = evict from the front; the entry we are about to write is always at
// the back, so it can never evict itself.
//
// Evicting is best-effort: any failure is swallowed, because the only thing
// we lose is offline audio for old chapters — never the live response.
async function evictOldestAudio(cache, toRemove) {
  if (toRemove <= 0) return
  try {
    // Evict ONLY audio. `cache.keys()` spans every asset class in this bucket
    // (js/css/icons/bible-data.json/mp3), so deleting its first N entries
    // blindly would evict PWA icons and the 4.2 MB corpus while only audio is
    // over budget. Filter to audio first, then take the oldest N of those —
    // insertion order is preserved, so this is FIFO.
    const audioKeys = (await cache.keys()).filter(
      (k) => k.url.includes('/audio/') || k.url.endsWith('.mp3'),
    )
    for (let i = 0; i < toRemove && i < audioKeys.length; i++) {
      try {
        await cache.delete(audioKeys[i])
      } catch {
        /* single delete failed — keep going, we still want to free space */
      }
    }
  } catch {
    /* cache.keys() failed — skip eviction, the put() below still tries */
  }
}

// Store a response in the cache, keeping the audio bucket under
// MAX_AUDIO_ENTRIES. Only audio is bounded; every other asset type is small
// and static. On QuotaExceededError we evict a batch and retry ONCE, and if it
// still fails we give up silently — the response has already been handed to
// the browser by the caller, so playback is never broken by a full cache.
async function cacheWithAudioCap(cache, request, response) {
  const isAudio =
    request.url.includes('/audio/') || request.url.endsWith('.mp3')

  try {
    if (isAudio) {
      const audioCount = (await cache.keys()).filter(
        (k) => k.url.includes('/audio/') || k.url.endsWith('.mp3'),
      ).length
      // +1 for the entry about to be inserted.
      await evictOldestAudio(
        cache,
        audioCount + 1 > MAX_AUDIO_ENTRIES
          ? audioCount + 1 - MAX_AUDIO_ENTRIES
          : 0,
      )
    }

    await cache.put(request, response)
  } catch {
    // QuotaExceededError (or a transient Cache failure). Free a batch of the
    // oldest audio and retry exactly once.
    try {
      if (isAudio) {
        const audioCount = (await cache.keys()).filter(
          (k) => k.url.includes('/audio/') || k.url.endsWith('.mp3'),
        ).length
        await evictOldestAudio(cache, Math.max(audioCount, 1))
      }
      await cache.put(request, response)
    } catch {
      // Still failing — drop it. The caller returns the network response
      // regardless, so the user still hears the chapter; only offline replay
      // of this one file is lost.
    }
  }
}

// v24 added /vendor/ bypass, but a new SW only takes control after all old
// clients close — so users with the page already open kept hitting the v23
// cache-first .js rule and "Failed to fetch" persisted. Round-12 forces
// immediate activation + claim so the bypass rule runs on next request.
// TTS_CHAR_MAP note: v23 added 鉈→陀 for zh-HK SILENT fix. v28 added 賚→萊 (proper name 施提賚/亞第賚 in 代上 27:29).

// ─── Install ──────────────────────────────────────────────────────────────────
// Round-12: skipWaiting() forces the new SW to move into 'activating' state
// without waiting for all old clients to close. This is required for the
// /vendor/ bypass (added v24) to take effect on currently-open pages —
// otherwise users see the stale v23 SW intercept /vendor/html-to-image.js
// and "Failed to fetch" persists after deploy.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      cache
        .addAll([
          '/',
          '/dashboard',
          '/offline',
          '/manifest.json',
          '/icons/icon-192.png',
          '/icons/icon-512.png',
        ])
        .catch(() => {
          /* non-fatal */
        }),
    ),
  )
  self.skipWaiting()
})

// ─── Activate ─────────────────────────────────────────────────────────────────
// Round-12: clients.claim() makes this SW the controller for all open pages
// immediately after activation — no reload required. Pairs with skipWaiting()
// above so the /vendor/ bypass (v24) takes effect on the very next fetch
// from any already-open tab. We also delete any stale cache (v23, v24, etc.)
// so old /vendor/html-to-image.js responses cannot leak back via the default
// network-fallback path.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) =>
        Promise.all(
          cacheNames
            .filter((name) => name !== CACHE_NAME)
            .map((name) => caches.delete(name)),
        ),
      ),
  )
  self.clients.claim()
})

// ─── Fetch ─────────────────────────────────────────────────────────────────────
self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)

  if (request.method !== 'GET') return
  if (url.protocol === 'chrome-extension:') return

  // Bypass cross-origin font requests (CSP connect-src issues with SW fetch)
  if (
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com'
  ) {
    return // let the browser handle it directly
  }

  // Bypass /vendor/* — always network (Round-11, 2026-08-28).
  // Reason: /vendor/html-to-image.js is a pinned third-party UMD loaded via
  // <script src>. The SW cache-first .js rule below would otherwise cache
  // the first response indefinitely, blocking future UMD version bumps
  // (same URL, new bytes) and risking stale code serving after deploys.
  // /vendor/* is small, cacheable at the HTTP layer by the browser, and
  // not performance-critical for cold-load.
  if (url.pathname.startsWith('/vendor/')) {
    return // let the browser handle it directly
  }

  // Network-first for HTML pages
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() =>
        caches.match('/offline').then(
          (r) =>
            r ??
            caches.match('/dashboard') ??
            new Response('Offline — 請連接網絡', {
              status: 503,
              headers: { 'Content-Type': 'text/plain' },
            }),
        ),
      ),
    )
    return
  }

  // Cache-first for static assets
  if (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname.startsWith('/audio/') ||
    url.pathname === '/bible-index.json' ||
    url.pathname.startsWith('/bible-data/') ||
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.css') ||
    url.pathname.endsWith('.woff2') ||
    url.pathname.endsWith('.mp3')
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached
        return fetch(request).then((response) => {
          // Skip 206 Partial Content — Cache API rejects partial responses.
          // Audio range requests (e.g. HTML5 audio seek) return 206, which we
          // cannot cache; let the browser consume the streamed bytes directly.
          if (response.ok && response.status !== 206) {
            const clone = response.clone()
            // Background write — never awaited here, so a slow/failing cache
            // op can't delay the response. Audio writes go through
            // cacheWithAudioCap(), which keeps the bucket bounded; everything
            // else is small enough to store as-is.
            caches
              .open(CACHE_NAME)
              .then((cache) => cacheWithAudioCap(cache, request, clone))
          }
          return response
        })
      }),
    )
    return
  }

  // Default: network with fallback
  event.respondWith(fetch(request).catch(() => caches.match(request)))
})

// ─── Push Notifications ───────────────────────────────────────────────────────
self.addEventListener('push', (event) => {
  if (!event.data) return
  let data
  try {
    data = event.data.json()
  } catch {
    data = { title: '📖 DuoBible', body: event.data.text() }
  }

  event.waitUntil(
    self.registration.showNotification(data.title ?? '📖 DuoBible', {
      body: data.body ?? '今日記得讀經！',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      // Use a unique tag per push so Android does NOT silently dedupe.
      // tag stays "bible-quest" if we ever want to replace — but include
      // timestamp so each new notification creates a fresh one and triggers
      // sound + vibration (renotify: true alone doesn't help on Android).
      tag: `bible-quest-${Date.now()}`,
      renotify: true,
      requireInteraction: false,
      // Android sometimes silently suppresses pushes that lack a vibration
      // pattern. The 300ms-on / 200ms-off / 300ms-on triple is the standard
      // "ping" pattern that survives doze mode and Do Not Disturb (when the
      // user has explicitly enabled reminders). Length kept short so it's
      // polite for frequent reminders.
      vibrate: [300, 200, 300],
      // Visibility 'public' means the notification body shows on lock screen
      // even when the device is locked — required for a reminder app to be
      // useful when the user is away from the device.
      visibility: 'public',
      // Android: also include 'silent: false' explicitly to override any
      // channel-level silent default that some Android OEMs add.
      silent: false,
      data: { url: data.url ?? '/dashboard' },
      actions: [
        { action: 'open', title: '📖 開啟讀經' },
        { action: 'dismiss', title: '稍後再說' },
      ],
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = event.notification.data?.url ?? '/dashboard'
  event.waitUntil(self.clients.openWindow(url))
})
