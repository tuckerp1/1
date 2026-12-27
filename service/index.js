/*
 * Vidking TV — ad-block proxy service (TizenBrew module `serviceFile`).
 *
 * TizenBrew fetches this file as a single script from jsDelivr and runs it in a
 * Node vm context with `require` available. So this file is self-contained:
 * only Node built-ins, and the in-origin blocker is inlined below.
 *
 * What it does:
 *   1. Serves the player HTML through  /vk?src=<player url>  and injects the
 *      ad-block client before </head>.
 *   2. Serves that client at  /vk-adblock.js.
 *   3. Reverse-proxies every other request to player.vidking.ws so the player's
 *      relative assets + API calls stay same-origin through the proxy (no CORS).
 *
 * The client then runs in the player document's origin and blocks ad hosts at
 * the fetch / XHR / beacon / popup / DOM layer — the same shape TizenTube uses
 * for its SponsorBlock integration, applied to the vidking player origin.
 *
 * Runtime: Node with `http`, `https`, `url` only. Listens on 127.0.0.1:8091.
 */
"use strict";

var http = require("http");
var https = require("https");
var URL = require("url").URL;

var PORT = 8091;
var PLAYER_HOST = "player.vidking.ws";
var UA = "Mozilla/5.0 (SMART-TV; Linux; Tizen 6.0) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/2.1 Chrome/76.0 Safari/537.36";

