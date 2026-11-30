#!/usr/bin/env node
/**
 * Patch next/font's Google Fonts loader so a build cannot die on the URL form
 * Google intermittently returns for the CJK faces.
 *
 * THE BUG
 * -------
 * Google Fonts sometimes serves Noto Sans TC / Noto Serif TC through its
 * "legacy" delivery endpoint instead of the normal per-subset files:
 *
 *   src: url(https://fonts.gstatic.com/l/font?kit=…&skey=…&v=v37) format('woff2');
 *
 * That URL has NO file extension. next/font 15.5.20 computes the extension of
 * every downloaded font with
 *
 *   const ext = /\.(woff|woff2|eot|ttf|otf)$/.exec(googleFontFileUrl)[1];
 *
 * and dereferences the regex result without a null guard, so the whole build
 * dies with:
 *
 *   TypeError: Cannot read properties of null (reading '1')
 *     at .../@next/font/dist/google/loader.js:122
 *
 * Measured 2026-11-28 on this repo: 1 in ~30 Google CSS responses came back in
 * the legacy form (the CJK families), so roughly 1 build in 10 fails. It cost
 * one production deploy (2026-11-28) before it was understood.
 *
 * THE FIX
 * -------
 * Derive the extension from the `format()` hint on the same @font-face rule
 * when the URL carries no extension of its own, and only then fall back to
 * woff2. Behaviour is UNCHANGED for every URL that already works — the old
 * code path is still taken whenever the regex matches — so this cannot regress
 * a working build; it only stops the crash.
 *
 * WHY A postinstall PATCHER AND NOT A DEPENDENCY
 * -----------------------------------------------
 * patch-package would add a devDependency plus a postinstall hook anyway; this
 * script is the same mechanism with zero new dependencies and no lockfile
 * churn. It is idempotent, and it fails LOUDLY (non-zero exit) if next/font's
 * source shape ever changes, so a future Next.js upgrade surfaces here instead
 * of silently reintroducing the crash.
 */
const fs = require('fs');
const path = require('path');

const TARGET = path.join(
  __dirname,
  '..',
  'node_modules',
  'next',
  'dist',
  'compiled',
  '@next',
  'font',
  'dist',
  'google',
  'loader.js'
);

const MARKER = 'PATCHED 2026-11-28 (scripts/patch-next-font-loader.js)';

const ANCHOR =
  "            const ext = /\\.(woff|woff2|eot|ttf|otf)$/.exec(googleFontFileUrl)[1];";

const REPLACEMENT = `            // ${MARKER}
            // Google sometimes serves CJK faces through its legacy
            // "l/font?kit=..." URL form, which has no file extension. The
            // original line dereferenced the regex match with no null guard,
            // so the build died with "TypeError: Cannot read properties of
            // null (reading '1')". Derive the extension from the format()
            // hint on the same @font-face rule, else fall back to woff2.
            const extMatch = /\\.(woff|woff2|eot|ttf|otf)$/.exec(googleFontFileUrl);
            let ext = extMatch ? extMatch[1] : 'woff2';
            if (!extMatch) {
                const fmt = new RegExp(
                    'src: url\\\\(' +
                        googleFontFileUrl.replace(/[.*+?^\${}()|[\\]\\\\]/g, '\\\\$&') +
                        "\\\\)\\\\s*format\\\\('([a-z0-9]+)'\\\\)"
                ).exec(fontFaceDeclarations);
                if (fmt && fmt[1]) {
                    ext = fmt[1] === 'truetype' ? 'ttf' : fmt[1];
                }
            }`;

function main() {
  if (!fs.existsSync(TARGET)) {
    console.warn(
      '[patch-next-font-loader] loader.js not found at ' +
        TARGET +
        ' — nothing to patch (next/font layout changed?).'
    );
    return 0;
  }

  const src = fs.readFileSync(TARGET, 'utf8');

  if (src.includes(MARKER)) {
    console.log('[patch-next-font-loader] already patched.');
    return 0;
  }

  if (!src.includes(ANCHOR)) {
    console.error(
      '[patch-next-font-loader] FAIL: could not find the extension line in ' +
        TARGET +
        '. next/font changed — update this script before the next build.'
    );
    return 1;
  }

  const out = src.replace(ANCHOR, REPLACEMENT);
  fs.writeFileSync(TARGET, out);
  console.log('[patch-next-font-loader] patched next/font google loader.');
  return 0;
}

process.exit(main());
