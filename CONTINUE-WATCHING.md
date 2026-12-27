# Continue Watching & resume

Vidking TV remembers where you stopped and turns that into the first row on Home plus a resume point in the player. There is no server and no account — everything lives in the app's `localStorage`.

---

## 1. Storage key

Progress is stored under exactly one key:

```
vidking.progress
```

Its value is a **JSON object used as a map**. One entry per title, keyed by `"<type>:<id>"`:

```json
{
  "movie:693134": {
    "type": "movie",
    "id": 693134,
    "title": "Dune: Part Two",
    "poster": "/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg",
    "backdrop": "/xOMo8BRK7PfcJv9JCnx7s5hj0PX.jpg",
    "season": 0,
    "episode": 0,
    "time": 4213.5,
    "duration": 9962.0,
    "updated": 1766870400000
  },
  "tv:1399": {
    "type": "tv",
    "id": 1399,
    "title": "Game of Thrones",
    "poster": "/1XS1oqL89opfnbLl8WnZY1O1uJx.jpg",
    "backdrop": "/suopoADq0k8YZr4dQXcU6pToj6s.jpg",
    "season": 2,
    "episode": 5,
    "time": 1543.0,
    "duration": 3300.0,
    "updated": 1766871000000
  }
}
```

### Field reference

| Field | Type | Meaning |
| --- | --- | --- |
| *(map key)* | string | `"<type>:<id>"` — e.g. `"movie:693134"`, `"tv:1399"`. `type` is the same string as the `type` field; `id` is the numeric TMDB id. |
| `type` | `"movie"` \| `"tv"` | Media kind, as used by the TMDB routes and the stream resolver. |
| `id` | number | TMDB id. |
| `title` | string | Display title captured at save time (`title` or `name` from TMDB). Rendered on the card; survives even if TMDB later fails. |
| `poster` | string | **TMDB path only**, not a full URL — e.g. `"/x.jpg"`. Rendered with `https://image.tmdb.org/t/p/w342`. Empty string when TMDB reported none. |
| `backdrop` | string | **TMDB path only**, e.g. `"/x.jpg"`. Prefixed with `w1280` where a wide still is wanted. Empty string when absent. |
| `season` | number | Current season for series; `0` for movies. |
| `episode` | number | Current episode for series; `0` for movies. |
| `time` | number | Current playback position, **seconds** (fractional, straight from `video.currentTime`). |
| `duration` | number | Total media length in seconds; `0` when the media never reported a finite duration (live streams, broken metadata). |
| `updated` | number | `Date.now()` epoch milliseconds at the last write. Sole sort key for the Home row. |

> The map key deliberately omits season/episode: a series keeps **one** entry, and `season`/`episode` inside the value point at the episode you were last watching. Watching another episode overwrites that entry in place.

Everything else in the app is namespaced the same way: `vidking.key`, `vidking.theme`, `vidking.addon`, `vidking.direct`, `vidking.adblock`.

---

## 2. When progress is saved

Writes happen from the native `<video>` element (`#vk-video`) inside `wirePlayer()`:

- **During playback** — on `timeupdate`, throttled to **at most one write every 5 seconds**. The throttle is a timestamp comparison (`now - lastSave >= 5000`), so a long session produces a steady trickle of writes, never one per frame.
- **On pause** — an immediate write (the throttle is bypassed), so leaving mid-scene records the exact frame.
- **Skipped entirely** when:
  - `video.currentTime < 2` — the first couple of seconds are noise from pre-roll, buffering and seeks to 0; nothing is persisted before that, which is also why a "peek" at a title doesn't pollute the row.
  - `duration` is unknown (`NaN` / not finite) — there'd be no way to compute a percentage or to know when the title is finished.

Each write:

1. Reads the map from `vidking.progress` (missing, unparsable, non-object or array → treated as `{}`).
2. Builds/replaces the `"<type>:<id>"` entry with the current fields, coercing every numeric field through `Number(x) || 0`.
3. Sets `updated = Date.now()`.
4. Serialises the whole map back.

