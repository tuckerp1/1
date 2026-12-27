# Design System — Vidking TV

**Source package:** `nexu-io/open-design/design-systems/linear-app`
**Project id:** `vidking-tv` · **Schema:** `od-design-system-project/v1`
**Tokens:** [`tokens.css`](./tokens.css) · **Manifest:** [`manifest.json`](./manifest.json)
**Applied in:** `app/styles.css` (mirrors the token block 1:1)

Vidking TV takes the Linear design system — near-black canvas, semi-transparent hairlines, restrained accent, weight over colour — and stretches it to a television. Linear was built for a dense desktop app at arm's length; this document describes the same discipline at **ten feet**, where the viewer is three metres back, holding a five-button remote, and cannot read 11 px grey-on-grey.

The result is cinematic rather than utilitarian: the canvas stays dark so posters carry all the colour, one accent carries all the intent, and every interactive target is large, ringed, and reachable with four arrow keys. Two behaviours give it the streaming-service feel: a **Continue Watching row directly under the hero** that resumes playback with one press, and a **native `<video>` player** whose entire control bar is ours rather than an embedded player's.

---

## Atmosphere

**Mood.** A darkened cinema lobby. The room is nearly black; the only light comes from artwork and a single coloured thread that ties the interface together. Nothing glows for decoration. The accent appears on the thing you are about to press and almost nowhere else.

**The 10-foot rationale.** Three constraints drive every decision below:

1. **Distance.** The viewer sits ~3 m from a 55–75" panel. Angular size, not pixel size, is what matters. Body copy is 15 px and nothing that matters is under 13 px; hero titles are 46 px and read as signage, not text.
2. **Input.** There is no cursor, no hover, no scroll wheel. Focus is the only state that exists. It must be unmissable from across a room, so it is a 3 px solid ring in a dedicated `--focus` colour *plus* a 1.07× scale plus a shadow lift — three redundant signals, each legible at distance and each surviving a colour-blind viewer.
3. **Intermittent attention.** People glance at a TV while doing something else. Structure must be readable in under a second: one hero, stacked rows of one thing (posters), one accent per screen. No dashboards, no density, no micro-labels.

**Light and dark.** Noir is the default because the room is assumed dark. Daylight exists for bright rooms and is a genuine palette inversion — light surfaces, dark ink — not a tinted overlay. Both obey the same hierarchy, the same accent role, and the same focus rules.

**Texture.** The canvas is not flat black. Two large, very low-opacity radial gradients (indigo top-left, cyan top-right) sit behind everything at 12–16% opacity, giving depth without pattern. They are fixed atmosphere, not decoration to be replicated per component.

---

## Palette

Colour has exactly three jobs: **canvas** (recede), **ink** (read), **accent** (act). Everything else is a variation on those three.

### Structure tokens (shared by all dark themes)

| Token | Value | Role |
| --- | --- | --- |
| `--bg` | `#08080c` | Page canvas — near-black, never pure `#000` so scrims and shadows still have somewhere to go |
| `--bg-2` | `#0d0d14` | Elevated canvas (sticky bar fades, detail backplate) |
| `--surface` | `#12121c` | Resting component fill: pills, chips, ep rows, setting cards |
| `--surface-2` | `#1a1a28` | Raised/hover fill, inputs, swatch backgrounds, poster placeholder |
| `--text` | `#f4f4f8` | Primary ink — not `#fff`; pure white clips on OLED and vibrates on scrims |
| `--text-dim` | `#9a9aae` | Secondary ink: metadata, kickers, placeholders |
| `--line` | `rgba(255,255,255,0.08)` | Hairline border — the Linear signature; 1 px, never 2 px |
| `--accent-contrast` | `#ffffff` | Ink that sits *on* accent fills |

### Theme accents

Each theme swaps three values only — `--accent` (primary action), `--accent-2` (gradient partner), `--focus` (focus ring). Canvas and ink are inherited from the structure tokens, except Daylight which inverts them.