/* ---- in-origin ad blocker (runs inside the proxied player document) ---- */
var ADBLOCK_CLIENT = `(function () {
  "use strict";
  var BLOCK = /(^|\\.)(doubleclick\\.net|googlesyndication\\.com|googleadservices\\.com|adservice\\.google\\.[a-z.]+|amazon-adsystem\\.com|adsystem\\.com|adnxs\\.com|taboola\\.com|outbrain\\.com|popads\\.net|propellerads\\.com|popcash\\.net|onclickads\\.net|adsterra\\.com|exoclick\\.com|juicyads\\.com|trafficjunky\\.com|realsrv\\.com|tsyndicate\\.com|mgid\\.com|zergnet\\.com|revcontent\\.com|adroll\\.com|criteo\\.com|rubiconproject\\.com|pubmatic\\.com|openx\\.net|smartadserver\\.com|3lift\\.com|casalemedia\\.com|moatads\\.com|serving-sys\\.com|doubleverify\\.com|scorecardresearch\\.com|quantserve\\.com|adcolony\\.com|applovin\\.com|vungle\\.com|chartboost\\.com|inmobi\\.com|adsafeprotected\\.com|adform\\.net|teads\\.tv|spotxchange\\.com|yieldmo\\.com|sharethrough\\.com|adkernel\\.com|adpushup\\.com|ezoic\\.net|media\\.net|bidsystem\\.com)$/i;
  var PLAYER = "player.vidking.ws";
  var stats = { blocked: 0 };

  function hostOf(u) { try { return new URL(u, location.href).hostname; } catch (e) { return ""; } }
  /* domains actually observed on the wire from this player + common ad-tech */
  var AD_HOSTS = [
    "alcmpn", "bluecava", "liadm", "lijit", "sharethis", "rezync", "crwdcntrl",
    "ozlinedsp", "stellarconductornexus", "rkdms", "alocdn", "ipredictive",
    "addthis", "rfihub", "pippio", "mrktmtrcs", "yetansd", "newshinyd",
    "dtscdn", "dtssrv", "onaudience", "tapad", "securedvisit", "clickagy",
    "histats", "google-analytics", "googletagmanager", "cloudflareinsights",
    "adnxs", "taboola", "outbrain", "popads", "propellerads", "adsterra",
    "doubleverify", "scorecardresearch", "quantserve", "criteo", "rubiconproject",
    "pubmatic", "openx", "smartadserver", "moatads", "serving-sys", "casalemedia"
  ];
  var _HS = null;
  function hostSet() {
    if (_HS) return _HS;
    _HS = {};
    try { var H = window.__VKHOSTS || []; for (var i = 0; i < H.length; i++) { _HS[H[i]] = 1; } } catch (e) {}
    return _HS;
  }
  function blockedHost(h) {
    if (!h) return false;
    var x = h.toLowerCase();
    if (hostSet()[x]) return true;
    for (var i = 0; i < AD_HOSTS.length; i++) { if (x.indexOf(AD_HOSTS[i]) !== -1) return true; }
    return BLOCK.test(h);
  }

  function rewrite(u) {
    try {
      var url = new URL(u, location.href);
      if (blockedHost(url.hostname)) { stats.blocked++; return null; }
      if (url.hostname === PLAYER) return url.pathname + url.search;
      return u;
    } catch (e) { return u; }
  }

  var nativeFetch = window.fetch;
  if (nativeFetch) {
    window.fetch = function (input, init) {
      var u = (typeof input === "string") ? input : (input && input.url) || "";
      var r = rewrite(u);
      if (r === null) return Promise.reject(new Error("vk-adblock: blocked " + u));
      if (typeof input === "string") input = r;
      else if (input && input.url) { try { input = new Request(r, input); } catch (e) {} }
      return nativeFetch.call(this, input, init);
    };
  }

  var xo = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    var r = rewrite(url);
    if (r === null) { this.__vkBlocked = true; r = "about:blank"; }
    return xo.apply(this, [method, r].concat([].slice.call(arguments, 2)));
  };
  var xs = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (body) {
    if (this.__vkBlocked) { try { this.abort(); } catch (e) {} return; }
    return xs.call(this, body);
  };

  if (navigator.sendBeacon) {
    var sb = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function (url, data) {
      if (rewrite(url) === null) return true;
      return sb(url, data);
    };
  }

  /* The play gate opens ad pop-unders through window.open. Inside this origin we
     can override it, so we kill ALL popups outright — the gate proceeds but no
     tab opens. This is the one thing a cross-origin parent cannot do. */
  var nativeOpen = window.open;
  window.open = function (url) {
    stats.blocked++;
    if (url && rewrite(url) === null) return null;
    var w = null;
    try { w = nativeOpen.apply(window, arguments); } catch (e) { w = null; }
    if (w) { try { w.close(); } catch (e) {} }
    return w;
  };

  /* also block target=_blank and ad-host anchors before they fire */
  function blockAnchor(e) {
    var a = e.target;
    while (a && a.tagName && a.tagName !== "A") a = a.parentNode;
    if (!a || a.tagName !== "A") return;
    var tgt = a.getAttribute("target");
    var href = a.getAttribute("href") || "";
    if (tgt === "_blank" || (href && blockedHost(hostOf(href)))) {
      e.preventDefault();
      e.stopPropagation();
      stats.blocked++;
    }
  }
  document.addEventListener("click", blockAnchor, true);

  function cleanup() {
    var els = document.querySelectorAll("iframe[src], script[src], img[src], link[href]");
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      var src = el.getAttribute("src") || el.getAttribute("href") || "";
      if (src && blockedHost(hostOf(src))) {
        if (el.parentNode) { el.parentNode.removeChild(el); stats.blocked++; }
      }
    }
  }
  /* same-origin child frames (proxied assets) get their window.open killed too */
  function wrapFrames() {
    var fs = document.querySelectorAll("iframe");
    for (var i = 0; i < fs.length; i++) {
      try {
        var cw = fs[i].contentWindow;
        if (cw && !cw.__vkNoPop) {
          cw.open = function () { stats.blocked++; return null; };
          cw.__vkNoPop = 1;
        }
      } catch (e) {}
    }
  }

  function boot() {
    cleanup();
    wrapFrames();
    try {
      var mo = new MutationObserver(function () { cleanup(); wrapFrames(); });
      mo.observe(document.documentElement, { childList: true, subtree: true });
    } catch (e) {}
    window.__vkAdblock = stats;
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();`;

/* ---- uBlock default filter list (Peter Lowe's), fetched at startup ---- */
var HOSTS = [];
function loadHostList() {
  var url = "https://pgl.yoyo.org/adservers/serverlist.php?hostformat=plain&showintro=0&mimetype=plaintext";
  try {
    https.get(url, function (r) {
      var chunks = [];
      r.on("data", function (d) { chunks.push(d); });
      r.on("end", function () {
        try {
          var txt = Buffer.concat(chunks).toString("utf8");
          HOSTS = txt.split(/\r?\n/).map(function (s) { return s.trim().toLowerCase(); })
            .filter(function (s) { return s && s.charAt(0) !== "#" && /^[a-z0-9.-]+$/.test(s); });
          console.log("vk-hosts loaded: " + HOSTS.length);
        } catch (e) {}
      });
    }).on("error", function () { console.log("vk-hosts fetch failed"); });
  } catch (e) {}
}
loadHostList();

