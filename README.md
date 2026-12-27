# Vidking TV

Netflix/Apple-TV-style movie & TV streaming for **TizenBrew** — TMDB catalog, a native full-screen `<video>` player, seven palettes, a remote-first focus engine, and Continue Watching that picks up where you stopped.

Vidking TV is a Samsung Tizen app packaged as a TizenBrew **app module**. It ships as plain HTML/CSS/JS: no bundler, no framework, no build step. Your television renders it directly.

---

## Features

- **Native player** — playback is a plain `<video>` element (`#vk-video`) with our own scrubber, play/pause and fullscreen controls. No third-party player shell, no iframe, no pop-ups, no sandbox games.
- **Pluggable playback source** — point Settings → *Playback source* at either a **Stremio addon URL** (resolved through TMDB → IMDb id → `/stream/...json`) or a **direct stream URL** (`.m3u8` / `.mp4`). A direct URL always wins over the addon.
- **Continue Watching + resume** — progress is saved per title in `localStorage` (a series entry carries the current season/episode), surfaced as the first row on Home with a progress bar, and used to jump straight back to the saved position. See [`CONTINUE-WATCHING.md`](./CONTINUE-WATCHING.md).
- **Seven themes** — Noir (default), Cyber, Crimson, Amber, Ocean, Emerald and a light Daylight palette. Switching is instant and remembered per device.
- **Remote-friendly spatial navigation** — a geometric focus engine picks the nearest focusable in the direction you pressed, so arrows behave the way a viewer expects on a 10-foot screen.
- **TMDB catalog** — trending / popular / top-rated rows, title and season/episode detail pages, and debounced multi-search with the TV on-screen keyboard.
- **Optional local ad-block service** — `service/index.js` is declared as the TizenBrew `serviceFile` and listens on `127.0.0.1:8091`, injecting a fetch/XHR/beacon/pop-up blocker into any third-party player origin routed through `/vk?src=`. The native player never needs it; it exists for streams you still fetch through a third-party player page.
- **Resilient UI** — skeleton loaders while TMDB responds, friendly error blocks with a shortcut into Settings, and a toast channel for status messages.

---

## Install

TizenBrew installs modules by **GitHub `user/repo` reference**, so the repository must be public and reachable.

### 1. Publish the repo