| Theme | `--accent` | `--accent-2` | `--focus` | Notes |
| --- | --- | --- | --- | --- |
| **noir** *(default)* | `#7c5cff` | `#22d3ee` | `#8b74ff` | Linear indigo + cyan. Focus is a lifted indigo so the ring out-reads the fill. |
| **cyber** | `#22d3ee` | `#8b5cf6` | `#3ee0f5` | Cyan leads, violet supports. Coldest palette. |
| **crimson** | `#f43f5e` | `#fb923c` | `#ff5c77` | Rose with warm orange. Highest energy. |
| **amber** | `#f59e0b` | `#f43f5e` | `#ffb524` | Broadcast amber, rose secondary. |
| **ocean** | `#3b82f6` | `#22d3ee` | `#5b9bff` | Blue with cyan; the calmest blue. |
| **emerald** | `#10b981` | `#22d3ee` | `#2ee6a0` | Green, cyan secondary. |
| **daylight** | `#2563eb` | `#7c3aed` | `#3b82f6` | **Inverts the canvas:** `--bg #f4f5f8`, `--bg-2 #eceef3`, `--surface #ffffff`, `--surface-2 #eef1f6`, `--text #12131a`, `--text-dim #5c6070`, `--line rgba(0,0,0,0.1)`. Blue on white. |

### Accent usage law

- `--accent` is allowed on: primary buttons (as a gradient stop), the active season chip, the active theme swatch border, the brand mark, the hero kicker, the `TV` wordmark suffix, and 1 px accent borders on onboarding notices.
- `--accent-2` **only** appears inside a `linear-gradient(135deg, accent, accent-2)`. It is never a standalone fill.
- `--focus` **only** appears as an outline colour (and the focused-card ring). It must never be a background.
- `--accent` never appears on: body copy, poster titles, metadata, disabled states, or more than one *intent* per screen region.
- Panels are never tinted. Depth is shadow and scrim, not colour wash.

**Halos.** Focus lifts and the primary-button pulse are drawn as box-shadows carrying a 30–42% tint of the accent. That tint belongs in a token (`--accent-glow`), not in a literal. The current stylesheet still writes `rgba(124, 92, 255, …)` — Noir indigo — into `.btn-primary.focused`, `.card.focused .card-poster`, `.btn/.pill/.chip.focused` and the `btnGlow` keyframes, so on Cyber, Crimson, Amber, Ocean and Emerald the halo stays indigo while the fill and ring change. Treat that as the one open token gap: add `--accent-glow` to `tokens.css` and to the `:root` block in `app/styles.css` in the same change, then replace the literals. Until then, no new rule may copy the literal pattern.

**Why gradients.** A flat 46 px button looks inert on a TV. The 135° accent→accent-2 gradient gives the primary action a directional read that survives at distance and reads as "the lit thing" in a dark room. It's the one place Vidking deviates from Linear's flat fills, and it is deliberate.

---

## Typography

**Family.** `Inter, "Segoe UI", system-ui, -apple-system, sans-serif`. Inter is the Linear lineage and is commonly present on Tizen webviews; the fallbacks are metric-adjacent so a missing Inter does not reflow the layout. No second family. No serif. No display face — the posters are the display.

**Scale.**

| Token | Size | Line height | Weight | Letterspacing | Used for |
| --- | --- | --- | --- | --- | --- |
| `--step-hero` | 46 px | 1.02–1.03 | 800 | −0.5 px | Hero title, detail title, settings title |
| `--step-title` | 26 px | 1.2 | 700 | 0 | Section headings inside detail (`Episodes`) |
| `--step-row` | 18 px | 1.2 | 700 | 0.2 px | Row titles (`Trending Now`, `Popular TV`) |
| `--step-body` | 15 px | 1.55–1.6 | 600 | 0 | Overviews, metadata, pill labels |
| `--step-small` | 13 px | 1.4–1.5 | 700 | 2.5 px (uppercase) | Kickers, badges, ep subtitles |

