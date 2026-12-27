# QA — manual verification checklist

These are **checks to run**, not results. Nothing in this file is a claim that the behaviour passes; tick boxes only after observing it on the stated platform.

Platforms:

- **TV** — Samsung Tizen, app installed via TizenBrew (target device).
- **Desktop** — Chrome/Edge at `http://localhost:8123/app/index.html` (fast iteration).

Legend: `[ ]` untested · `[x]` verified · `~~struck~~` failed (file a note with reproduction steps).

---

## 1. Resume / Continue Watching

Prereq: a valid TMDB key and a working playback source (addon or direct URL).

- [ ] Watch a title for **less than 10 s**, leave the player, return Home → no Continue Watching entry for it.
- [ ] Watch a title for **more than 10 s** (≥ 15 s to be safe), leave the player → Home shows a **Continue Watching** row as the **first** section, above *Trending Now*.
- [ ] The card shows the title's poster, title text and a **non-zero progress percentage** consistent with the elapsed fraction.
- [ ] Reopen that card → video starts at approximately the saved position (±5 s), not at 0:00.
- [ ] Watch a second title afterwards → it appears **before** the first (sorted by `updated` desc).
- [ ] Pause, then press Back immediately → after returning, the entry's progress reflects the frame you paused on (not the last 5 s tick).
- [ ] Seek close to the end (inside the last ~15 s) and let it play out → entry disappears from the row.
- [ ] Let a **series** episode finish → entry for that series is gone and the player **auto-advances** to the next episode; the new episode starts at 0:00 and begins producing its own entry after 2 s.
- [ ] Let a **series** episode run >10 s, Back out, reopen the same card → resumes in the **same season/episode** at the saved position.
- [ ] Inspect `localStorage["vidking.progress"]` (desktop) → one JSON object, keys shaped `"movie:<id>"` / `"tv:<id>"`, each value containing `type,id,title,poster,backdrop,season,episode,time,duration,updated`; `poster`/`backdrop` are `/path.jpg` strings, not full URLs.
- [ ] Settings → **Clear Cache & Reload** → the Continue Watching row is empty afterwards.
- [ ] Set the source to a live/`duration`-unknown stream, watch >10 s, Back out → either no row card or a card that resumes (must not crash the Home render).

---

## 2. Playback (native `<video>`)

- [ ] Player opens with a **native `<video>` element** — no iframe, no third-party player chrome, no pop-up window or new tab at any point during a 3-minute play.
- [ ] Video starts automatically once the stream resolves (or after pressing **Play** on the focused button).
- [ ] `#pp-btn` toggles Play ↔ Pause and the label flips accordingly.
- [ ] Scrubber (`#seek`) tracks the current position while playing and does not fight the user during a drag (no snap-back every tick).
- [ ] Dragging the scrubber on the TV seeks: left/right on the focused range moves it, and OK commits.
- [ ] Time readout (`#ptime`) shows `m:ss / m:ss` and updates at least once per second.
- [ ] **Fullscreen** button enters fullscreen and exiting fullscreen (Back) leaves playback running.
- [ ] Player overlay hides after ~4.2 s of no input and any arrow/OK press brings it back.
- [ ] Back (`keyCode 10009`) during playback closes the player and returns to the previous view **without** killing the app.
- [ ] Episode buttons (series only): `⏮` goes to the previous episode and `⏭` to the next; `⏭` on the last episode toasts *"Last episode"* and does not blank the screen.
- [ ] An invalid/unreachable URL shows the *"Playback error — the stream may be invalid or blocked."* banner instead of a silent black frame.
- [ ] `hls.js` path (desktop only): a `.m3u8` direct URL plays; a fatal HLS error surfaces as an *"HLS error: …"* banner.
- [ ] Native HLS path (TV): the same `.m3u8` plays through the platform decoder with `hls.js` **not** instantiated (no `state.hls` network duplication in logs).

---

## 3. Sources

- [ ] With **only a Stremio addon URL** saved: open a movie → `GET <addon>/stream/movie/<imdbID>.json` is issued (Network tab on desktop) and the first `http(s)` URL from `streams[]` plays.
- [ ] With **only a Stremio addon URL** saved: open a series episode → request is `<addon>/stream/series/<imdbID>:<season>:<episode>.json` and plays.
- [ ] Addon returns only `externalUrl` entries → the app falls back to that URL rather than showing a blank player.
- [ ] Addon returns an empty `streams: []` → player shows the *"No source configured…"* / source-error message, not an infinite spinner.
- [ ] Title with no IMDb id on TMDB → *"no IMDb id on TMDB"* message, no crash.
- [ ] With **both** fields filled: the **direct URL overrides** the addon for every title.
- [ ] Direct `.mp4` URL plays end-to-end (seek forward/back mid-file works).
- [ ] Direct `.m3u8` URL plays (see §2 for the per-platform path).
- [ ] Bad addon host (typo / 404 base) → visible error text, Home and navigation still work afterwards.
- [ ] Save a source, relaunch the app → both inputs are repopulated (persisted under `vidking.addon` / `vidking.direct`).