/* ---- proxy plumbing ---- */

function injectAdblock(html) {
  var tag = '<script src="/vk-hosts.js"></script><script src="/vk-adblock.js"></script>';
  var m = html.match(/<head[^>]*>/i);
  if (m) {
    var end = html.indexOf(">", m.index);
    return html.slice(0, end + 1) + tag + html.slice(end + 1);
  }
  return tag + html;
}

function fetchHtml(target, cb, depth) {
  depth = depth || 0;
  var req = https.get({
    hostname: target.hostname,
    path: target.pathname + target.search,
    headers: {
      "user-agent": UA,
      "accept": "text/html,application/xhtml+xml",
      "referer": "https://" + PLAYER_HOST + "/"
    }
  }, function (r) {
    if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location && depth < 4) {
      r.resume();
      var next;
      try { next = new URL(r.headers.location, target); } catch (e) { cb(e); return; }
      if (next.protocol !== "https:") { cb(new Error("bad redirect")); return; }
      fetchHtml(next, cb, depth + 1);
      return;
    }
    var chunks = [];
    r.on("data", function (d) { chunks.push(d); });
    r.on("end", function () { cb(null, Buffer.concat(chunks).toString("utf8")); });
  });
  req.on("error", cb);
  req.setTimeout(12000, function () { req.abort(); });
  req.end();
}

function forward(req, res) {
  var opts = {
    hostname: PLAYER_HOST,
    path: req.url,
    method: req.method,
    headers: Object.assign({}, req.headers, {
      host: PLAYER_HOST,
      "accept-encoding": "identity",
      "referer": "https://" + PLAYER_HOST + "/"
    })
  };
  var preq = https.request(opts, function (r) {
    if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location) {
      res.writeHead(r.statusCode, { "location": r.headers.location });
      r.resume();
      res.end();
      return;
    }
    var h = Object.assign({}, r.headers);
    delete h["content-encoding"];
    delete h["transfer-encoding"];
    res.writeHead(r.statusCode || 200, h);
    r.pipe(res);
  });
  preq.on("error", function () {
    try { res.writeHead(502); res.end("vk-proxy-error"); } catch (e) {}
  });
  req.pipe(preq);
}

var server = http.createServer(function (req, res) {
  var u = new URL(req.url, "http://127.0.0.1:" + PORT);

  if (u.pathname === "/vk-hosts.js") {
    res.writeHead(200, { "content-type": "application/javascript; charset=utf-8", "cache-control": "max-age=3600" });
    res.end("window.__VKHOSTS=" + JSON.stringify(HOSTS) + ";");
    return;
  }

  if (u.pathname === "/vk-adblock.js") {
    res.writeHead(200, { "content-type": "application/javascript; charset=utf-8", "cache-control": "no-store" });
    res.end(ADBLOCK_CLIENT);
    return;
  }

  if (u.pathname === "/health") {
    res.writeHead(200, { "content-type": "text/plain" });
    res.end("ok");
    return;
  }

  if (u.pathname === "/test") {
    var tsrc = u.searchParams.get("src") || "https://player.vidking.ws/embed/movie/1078605";
    var turl = "/vk?src=" + encodeURIComponent(tsrc);
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    res.end('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Vidking proxy test</title><style>html,body{margin:0;height:100%;background:#000;overflow:hidden}iframe{border:0;width:100%;height:100%;display:block}</style></head><body><iframe id="vk-test" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen src="' + turl + '"></iframe></body></html>');
    return;
  }

  if (u.pathname === "/vk") {
    var src = u.searchParams.get("src");
    if (!src) { res.writeHead(400); res.end("missing src"); return; }
    var target;
    try { target = new URL(src); } catch (e) { res.writeHead(400); res.end("bad src"); return; }
    if (target.hostname !== PLAYER_HOST) { res.writeHead(400); res.end("bad host"); return; }
    fetchHtml(target, function (err, html) {
      if (err) { res.writeHead(502); res.end("fetch error"); return; }
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(injectAdblock(html));
    });
    return;
  }

  forward(req, res);
});

server.on("error", function () {
  /* a second launch already owns the port — leave the first one serving */
});
try {
  server.listen(PORT, "127.0.0.1");
} catch (e) {
  /* synchronous bind failure — ignore */
}
console.log("vk-adblock proxy on 127.0.0.1:" + PORT);
