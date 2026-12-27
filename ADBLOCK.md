# Ad Block — how it works, and the reliable fallback

## Why it is not a Chrome extension

A Samsung Tizen webview cannot load Chrome/CRX extensions — there is no extension
runtime in `tizen.tvinputdevice`/webview land. So "add uBlock Origin" is done the
same way TizenTube integrates SponsorBlock: an **in-origin blocker injected into
the page**, running as the page's own JavaScript. This app applies that pattern to
the vidking player.

## What ships

| Piece | File | Role |
| --- | --- | --- |
| Proxy + injector | `service/index.js` | TizenBrew `serviceFile`. Runs on `127.0.0.1:8091`. Serves the player through `/vk?src=<url>` and injects the blocker; reverse-proxies every other path to `player.vidking.ws` so the player stays same-origin (no CORS). |
| In-origin blocker | inlined in `service/index.js`, served at `/vk-adblock.js` | **Kills every `window.open` popup** (returns `null`), blocks `target=_blank` / ad-host anchors, wraps same-origin child frames' `open`, blocks a host list of ad/tracker domains on `fetch`/`XHR`/`sendBeacon`, and removes ad `<iframe>/<script>/<img>` via a `MutationObserver`. |
| App switch | `app/app.js` → Settings → **Ad Block** | When ON, the player probes the proxy and, if alive, routes the iframe through `/vk`. If the proxy isn't running, playback stays direct. |

It is **default ON**, with a one-tap toggle in Settings.

## The pop-under gate

The player opens ad tabs on click via `window.open` (the "click 3–4 times and it
plays" gate). A cross-origin parent cannot override that call — a **sandbox** was
tested and the player's `sbx.js` catches it (request to `/sandbox.php` → 403), so
sandboxing is not an option. The only place the call can be overridden is the
player's own origin, which the proxy provides: the injected blocker sets
`window.open` to return `null`, so the gate has nothing to open while playback
still proceeds.

**Deployment note:** TizenBrew fetches `serviceFile` from
`https://cdn.jsdelivr.net/<user>/<repo>/service/index.js`, so the proxy only runs
once `service/index.js` is pushed to the GitHub repo the module is installed from
(jsDelivr caches — use a new commit/tag if the old one sticks).

## The honest limit

The vidking player ships `disable-devtool.js` and `sbx.js` guards that blank or
redirect the page when they detect an automated/headless browser. That defeats
verification under automation (and can fight proxying in general). If a title
shows a **black screen** with Ad Block ON:

1. Settings → **Ad Block → OFF** (plays the unmodified player), or
2. use the DNS method below, which blocks ad domains before the player ever
   loads them and does not touch the player's HTML.

## The reliable method — blocking DNS (blocks ads inside the player too)

The strongest, no-arms-race way to kill ads on a TV is to point the TV's DNS at
an ad-filtering resolver. It blocks ad/tracker domains for **every** app,
including the vidking player's pop-unders and ad scripts.

### AdGuard DNS (free, no account)

- Primary: `94.140.14.14`
- Secondary: `94.140.15.15`

### NextDNS (free tier, per-device profile)

- Create a profile at `nextdns.io`, then use the two IPs it gives you
  (they look like `45.90.x.x`), or the DoH hostname it shows.

### Set it on the TV

1. **Settings → Support → Device Care → Network → Network Status** (path varies by model) → **IP Settings**.
2. **DNS mode → Enter manually**.
3. Primary DNS = `94.140.14.14`, Secondary = `94.140.15.15`.
4. **OK**, then reconnect the network.

### Extend the in-app list

The block list lives in the `BLOCK` regex at the top of `service/index.js`.
Add hosts there (escaped, `host\\.tld`) to extend client-side blocking without a
proxy rebuild.