Push this project to GitHub as `YOUR_GITHUB_USER/vidking-tv` (see [Publish](#publish) for the exact commands).

The repository root must contain `package.json` with:

```json
{
  "packageType": "app",
  "appPath": "app/index.html",
  "serviceFile": "service/index.js"
}
```

That tells TizenBrew "this module is a full-screen app, load `app/index.html`, and run `service/index.js` as its service". Both paths are already set in this repo — don't move them.

### 2. Install on the TV through TizenBrew

1. Make sure TizenBrew is installed and working on the TV.
2. Open **TizenBrew Installer** (or the module list inside TizenBrew).
3. Add a module by reference and enter:

   ```
   YOUR_GITHUB_USER/vidking-tv
   ```

   (No `https://`, no `.git` — just `user/repo`. TizenBrew resolves the default branch.)
4. Confirm the install. TizenBrew clones the module and caches it locally.
5. Launch **Vidking TV** from the module list.

To update later, re-run the install step (or use TizenBrew's update action) after pushing new commits to the default branch.

### 3. Local serve (desktop check)

You don't need a TV to look at it. Serve the repository root over HTTP — `file://` breaks the relative script loads:

```bash
# from the repository root
npx --yes serve . -l 8123
# or
python -m http.server 8123
```

Then open:

- `http://localhost:8123/app/index.html` — the real app
- `http://localhost:8123/preview.html` — the standalone design preview (desktop-sized mock, useful for reviewing palette and type)

A desktop browser has no native HLS, so `app/hls.min.js` takes over for `.m3u8` sources there. On the TV the platform's native HLS decoder is used instead. Mouse clicks work on desktop; arrow-key focus and the Tizen media keys only exist on the device.

---

## First run

On first launch there is no TMDB key, so the app boots straight into **Settings** with a welcome note.

### 1. TMDB key

1. Get a key from your TMDB account → *Settings → API*.
2. Paste **either**:
   - a **v3 API key** — 32 hex characters, sent as `?api_key=`, or
   - a **v4 Read Access Token** — a JWT beginning with `eyJ`, sent as `Authorization: Bearer`.
   The app picks the transport by the `eyJ` prefix, so paste the raw value with no `Bearer ` in front.
3. Press **Save Key**. The app returns to Home and loads the library.

The key is stored under `vidking.key` and always wins over a baked-in value.

### 2. Playback source

Open **Settings → Playback source** and fill one (or both) fields:

| Field | Value | Notes |
| --- | --- | --- |
| **Stremio addon URL** | e.g. `https://your-addon.example.com` | The app asks TMDB for the title's IMDb id, then calls `<addon>/stream/movie/<imdb>.json` or `<addon>/stream/series/<imdb>:<season>:<episode>.json` and plays the first `http(s)` URL in the response |
| **Direct stream URL** | `https://…/playlist.m3u8` or `https://…/movie.mp4` | Overrides the addon entirely for every title — useful for smoke-testing the player |

Press **Save Source**. Stored under `vidking.addon` and `vidking.direct`.

With nothing configured, the player shows *"No source configured. Add a Stremio addon or a direct stream URL in Settings."* — that's expected, not a bug.

### Or bake the key in (optional, for your own build)

Open `app/config.js`:

```js
window.VIDKING_CONFIG = {
  tmdbKey: "",        // v3 key or v4 read token
  defaultTheme: "noir"
};
```

Both key formats are accepted there too. `defaultTheme` seeds the palette on a device that has never chosen one; a user selection still overrides it.

> Never commit a real key or a personal addon URL to a public repository. `app/config.js` is tracked, so leave `tmdbKey` empty in anything you push.

---

## Controls

| Input | Action |
| --- | --- |
| **Arrow keys** (← ↑ → ↓) | Move focus — geometric nearest-neighbour in that direction |
| **OK / Enter** | Activate the focused control |
| **Back** (`keyCode 10009`, also `461`) | Leave the player if open; otherwise pop one view; do nothing on Home |
| **MediaPlayPause / Play / Pause / Stop** | Registered at boot and declared in `package.json` |
| **MediaFastForward / Rewind / TrackNext / TrackPrevious** | Registered at boot and declared in `package.json` |

Media keys are registered at startup through `tizen.tvinputdevice.registerKeyBatch([...])` so the TV delivers them to the app instead of swallowing them for system playback.

While an `<input>` is focused (Settings fields, Search box) arrow and Enter keys belong to the field; **↓** from the search box jumps into the results grid. In the player, the overlay hides itself after ~4.2 s of inactivity and any arrow press or **OK** brings it back.

---

## Continue Watching

Every title you actually watch gets a progress entry. Home renders **Continue Watching as the first row**, sorted by most recent, each card showing how far you are; selecting one reopens the player at the saved position. Entries vanish once you finish them.

The storage schema, resume thresholds and save cadence are documented in **[`CONTINUE-WATCHING.md`](./CONTINUE-WATCHING.md)**.

Short version:

- Saved under the single `localStorage` key `vidking.progress`.
- Writes are throttled to every 5 s during playback plus one on pause; nothing is written in the first 2 s.
- Resume only when the saved position is past 10 s and the title isn't effectively finished.
- Finished titles (or pressing *Clear Cache & Reload*) drop the entry.

---

## Themes

| Theme | Accent | Character |
| --- | --- | --- |
| **Noir** *(default)* | `#7c5cff` | Near-black canvas, indigo accent, cyan secondary |
| **Cyber** | `#22d3ee` | Cyan accent, violet secondary |
| **Crimson** | `#f43f5e` | Rose accent, warm orange secondary |
| **Amber** | `#f59e0b` | Amber accent, rose secondary |
| **Ocean** | `#3b82f6` | Blue accent, cyan secondary |
| **Emerald** | `#10b981` | Green accent, cyan secondary |
| **Daylight** | `#2563eb` | Light surfaces, dark ink, blue accent |

Themes are CSS custom properties swapped by a `data-theme` attribute on `<html>` and stored under `vidking.theme`.

Design rationale, palette roles and motion rules live in [`DESIGN.md`](./DESIGN.md); canonical values live in [`tokens.css`](./tokens.css).

---

## Troubleshooting

### `401` — TMDB rejected the key

The key was sent and TMDB refused it. Check, in order:

- You pasted the **API Key (v3)** or the **Read Access Token (v4)** — not the truncated *API Read Access Token* field and not the `api_key=…` example from the docs.
- No leading/trailing whitespace. The app trims on save, but a key copied with a line break still fails.
- The key isn't from a deleted TMDB application.
- For v4 tokens: they start with `eyJ`. A v4 token sent as `?api_key=` (or a v3 key sent as a Bearer token) returns 401 — a mangled prefix misroutes the transport.

Fix in **Settings → TMDB key**, replace the value, press **Save Key**.

### Blank / black player

- **No source configured** is the most common cause: the player opens with *"No source configured…"* until you save an addon URL or a direct stream URL.
- A direct `.m3u8` must be a real, reachable HLS playlist. A dead link, a 403 (geo/referer lock) or a page URL that merely *ends* in `.m3u8` produces a blank frame with an error banner.
- The Stremio addon must answer `/stream/...json` with at least one `http(s)` `url`. If TMDB has no IMDb id for the title, the player reports *"no IMDb id on TMDB"*.
- On desktop, confirm `app/hls.min.js` loaded (it sits between `config.js` and `app.js` in `index.html`). On Tizen, native HLS handles `.m3u8` and `hls.js` is not used.
- HTTP vs HTTPS: a `https://` app page cannot play an `http://` stream. Serve the stream over the same scheme.

### No resume / "playback starts from zero"

Resume only applies when the previous session saved more than 10 seconds of progress, and only when it isn't effectively finished (inside the last ~15 s). Anything watched for a few seconds leaves no entry — that's by design. Also:

- Clearing app data or pressing **Clear Cache & Reload** wipes `vidking.progress`.
- A finished title is deleted, not resumed; on a series the player then auto-advances to the next episode, which starts at 0:00.
- Series progress is tied to the season/episode it was saved for — deliberately starting a *different* episode begins at 0:00.
- If the entry exists but the stream restarts, the saved `time` was beyond the new stream's `duration` — a different cut of the same title. Picking a different source fixes it.

### Whole page is empty

- Confirm the module loads `app/index.html`, not `app/`.
- Serve over HTTP; `file://` fails to load `config.js` / `app.js` on some webviews.
- Check the console. An exception before `init()` leaves `#app` empty.
- Verify `index.html` still loads `config.js` → `hls.min.js` → `app.js`, in that order.

### Search returns nothing

Search needs at least one character and ~350 ms of quiet. On a TV, make sure the search field is focused (it is, on entry) and the on-screen keyboard is up. A `401` here is the same key problem as above.

---

## Project structure

```
vidking-tv/
├─ app/
│  ├─ index.html      # shell: #app mount, #toast, script order (config → hls → app)
│  ├─ styles.css      # all app styling; mirrors tokens.css 1:1
│  ├─ app.js          # engine: router, focus, TMDB client, views, native player
│  ├─ hls.min.js      # hls.js bundle — HLS on webviews without native support
│  └─ config.js       # build-time config: tmdbKey, defaultTheme
├─ service/
│  └─ index.js        # optional ad-block proxy service (127.0.0.1:8091)
├─ package.json       # TizenBrew module manifest (packageType/appPath/serviceFile/keys)
├─ manifest.json      # OpenDesign design-system project descriptor
├─ tokens.css         # canonical design tokens (source of truth for values)
├─ preview.html       # standalone design preview, opens in a desktop browser
├─ DESIGN.md          # brand contract, palette, type, motion, agent rules
├─ CONTINUE-WATCHING.md  # progress storage schema + resume rules
├─ QA.md              # manual verification checklist
├─ README.md
├─ LICENSE
└─ .gitignore
```

- `app/index.html` is the entry point declared as `appPath` — keep it at that path.
- `service/index.js` is the module's `serviceFile`; it is only useful if you route playback through a third-party player origin.
- `tokens.css` is not loaded by the app at runtime — `app/styles.css` carries an identical `:root` block. If you change a token, change both (see the agent rules in `DESIGN.md`).
- `manifest.json` is the OpenDesign contract used by design tooling; `id` must match the folder slug.

---

## Publish

From the repository root:

```bash
git init
git add .
git commit -m "Vidking TV 1.0.0 — TizenBrew native-player streaming app"
git branch -M main
git remote add origin https://github.com/YOUR_GITHUB_USER/vidking-tv.git
git push -u origin main
```

If the remote already exists:

```bash
git remote set-url origin https://github.com/YOUR_GITHUB_USER/vidking-tv.git
git push -u origin main
```

Then install on the TV with `YOUR_GITHUB_USER/vidking-tv` exactly as written — no scheme, no `.git` suffix.

Before your first push, confirm:

- `app/config.js` has an empty `tmdbKey` (never publish a key).
- `package.json` `repository.url` points at your real repo.
- The repository is **public** — TizenBrew fetches modules anonymously.

---

## Credits & license

Metadata and artwork by [TMDB](https://www.themoviedb.org/). This product uses the TMDB API but is not endorsed or certified by TMDB.

Streams are supplied by *your* configured addon or direct URL — Vidking TV hosts and serves nothing.

Released under the MIT License — see [`LICENSE`](./LICENSE).