Writes are wrapped in `try/catch`; a full or disabled storage quota silently degrades to "no resume" rather than breaking playback.

---

## 3. When playback resumes

Opening a title whose entry passes the resume test seeks `video.currentTime = saved.time` once, on `loadedmetadata`, and toasts `Resuming from <m:ss>`.

The test:

```
saved.time > 10  &&  (!saved.duration || saved.time < saved.duration - 15)
```

- **`saved.time > 10`** — below ten seconds, resuming is indistinguishable from starting over, so it isn't offered.
- **`saved.time < saved.duration - 15`** — within the last fifteen seconds the title is treated as finished; you'd rather see the beginning than 8 seconds of credits.
- **`!saved.duration`** — a stored `0` means the duration was never known, so the "finished" half of the test is skipped and any position past 10 s resumes.

For series there is one extra gate: the entry must describe the **same season and episode** you just opened. A saved `S1E4` progress does not seek when you deliberately start `S1E5` — that episode begins at 0:00. A movie entry always matches.

If the test fails, playback starts at 0 (and, if the entry was finished, no row card is shown).

---

## 4. When progress is deleted

- **On `ended`** — the entry is removed from the map and the map rewritten. On a series the TV then auto-advances to the next episode, which starts a fresh entry at 0.
- **On "Clear Cache & Reload"** (Settings) — the app clears its stored keys and reloads; `vidking.progress` goes with it. Clearing site/app data through the TV's own settings does the same.
- **Implicitly, on display** — finished entries are filtered out of the Home row even if a stale record lingers (see below). They are not re-saved, so the next finish/clear removes them.

---

## 5. The Home row

`Continue Watching` is rendered as the **first** section of the Home view, above *Trending Now*.

Construction:

1. Parse `vidking.progress`; drop anything unparsable.
2. **Exclude finished items**: `time <= 2`, or `duration > 0` and `time >= duration - 15`.
3. Sort by `updated` **descending** — most recently watched first.
4. Render each as a card: poster path → `w342` image, the saved title, a progress bar (`min(99, round(time/duration*100))` %, omitted when duration is unknown), and a sub-line — `left` minutes for a movie, `S<n> E<n> · <left>m left` for a series.
5. Selecting a card re-enters the player with the saved `type`/`id`/`season`/`episode`; the resume test in §3 decides whether it seeks.

If nothing passes the filter, the row is omitted entirely — an empty "Continue Watching" header is worse than no row.

---

## 6. Inspecting it by hand

On a desktop browser with the app served over HTTP:

```js
// DevTools console
JSON.parse(localStorage.getItem("vidking.progress") || "{}");
```

To simulate a resume mid-title:

```js
var p = JSON.parse(localStorage.getItem("vidking.progress") || "{}");
var e = p["movie:693134"];
if (e) { e.time = 1800; e.updated = Date.now(); }
localStorage.setItem("vidking.progress", JSON.stringify(p));
location.reload();
```

To wipe progress without touching the TMDB key or theme:

```js
localStorage.removeItem("vidking.progress");
location.reload();
```

On a Tizen TV there is no DevTools console — verify through the UI instead (see the resume section of [`QA.md`](./QA.md)).

---

## 7. Known limits

- **Storage is per-origin and per-device.** TizenBrew caches modules locally; progress does not follow you between TVs and is lost on app-data reset.
- **No cross-episode history.** One series = one entry, so the row can't show "S2E4 and S2E5 in progress" simultaneously.
- **`time` is stream-relative.** If a source change serves a different cut (different intro length, different total `duration`), the saved position may land somewhere unexpected; the finished-check still prevents a resume at the very end.
- **No quota management.** A few hundred entries is well under typical `localStorage` limits, but nothing prunes old entries except finishing them or clearing data.