**Weights.** 800 for titles and brand, 700 for row titles / labels / buttons, 600 for body and metadata. There is no 300–500 text anywhere: thin strokes disappear through scrims and compression on TV panels. (Linear's 400/510/590 ladder compresses to 600/700/800 here for the same reason it exists *at all* — legibility band, not taste.)

**Case and tracking.** Everything actionable is sentence case. Uppercase is reserved for the hero kicker (`FILM · TRENDING`), labels (`TMDB KEY`), and the badge layer — always with positive tracking (2.5 px) because uppercase at 13 px closes up otherwise. The brand wordmark is the exception: `VIDKING` at 20 px / 800 / 3 px tracking, with `TV` in accent.

**Truncation.** Card titles clamp at 2 lines (`-webkit-line-clamp`). Episode subtitles clamp at 2 lines. Hero/detail overviews are cut by character count (260 / full) at the data layer, not by `line-clamp`, so the scrim always has a predictable height.

**Numbers.** Ratings are always prefixed with `★` and one decimal (`★ 7.4`) — the glyph does the work of a label, which removes a whole text string from the card.

---

## Layout and spacing rhythm

**The grid is a horizontal band system.** Content lives in full-bleed rows; text inside a row is inset by the **64 px gutter**. There is no centred column on Home — the TV is not a document.

| Unit | Value | Applied to |
| --- | --- | --- |
| Side gutter | **64 px** | Hero body, row title, settings/search padding |
| Top bar padding | 20 px 48 px | Sticky top bar (wider bleed than content so it reads as chrome) |
| Row block | 30 px top, 8 px bottom | Vertical rhythm between rows |
| Row track | 8 px 64 px 26 px | Poster row inset — the 8 px top inset leaves room for the focus scale |
| Card | 188 × 282 px, 18 px gutter | Poster card in a row (2:3 poster at 1×) |
| Poster grid | 180 px min, 22 px bottom | Search results, `auto-fill` |
| Hero | `min-height: 46vh` | Roughly half the panel; text baseline sits in the lower third |
| Detail backplate | 70% height, opacity 0.5 | Backdrop behind the detail title |
| Footer spacer | 80 px | Lets the last row clear the bottom edge |

**Row order is fixed.** Home is always: **hero → Continue Watching → Trending Now → Popular Movies**. Continue Watching sits directly under the hero because a returning viewer's most likely intent is "put me back where I was", not "show me something new". It is omitted entirely (hero drops to first element) when the history list is empty — never rendered as an empty row with a title.

**Radius ladder.** `--radius 14px` (posters, buttons, chips' containers, ep rows, setting inputs) · `--radius-lg 20px` (search bar, setting groups, skeleton blocks) · `--radius-pill 999px` (topbar pills, season chips, player buttons, badges, toast). Nothing is square except the player; nothing is a circle except theme dots and the brand mark's 12 px softening.

**Spacing rule of thumb.** Outer rhythm is ~30 px; intra-component padding is 12–26 px; gutters between siblings are 12–18 px. Never introduce a spacing value that isn't 2 × an existing one — the scale is 8, 12, 14, 18, 20, 26, 30, 40, 48, 60, 64.

**Focus-safe margin.** Because `.card.focused` scales 1.07 and its poster a further 1.04, a focused card grows ~6–9 px on every side. Row tracks carry 8 px top padding and 26 px bottom padding specifically so the scaled ring never clips against the section above or the scroll container edge. Any new row must keep that headroom.

**Back behavior is layout.** Every non-root view has a visible exit: a `Back` ghost button on detail, a `◀ Back` in the player overlay, and the hardware Back key wired to the same stack pop. A view that can only be left by the remote is a bug.

---

## Components

### Top bar

Sticky, 40 z-index, `linear-gradient(180deg, var(--bg), transparent)` so it dissolves into content scrolled beneath it rather than drawing a border. Left: brand (42 px rounded-square `VK` mark on the accent gradient, 12 px radius, plus the `VIDKING TV` wordmark). Right: a pair of `pill` buttons — **Search**, **Settings** — 12 px 22 px, pill radius, `--surface` fill, 1 px `--line` hairline, 600 weight.

The bar is chrome, not content: it never contains data, never changes height, and its buttons are the only two permanently focusable targets outside the current view.

### Hero

Full-bleed backdrop (`w1280`) at `background-position: center 22%`, covered by `--hero-scrim` — a 90° gradient from 94% opaque canvas at the left to fully transparent at 78%. The scrim is what makes 46 px type readable over arbitrary artwork; it is not optional and its stops are part of the palette for a reason (Daylight re-declares it in light values).

Content stack, max-width 760 px, bottom-aligned: **kicker** (`FILM · TRENDING`, small/uppercase/accent) → **title** (hero step, 800) → **meta** (`2024 · ★ 7.4`, dim) → **overview** (body, max 640 px, 260 chars) → **actions**. Primary action is a gradient `▶ Play`; secondary is a `btn-ghost` **More Info**. The hero is chosen as the first trending item that has both a backdrop and an overview — a hero without copy is a wall of art with dead space under it.

### Poster card

188 × 282 px frame, 14 px radius, `overflow: hidden`, `--surface-2` placeholder, `--shadow` at rest. Inside: the poster (`w342`, `object-fit: cover`), an optional rating badge pinned 8 px top-right (pill, 62% black, 12 px / 800), and below the frame a 2-line clamped title at 14 px / 600 with 10 px gap.

**Focused state** is three signals at once: the card scales 1.07 and lifts to `z-index: 6` so it overlaps neighbours, the poster inside scales a further 1.04 (≈1.10 combined zoom) and draws a 3 px `--focus` ring plus a `0 20px 50px` lift and a 40 px accent halo, and the shared focus outline sits at 3 px offset. The scale is split across card and poster deliberately: the infinite ken-burns animation runs on `.card-poster img`, so putting the focus transform on the poster element keeps the art's own animation alive instead of overriding it. Cards are the most-pressed component in the app, so they're the most obvious thing on screen when focused. Missing posters degrade to a dim title block, never an empty rectangle.

### Continue Watching card

The continue card is a poster card plus three additions that must read at three metres: a **progress bar**, an **episode tag**, and a **resume pill** on the most recent item.

| Part | Spec |
| --- | --- |
| Progress bar | Pinned to the poster's bottom edge, full bleed: `height: 4px`, track `rgba(255,255,255,0.22)`, fill `linear-gradient(90deg, var(--accent), var(--accent-2))`, right end rounded `0 2px 2px 0`. Width is the watched fraction, written inline by JS. |
| Episode tag | Bottom-left *above* the bar (`bottom: 14px`), 11 px / 700 / uppercase / 1 px tracking, `rgba(255,255,255,0.84)`, over the poster shade. Films use the year instead. |
| Resume pill | Top-left, `linear-gradient(135deg, accent, accent-2)`, white ink, pill radius, `5px 11px`, 11 px / 800 / uppercase / 1.2 px tracking, `0 6px 18px rgba(0,0,0,.45)`. **Exactly one per row** — on the most recently touched item — so the row still has a single intent. |
| Sub-line copy | `S1 E4 · 12m left` — season/episode first, remaining time second, always a middle dot separator. Films: `2024 · 46m left`. Remaining time is `ceil((duration − position) / 60)` computed at render, never a stored string. Minutes only; never `0m`, floor at `1m`. |
| Title | Same 14 px / 600 two-line clamp as the poster card. |

The bar is a **state indicator, not a control**: it is never focusable, never clickable, and carries no hover state. A remote lands on the card; the card plays.

Buttons, pills and chips take the same idea at a smaller amplitude — **scale 1.03** plus a 2 px surface ring and a 14 px glow — and episode rows and theme swatches get the ring and glow **without** scaling, because a list row that grows re-flows the list.

### Buttons

Three variants, all ≥ 44 px tall, all pill or 14 px radius:

- **Primary** — `linear-gradient(135deg, var(--accent), var(--accent-2))`, `--accent-contrast` ink, ambient `0 10px 34px rgba(0,0,0,.45)`, 15 px 30 px padding, 16 px / 700 label. One per action group. It carries a slow **3.4 s glow pulse** — a box-shadow that expands from 0 to 9 px of fading accent halo — so the single most important action on screen reads as "alive" from across the room. On focus the pulse stops and is replaced by a steady 2 px `--focus` ring plus a 40 px accent glow; a pulsing element under a focus ring fights itself.
- **Ghost** — `--surface` fill, `--line` hairline, `--text` ink. Back buttons, Clear Cache, secondary actions.
- **Pill** — topbar-only, 12 px 22 px, `--surface`.

Hover brightens (`filter: brightness(1.08)` or lift to `--surface-2`); focus draws the ring. Buttons grow at most 1.03 on focus; only cards go further, and only via the card/poster split.

Also in the small-control family: **season chips** (pill, `--text-dim` on `--surface`, active = accent fill + `--accent-contrast` ink) and **theme swatches** (14 px 18 px grid cells with an 18 px accent dot and a 2 px accent border when active).

### Native player and control bar

The player is a fixed `#000` stage at 100 z-index with a real `<video>` element filling it. There is no third-party iframe anywhere in the app: Vidking links are resolved at the data layer and the stream is handed to the native element, so every control on screen is ours and the remote drives the media element directly rather than an embedded player's DOM.

**Chrome layout.** Two scrims, top and bottom, with the middle of the screen left as a live video surface (`pointer-events: none` on the container, `auto` on the bars):

- **Top strip** — `◀ Back` pill, then title (22 px / 800, white) over a dim subtitle (`Season 2 · Episode 5`, or the year for films), on a downward black scrim.
- **Bottom strip** — the control bar, left to right: **play/pause**, **seek**, **time**, **fullscreen**. Episode navigation (`⏮ Prev`, `Next ⏭`, `Episodes`) sits right-aligned above the bar on the same scrim.
- **Auto-hide** — chrome fades out after 4.2 s of no input; any arrow or OK press reveals it and re-arms the timer. The cursor never appears — there is no cursor.

**Control bar spec.**

| Element | Spec |
| --- | --- |
| Play / pause, fullscreen | 44 px circles, `rgba(255,255,255,0.08)` fill, 1 px `rgba(255,255,255,0.18)` ring, white glyph. Pressed state swaps the glyph, never the geometry, so the bar cannot reflow mid-play. |
| Seek track | Full-flex, 4 px `rgba(255,255,255,0.2)` track on a 20 px hit area (the hit area is invisible; touching the track is what matters at distance). |
| Buffered segment | `rgba(255,255,255,0.32)`, same 4 px, drawn under the played fill. |
| Played fill | `linear-gradient(90deg, var(--accent), var(--accent-2))`, 200 ms linear on `width` — the only place a width transition is allowed, because it tracks continuous playback and does not reflow layout siblings. |
| Knob | 12 px white circle at the fill head, `0 0 0 4px` accent halo, follows `left` in percent. |
| Time | 13 px / 700, `rgba(255,255,255,0.8)`, `font-variant-numeric: tabular-nums`, right-aligned, minimum 118 px wide so the digits do not jitter. Format `m:ss / m:ss`. |
| Focus | **White** 3 px ring at 2 px offset on every control, plus a 12 px accent halo. White rather than `--focus` because the background there is video, not canvas — the theme accent can vanish against arbitrary footage. |

**Left/Right on the seek bar** is a 10 s scrub; **Left/Right elsewhere** moves focus. The distinction is carried by focus position, never by a mode key.

### Supporting components

**Toast** — fixed bottom-centre pill, `--surface-2`, `--shadow`, 200 z-index, 2.6 s, `aria-live="polite"`. Status only ("Key saved", "Theme: cyber"), never an error the user must act on.

**Skeleton** — hero block + two row blocks with a 1.2 s shimmer (`background-position` sweep across `surface → surface-2 → surface`). Shown on every view entry so the screen is never empty while TMDB responds.

**Error block** — `⚠`, a 26 px title, a dim message, and always an **Open Settings** primary button. Errors are actionable in one press; the message text comes from the error mapper (`401`, `404`, `NO_KEY`).

**Onboarding note** — `--surface-2` card with a 1 px `--accent` border, shown above Settings on first run.

---

## Motion

Motion exists to explain **what just happened** and **where focus went**. It never performs.

| Token | Value | Applied to |
| --- | --- | --- |
| `--motion-fast` | **120 ms** `ease` | Focus ring, card scale, button/pill hover. The felt-instant band. |
| `--motion-row` | **280 ms** `ease` | Row reveal, overlay fade, toast slide, theme canvas cross-fade. The perceivable band. |

**Focus transition (120 ms).** `.focusable` transitions `transform` and `box-shadow` at `--motion-fast`. A remote press must feel like cause and effect, not animation: at 120 ms the lift is already there when the eye arrives. Scale and shadow ease together so the card "lifts" rather than "pops". `outline` itself is **not** transitioned — it appears in the first frame, which is what makes fast remote-spamming feel instant.

**Staggered entrances.** Cards enter on first paint with `.reveal` — a `revealUp` keyframe (opacity 0→1, `translateY(18px)`→0) at **0.5 s** on `cubic-bezier(0.2, 0.7, 0.2, 1)`, with an inline `animation-delay` of `index × 35ms` assigned by JS. A row of ten posters therefore lands across ~800 ms of stagger ramp, reading as a composed reveal instead of ten images flashing. Two rules keep it honest: `animation-fill-mode: backwards` (never `forwards`) so the element returns to base styles and the focus transform still applies afterwards, and the stagger fires on view entry only — Back does not replay it.

**Resume progress.** The Continue Watching bar is the one width value that moves on data change rather than on input: it eases `width` at `--motion-row` (280 ms) when a new position is written, so a returning viewer sees the bar creep forward rather than snap. Bars never animate on first paint — the entrance stagger carries the card in, the filled width is already correct when it lands. The native player's seek fill is the exception at 200 ms linear (see the control bar table) because it tracks continuous playback.

**Hero aurora drift.** The hero carries a `.hero-aurora` layer: three blurred radial gradients (accent, accent-2, near-black) at `blur(32px) saturate(1.2)` and 60% opacity, animated `auroraDrift` **16 s** `ease-in-out` alternating between `translate3d(-3%,-2%,0) scale(1.05)` and `translate3d(4%,3%,0) scale(1.18) rotate(6deg)`. It gives a headline still the sense of a lit, moving room without touching the backdrop image or the type. It sits under the scrim (`z-index: 1`) and above the still.

**Poster ken-burns.** Every poster image runs `kenBurns` — **14 s** `ease-in-out` alternating, `scale(1)` → `scale(1.06)`. A wall of perfectly static rectangles reads as a screenshot; a 6% creep reads as film. Because the animation lives on the `img`, the card and poster can still be scaled by focus without killing it (hence the split 1.07 / 1.04 focus transform).

**Glow pulse.** The primary button pulses on `btnGlow`, **3.4 s** `ease-in-out` infinite — a halo expanding 0 → 9 px. It is the only element on the screen allowed to breathe unprompted; there is one primary action per region by rule, so there is at most one pulse visible.

**Reduced motion.** `@media (prefers-reduced-motion: reduce)` switches off `animation` on `.reveal`, `.card-poster img`, `.hero-aurora` and `.btn-primary`, forces revealed cards back to `opacity: 1; transform: none`, removes the `transition` on `.focusable` and `.card-poster`, drops smooth scrolling from `#app`, and shortens the player overlay to a flat 120 ms opacity cut. The skeleton shimmer and toast motion are decorative and are suppressed the same way. Focus must remain fully visible with no transition — the ring is a state, not an animation.

**Never animate:** layout properties (width/height/top/left), scrim opacity during scroll, or the player iframe. Only `transform`, `opacity`, `box-shadow` and `filter`, on compositor-friendly paths, with `-webkit-` twins on every keyframe and animation — the target webview is Chromium 47-class.

---

## Depth and elevation

Depth is communicated by **shadow and scrim**, never by border colour or panel tint. There is no `--elevation-3`; there are four actual layers and they are honest.

| Level | Mechanism | Components |
| --- | --- | --- |
| 0 | Canvas + dual radial atmosphere | `body` |
| 1 | `--shadow: 0 18px 50px rgba(0,0,0,0.5)` | Poster frame at rest, toast |
| 2 | Scaled card + `0 16px 44px` + ring | Focused poster card (`z-index: 6`) |
| 3 | Sticky bar with vertical fade, `z-index: 40` | Top bar (no shadow — it dissolves) |
| 4 | Fixed `#000` stage, `z-index: 100` | Player + overlay |
| 5 | Fixed toast, `z-index: 200` | Status messages |

**Scrims are the primary depth tool.** Three of them: `--hero-scrim` (90° canvas → transparent, hero legibility), the detail backplate gradient (`180° rgba(bg,0.3) → bg 70%`), and the player's two black strips. Scrims are derived from the canvas token so Daylight inverts correctly — never hard-code a black gradient into a light theme.

**Brand mark and primary buttons** carry their own ambient glow (`0 8px 26px` / `0 10px 34px` at ~45% black) rather than a border. On a dark canvas, a coloured shadow at low opacity reads as "lit from within" — the Linear trick — while a border would read as a box.

**Hairlines, not dividers.** `--line` at 8% white is the only border value. It separates resting surfaces from the canvas without outlining them. Two-pixel borders are a failure mode; use a fill step (`--surface` → `--surface-2`) instead.

---

## Do's and Don'ts

### Do

- **Do** keep one accent intent per region. One primary button per hero, one active chip per season row, one active swatch per theme grid.
- **Do** express focus with outline **and** scale **and** lift, and give every new component a `.focusable` ring in `--focus`.
- **Do** pull every hex, radius, duration and spacing value from `tokens.css`. If it isn't there, add it there first.
- **Do** keep text ≥ 13 px and body at 15 px; when in doubt, go up, not down.
- **Do** let artwork carry colour — poster and backdrop are the only saturated full-bleed elements on screen.
- **Do** leave 8 px of headroom in any row that contains scaled cards, and a footer spacer on scrollable views.
- **Do** give every view a visible exit and wire hardware Back (`10009` / `461`) to the same action.
- **Do** degrade: no poster → titled placeholder; no key → onboarding Settings; TMDB failure → actionable error block.

### Don't

- **Don't** inject a third-party iframe or embed for playback. The stage is a native `<video>`; the player contract is `stream → media element`, nothing else.
- **Don't** add a second accent, a third typeface, or a coloured panel fill.
- **Don't** use `--accent-2` outside a gradient, or `--focus` as anything but an outline.
- **Don't** animate layout properties, add per-card hover-only states, or rely on hover for anything a remote can't reach. Ambient motion (aurora, ken-burns, glow pulse) is the exception and is capped at loops that never exceed a 6% scale or a 9 px halo.
- **Don't** use text below 13 px, weight below 600, or uppercase without positive tracking.
- **Don't** taint dark-theme scrims with hard-coded `#000` / `rgba(0,0,0,…)` values that will break Daylight.
- **Don't** introduce a spacing value outside the established ladder (8/12/14/18/20/26/30/40/48/60/64).
- **Don't** put borders on primary buttons or shadows on the top bar — each has a different depth mechanism.
- **Don't** replay entrance stagger when returning to a view via Back.
- **Don't** load `tokens.css` at runtime and assume the app mirrors it — `app/styles.css` carries its own copy and both must change together.

---

## Agent rules

These are binding for any agent editing this project.

1. **`tokens.css` is the contract.** It is the single source of truth for colour, radius, motion, shadow, type scale and font stack. `app/styles.css` carries an identical `:root` block and theme override set; the two are edited in the **same change** and must stay byte-comparable in intent.
2. **Never invent a value in a component.** No literal hex, px radius, px duration or ad-hoc spacing inside a rule. If a new token is genuinely required, add it to `tokens.css`, to the `:root` block in `app/styles.css`, and — if it changes a documented rule — to this `DESIGN.md`, all in one commit.
3. **One palette per theme, seven themes total.** Theme ids are `noir | cyber | crimson | amber | ocean | emerald | daylight` and must match `data-theme` values in `tokens.css`, `app/styles.css`, `preview.html` and the `THEMES` array in `app/app.js`. Adding a theme means adding all four plus a row in this document's palette table.
4. **Respect the target.** Tizen webviews are Chromium 47-class. Avoid `inset`, `aspect-ratio`, `color-mix`, `:is()`, container queries and subgrid on critical paths. Use `transform`/`opacity` for motion only.
5. **Focus is a first-class requirement.** Any element a remote can land on gets `.focusable`, a `--focus` outline at 3 px / 3 px offset, and must not shift layout when focused (cards excepted, at 1.07× — 1.04 poster on top — with reserved headroom).
6. **Do not touch the player contract.** The stage is a fixed `#000` surface with a native `<video>` filling it (`playsinline`, no external embed, no shadow player). All chrome is ours: play/pause, seek, time, fullscreen, episode nav. Resume position is persisted per item and the Continue Watching row reads the same store — never fork the two sources.
7. **Continue Watching is a contract too.** The row renders first, uses `S1 E4 · 12m left` copy, a 4 px accent progress bar, and exactly one resume pill. An empty history removes the whole row rather than showing a title with no cards.
8. **README and this file move together.** A change to install flow, controls, themes, the player contract or troubleshooting steps updates `README.md`; a change to palette, type, spacing, motion or component structure updates `DESIGN.md`.
9. **Keep `manifest.json` honest.** `id` must equal the folder slug (`vidking-tv`), `source` must remain `nexu-io/open-design/design-systems/linear-app`, and `tokens`/`design` must point at real files.
10. **Attribution stays.** The Linear source package is credited here and in `manifest.json`. Don't strip it when adapting.
11. **Accessibility floor.** `outline: 0` appears only on `.focusable` elements that immediately draw their own ring; the focused state must remain visible with `prefers-reduced-motion: reduce`; status messages use `role="status" aria-live="polite"`; images carry `alt=""` because titles are adjacent and duplicating them would double-announce.