---

## 4. UI

- [ ] **Themes**: all seven swatches — Noir, Cyber, Crimson, Amber, Ocean, Emerald, Daylight — apply instantly, recolor accents/buttons/focus rings, and the Daylight palette is legible (dark ink on light surfaces).
- [ ] Theme choice survives a relaunch (persisted under `vidking.theme`).
- [ ] **Focus navigation**: arrows from the hero reach the primary/ghost buttons; from the last card of a row, Down moves into the next row; from the first card of a row, Up returns to the previous row/hero.
- [ ] Focus ring is always visible on the TV at ~3 m viewing distance (no focus on an off-screen element — rows scroll the focused card into view).
- [ ] **Hero**: backdrop, kicker, title, meta and overview render; carousel advances every ~8 s and **pauses** while focus is inside the hero.
- [ ] **Rows**: Trending Now, Popular Movies, Popular TV, Top Rated Movies each render posters; empty data collapses the row rather than leaving a bare header.
- [ ] **Detail (movie)**: backdrop, title, year/runtime/rating/genres, overview, Play + Back.
- [ ] **Detail (TV)**: season chips render, switching a chip reloads the episode list, each episode shows still + number + name + synopsis, and selecting one opens the player for that exact S/E.
- [ ] **Search**: typing triggers a debounced query (~350 ms); results render as a grid; Down from the input jumps into the first result; no-result and error states show text; a `401` surfaces the key error.
- [ ] **Settings**: TMDB key field + Save Key, playback-source fields + Save Source, theme grid, Ad Block toggle with proxy status, Clear Cache & Reload — all reachable by arrows and all act on OK.
- [ ] **Player UI**: top bar (Back, title, S/E sub-line) and bottom bar (Play/Pause, scrubber, time, Fullscreen, episode buttons) are legible and never overlap each other at 1920×1080.
- [ ] **Onboarding**: with no key, launch boots into Settings with the welcome note focused on the key field; saving a key returns to Home and loads the library.
- [ ] Toasts appear for save/theme/ad-block actions and auto-dismiss.

---

## 5. Compatibility

- [ ] `grep` the shell and styles for unsupported CSS and confirm **none** of: `inset:` (use `top/right/bottom/left`), `aspect-ratio:`, `color-mix(`, `:has(`, `container-type`, nested CSS.
  ```bash
  grep -nE "inset:|aspect-ratio:|color-mix\(|:has\(|container-type" app/styles.css
  ```
- [ ] If any match appears, replace with the Tizen-Chromium-safe equivalent (`padding-top` percentage box for `aspect-ratio`, explicit `top/left/…` for `inset`, token-based rgba for `color-mix`) and re-test.
- [ ] `node --check` passes on both scripts:
  ```bash
  node --check app/app.js
  node --check app/config.js
  node --check service/index.js
  ```
- [ ] No `?.` / `??` / optional-chaining or nullish-coalescing anywhere in `app/*.js` / `service/*.js` (unsupported on older Tizen Chromium).
  ```bash
  grep -nE "\?\.|\?\?" app/app.js service/index.js
  ```
- [ ] No ES module syntax (`import`/`export`) — scripts load as classic `<script>` tags.
- [ ] `app/hls.min.js` is present and loaded **before** `app.js` in `app/index.html`.
- [ ] App boots on Tizen 6.0+ with no white flash / no missing topbar after standby+relaunch.
- [ ] Grid, rows and cards reflow correctly at 1920×1080 and 1280×720.
- [ ] `localStorage` disabled/unavailable → app still boots and plays (progress and theme simply don't persist).

---

## 6. Performance & console hygiene

- [ ] Cold launch to Home with skeleton loaders visible, then full render — no visible freeze (>1 s) during scroll or focus moves.
- [ ] Focus movement across a row stays smooth; no per-input layout thrash (cards animate only on first reveal).
- [ ] DevTools console **clean** on: boot, Home, detail, search, settings, player open, play, pause, seek, fullscreen, back.
- [ ] No unhandled promise rejections (Errors panel) after: a bad TMDB key, a dead addon, a 404 title, an aborted stream.
- [ ] No 404s in the Network tab for local assets (`config.js`, `hls.min.js`, `app.js`, `styles.css`).
- [ ] Poster images use `loading="lazy"` and TMDB sizes are sensible (`w342` cards, `w1280` backdrops) — no full-res originals fetched for a thumbnail.
- [ ] `hls.js` is destroyed on leaving the player (no orphaned `state.hls` buffers; memory stable across 5 open/close cycles).
- [ ] Progress writes do not appear on every `timeupdate` in a storage/profile trace — roughly one per 5 s plus one per pause.
- [ ] Leave the app playing 5 minutes, Back out, return to a title → no stutter, no growing heap, no ghost audio from the previous element.
