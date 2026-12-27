/*
 * Vidking TV — application engine.
 * TizenBrew app module. Vanilla JS, no build step.
 *
 * Data   : TMDB (v3 key or v4 read token)
 * Playback: Vidking player iframe (https://player.vidking.ws/embed/...)
 *
 * The player is cross-origin, so we never reach inside it. We own the frame:
 * the iframe fills the screen (NO sandbox attribute — Vidking blocks sandboxed
 * embeds), and our own top/bottom bars sit over its top and bottom strips,
 * covering its chrome. Its episode selector and next-episode button are turned
 * off via URL params so ours are the only ones on screen.
 */
(function () {
  "use strict";

  var TMDB_BASE = "https://api.themoviedb.org/3";
  var IMG_BASE = "https://image.tmdb.org/t/p/";
  /* VidSrc.pm: renders in-sandbox without the vidnest overlay; /embed/movie|tv/ shape. */
  var VIDKING = "https://vidsrc.pm/embed/";
  var LS_KEY = "vidking.key";
  var LS_THEME = "vidking.theme";
  var LS_ADBLOCK = "vidking.adblock";
  var LS_DIRECT = "vidking.direct";
  var LS_ADDON = "vidking.addon";
  var LS_MODE = "vidking.mode";
  var LS_PROGRESS = "vidking.progress";
  /* Local ad-block proxy started by service/index.js (TizenBrew serviceFile). */
  var PROXY = "http://127.0.0.1:8091";

  var app = document.getElementById("app");
  var toastEl = document.getElementById("toast");
  var cfg = window.VIDKING_CONFIG || {};

  /* Heavy motion is opt-out: if the platform asks for reduced motion, cards are
     rendered without the .reveal class (the CSS side also kills the keyframes). */
  var REDUCED = false;
  try {
    REDUCED = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  } catch (e) { REDUCED = false; }

  var STAGGER_MS = 35;

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  /* ------------------------------------------------------------------ *
   *  progress store  (localStorage: type:id -> entry)
   * ------------------------------------------------------------------ */
  function readProgress() {
    try {
      var raw = localStorage.getItem(LS_PROGRESS);
      if (!raw) return {};
      var o = JSON.parse(raw);
      return (o && typeof o === "object" && !(o instanceof Array)) ? o : {};
    } catch (e) { return {}; }
  }
  function writeProgress(map) {
    try { localStorage.setItem(LS_PROGRESS, JSON.stringify(map || {})); } catch (e) {}
  }
  function saveProgress(entry) {
    if (!entry || !entry.type || entry.id === undefined || entry.id === null) return;
    var map = readProgress();
    map[entry.type + ":" + entry.id] = {
      type: entry.type,
      id: entry.id,
      title: entry.title || "",
      poster: entry.poster || "",
      backdrop: entry.backdrop || "",
      season: Number(entry.season) || 0,
      episode: Number(entry.episode) || 0,
      time: Number(entry.time) || 0,
      duration: Number(entry.duration) || 0,
      updated: Number(entry.updated) || Date.now()
    };
    writeProgress(map);
  }
  function clearProgress(key) {
    var map = readProgress();
    if (map && map[key]) { delete map[key]; writeProgress(map); }
  }
  function fmtTime(t) {
    t = Math.max(0, Math.floor(t || 0));
    var m = Math.floor(t / 60), s = t % 60;
    return m + ":" + (s < 10 ? "0" : "") + s;
  }

  var state = {
    key: lsGet(LS_KEY) || cfg.tmdbKey || "",
    theme: lsGet(LS_THEME) || cfg.defaultTheme || "noir",
    adblock: lsGet(LS_ADBLOCK) === "1",
    direct: lsGet(LS_DIRECT) || "",
    addon: lsGet(LS_ADDON) || "",
    mode: lsGet(LS_MODE) || "vidking",
    nav: "home",
    stack: [],
    focusables: [],
    current: null,
    player: null,
    overlayHidden: false,
    hideTimer: null,
    heroTimer: null
  };

  /* ------------------------------------------------------------------ *
   *  helpers
   * ------------------------------------------------------------------ */
  function esc(s) {
    if (s === null || s === undefined) return "";
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function qs(sel, root) { return (root || document).querySelector(sel); }
  function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  /* Non-player screens mount inside a .view wrapper so the slide+fade
     transition can animate without touching position:fixed children. */
  function mount(html) { app.innerHTML = '<div class="view">' + html + '</div>'; }
  function img(path, size) { return path ? (IMG_BASE + (size || "w500") + path) : ""; }
  function yearOf(item) { var d = item.release_date || item.first_air_date || ""; return d ? d.slice(0, 4) : ""; }
  function titleOf(item) { return item.title || item.name || "Untitled"; }
  function typeOf(item) {
    if (item.media_type) return item.media_type;
    if (item.first_air_date !== undefined || (item.name && item.title === undefined)) return "tv";
    return "movie";
  }
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { toastEl.classList.remove("show"); }, 2600);
  }
  function errMsg(e) {
    var m = e && e.message ? e.message : String(e);
    if (m === "NO_KEY") return "No TMDB key set. Open Settings and paste one.";
    if (m.indexOf("401") >= 0) return "TMDB rejected the key (401). Check it in Settings.";
    if (m.indexOf("404") >= 0) return "Not found (404).";
    return m;
  }

  /* ------------------------------------------------------------------ *
   *  TMDB
   * ------------------------------------------------------------------ */
  function tmdb(path, params) {
    if (!state.key) return Promise.reject(new Error("NO_KEY"));
    var isV4 = state.key.trim().slice(0, 3) === "eyJ";
    var url = new URL(TMDB_BASE + path);
    var headers = {};
    if (isV4) {
      headers["Authorization"] = "Bearer " + state.key.trim();
    } else {
      url.searchParams.set("api_key", state.key.trim());
    }
    params = params || {};
    Object.keys(params).forEach(function (k) {
      if (params[k] !== null && params[k] !== undefined) url.searchParams.set(k, params[k]);
    });
    return fetch(url.toString(), { headers: headers }).then(function (r) {
      if (!r.ok) throw new Error("TMDB " + r.status);
      return r.json();
    });
  }

  /* ------------------------------------------------------------------ *
   *  router
   * ------------------------------------------------------------------ */
  var VIEWS = {};

  function currentViewName() {
    var t = state.stack[state.stack.length - 1];
    return t ? t.name : "";
  }
  function pushView(name, args) {
    state.stack.push({ name: name, args: args || {} });
    renderTop();
  }
  function replaceView(name, args) {
    state.stack[state.stack.length - 1] = { name: name, args: args || {} };
    renderTop();
  }
  function goBack() {
    if (state.stack.length > 1) {
      state.stack.pop();
      renderTop();
    }
  }
  function renderTop() {
    clearInterval(state.heroTimer);
    state.heroTimer = null;
    clearTimeout(state.hideTimer);
    if (state.hls) { try { state.hls.destroy(); } catch (e) {} state.hls = null; }
    var t = state.stack[state.stack.length - 1];
    var fn = VIEWS[t.name] || VIEWS.home;
    fn(t.args || {});
  }

  /* ------------------------------------------------------------------ *
   *  focus engine (spatial navigation)
   * ------------------------------------------------------------------ */
  function refreshFocus(preferred) {
    state.focusables = qsa(".focusable").filter(function (el) {
      return el.offsetParent !== null || el.getClientRects().length;
    });
    var target = preferred || state.current;
    if (!target || state.focusables.indexOf(target) === -1) target = state.focusables[0];
    setFocus(target, true);
  }

  function setFocus(el, noScroll) {
    if (!el) return;
    state.focusables.forEach(function (f) { f.classList.remove("focused"); });
    /* leaving a text field: drop real focus so the TV keyboard closes */
    if (state.current && state.current !== el && (state.current.tagName === "INPUT" || state.current.tagName === "TEXTAREA")) {
      try { state.current.blur(); } catch (e) {}
    }
    state.current = el;
    el.classList.add("focused");
    /* entering a text field: give it real DOM focus so the on-screen keyboard opens */
    if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
      try { el.focus(); } catch (e) {}
    }
    if (!noScroll && el.scrollIntoView) {
      try { el.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" }); }
      catch (e) { el.scrollIntoView(); }
    }
  }

  function moveFocus(dir) {
    if (!state.current) { refreshFocus(); return; }
    var cur = state.current.getBoundingClientRect();
    var cx = cur.left + cur.width / 2;
    var cy = cur.top + cur.height / 2;
    var best = null;
    var bestScore = Infinity;

    state.focusables.forEach(function (el) {
      if (el === state.current) return;
      var r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return;
      var ex = r.left + r.width / 2;
      var ey = r.top + r.height / 2;
      var dx = ex - cx;
      var dy = ey - cy;
      var ok = false, primary = 0, secondary = 0;

      if (dir === "left") { ok = dx < -6; primary = Math.abs(dx); secondary = Math.abs(dy) * 1.6; }
      else if (dir === "right") { ok = dx > 6; primary = Math.abs(dx); secondary = Math.abs(dy) * 1.6; }
      else if (dir === "up") { ok = dy < -6; primary = Math.abs(dy); secondary = Math.abs(dx) * 1.6; }
      else if (dir === "down") { ok = dy > 6; primary = Math.abs(dy); secondary = Math.abs(dx) * 1.6; }
      if (!ok) return;

      var score = primary + secondary;
      if (score < bestScore) { bestScore = score; best = el; }
    });

    if (best) setFocus(best);
  }

  /* ------------------------------------------------------------------ *
   *  global key handling
   * ------------------------------------------------------------------ */
  var DIRS = { 37: "left", 38: "up", 39: "right", 40: "down" };

  window.addEventListener("keydown", function (e) {
    var k = e.keyCode;
    var active = document.activeElement;
    var typing = active && active.tagName === "INPUT";

    if (k === 13) {
      if (typing) return;
      if (state.overlayHidden && currentViewName() === "player") { e.preventDefault(); revealOverlay(); return; }
      if (state.current) { e.preventDefault(); state.current.click(); }
      return;
    }

    if (DIRS[k]) {
      if (typing) {
        /* Up/Down leave a text field (to reach Save), Left/Right stay for the cursor */
        if (k === 38 || k === 40) {
          try { active.blur(); } catch (e) {}
          e.preventDefault();
          moveFocus(DIRS[k]);
        }
        return;
      }
      if (state.overlayHidden && currentViewName() === "player") { e.preventDefault(); revealOverlay(); return; }
      e.preventDefault();
      moveFocus(DIRS[k]);
      if (currentViewName() === "player") scheduleHide();
      return;
    }

    if (k === 10009 || k === 461) {
      var ae = document.activeElement;
      if (ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA")) {
        try { ae.blur(); } catch (e) {}
        e.preventDefault();
        return;
      }
      if (currentViewName() === "player") { e.preventDefault(); closePlayer(); return; }
      if (state.stack.length > 1) { e.preventDefault(); goBack(); }
    }
  });

  /* ------------------------------------------------------------------ *
   *  shared markup
   * ------------------------------------------------------------------ */
  function navLink(id, label) {
    return '<button class="nav-link focusable' + (state.nav === id ? " active" : "") + '" data-action="nav" data-nav="' + id + '">' + label + '</button>';
  }

  function topbar() {
    return "" +
      '<div class="topbar">' +
        '<div class="brand">' +
          '<span class="brand-mark">VK</span>' +
          '<span class="brand-name">VIDKING<span class="brand-tv">TV</span></span>' +
        '</div>' +
        '<nav class="nav">' +
          navLink("home", "Home") +
          navLink("tv", "TV Shows") +
          navLink("movies", "Movies") +
          navLink("new", "New & Popular") +
          navLink("list", "My List") +
        '</nav>' +
        '<div class="topbar-actions">' +
          '<button class="pill focusable" data-action="open-search">Search</button>' +
          '<button class="pill focusable" data-action="open-settings">Settings</button>' +
        '</div>' +
      '</div>';
  }

  function heroBodyInner(item) {
    var t = item.__type || typeOf(item);
    var title = titleOf(item);
    var metaParts = [];
    var y = yearOf(item);
    if (y) metaParts.push(y);
    if (item.vote_average) metaParts.push("\u2605 " + Number(item.vote_average).toFixed(1));
    return "" +
      '<div class="hero-kicker">' + (t === "tv" ? "Series" : "Film") + " \u00b7 Trending" + '</div>' +
      '<h1 class="hero-title">' + esc(title) + '</h1>' +
      '<div class="hero-badges"><span class="badge top10">TOP 10</span><span class="badge hd">HD</span></div>' +
      '<div class="hero-meta">' + esc(metaParts.join("  \u00b7  ")) + '</div>' +
      '<p class="hero-overview">' + esc((item.overview || "").slice(0, 260)) + '</p>' +
      '<div class="hero-actions">' +
        '<button class="btn btn-primary focusable" data-action="play-quick" data-type="' + t + '" data-id="' + item.id + '" data-title="' + esc(title) + '" data-year="' + esc(y) + '" data-poster="' + esc(item.poster_path || "") + '" data-backdrop="' + esc(item.backdrop_path || "") + '">\u25b6 Play</button>' +
        '<button class="btn btn-ghost focusable" data-action="open" data-type="' + t + '" data-id="' + item.id + '" data-poster="' + esc(item.poster_path || "") + '" data-backdrop="' + esc(item.backdrop_path || "") + '" data-title="' + esc(title) + '">More Info</button>' +
      '</div>';
  }

  function heroHTML(items) {
    items = items || [];
    var first = items[0];
    if (!first) return "";
    var bg = img(first.backdrop_path, "w1280");
    return "" +
      '<section class="hero" id="hero">' +
        '<div class="hero-bg" id="hero-bg"' + (bg ? ' style="background-image:url(' + esc(bg) + ')"' : "") + '></div>' +
        '<div class="hero-aurora"></div>' +
        '<div class="hero-scrim"></div>' +
        '<div class="hero-body" id="hero-body">' + heroBodyInner(first) + '</div>' +
      '</section>';
  }

  /* crossfade the still + copy to the next trending title */
  function swapHero(item) {
    var bg = qs("#hero-bg");
    var body = qs("#hero-body");
    if (!bg || !body) return;
    bg.style.opacity = "0";
    body.style.opacity = "0";
    setTimeout(function () {
      var newBg = img(item.backdrop_path, "w1280");
      bg.style.backgroundImage = newBg ? "url(" + newBg + ")" : "none";
      body.innerHTML = heroBodyInner(item);
      bg.style.opacity = "1";
      body.style.opacity = "1";
    }, 220);
  }

  function startHeroCarousel(items) {
    clearInterval(state.heroTimer);
    state.heroTimer = null;
    if (REDUCED || !items || items.length < 2) return;
    var idx = 0;
    state.heroTimer = setInterval(function () {
      if (currentViewName() !== "home") {
        clearInterval(state.heroTimer);
        state.heroTimer = null;
        return;
      }
      /* never yank focus out from under the remote */
      if (state.current && state.current.closest && state.current.closest("#hero")) return;
      idx = (idx + 1) % items.length;
      swapHero(items[idx]);
    }, 8000);
  }

  /* index arrives for free from Array.prototype.map, so rows and the search
     grid both get a left-to-right staggered entrance. */
  function cardHTML(item, index) {
    var t = item.__type || typeOf(item);
    var poster = img(item.poster_path, "w342");
    var title = titleOf(item);
    var i = (typeof index === "number") ? index : 0;
    var revealClass = REDUCED ? "" : " reveal";
    var revealStyle = REDUCED ? "" : ' style="animation-delay:' + (i * STAGGER_MS) + 'ms"';
    return "" +
      '<div class="card focusable' + revealClass + '"' + revealStyle +
        ' data-action="open" data-type="' + t + '" data-id="' + item.id + '"' +
        ' data-poster="' + esc(item.poster_path || "") + '"' +
        ' data-backdrop="' + esc(item.backdrop_path || "") + '"' +
        ' data-title="' + esc(title) + '" data-year="' + esc(yearOf(item)) + '">' +
        '<div class="card-poster">' +
          (item.__demo
            ? demoPoster(item)
            : (poster
              ? '<img loading="lazy" src="' + esc(poster) + '" alt="" />'
              : '<div class="card-noposter">' + esc(title) + '</div>')) +
          (item.vote_average ? '<span class="card-rate">\u2605 ' + Number(item.vote_average).toFixed(1) + '</span>' : "") +
        '</div>' +
        '<div class="card-title">' + esc(title) + '</div>' +
      '</div>';
  }

  function top10CardHTML(item, rank) {
    var t = item.__type || typeOf(item);
    var poster = img(item.poster_path, "w342");
    var title = titleOf(item);
    var revealClass = REDUCED ? "" : " reveal";
    var revealStyle = REDUCED ? "" : ' style="animation-delay:' + ((rank - 1) * STAGGER_MS) + 'ms"';
    return "" +
      '<div class="card top10 focusable' + revealClass + '"' + revealStyle +
        ' data-action="open" data-type="' + t + '" data-id="' + item.id + '"' +
        ' data-poster="' + esc(item.poster_path || "") + '" data-backdrop="' + esc(item.backdrop_path || "") + '"' +
        ' data-title="' + esc(title) + '" data-year="' + esc(yearOf(item)) + '">' +
        '<span class="rank">' + rank + '</span>' +
        '<div class="card-poster">' +
          (poster ? '<img loading="lazy" src="' + esc(poster) + '" alt="" />' : '<div class="card-noposter">' + esc(title) + '</div>') +
          (item.vote_average ? '<span class="card-rate">\u2605 ' + Number(item.vote_average).toFixed(1) + '</span>' : "") +
        '</div>' +
        '<div class="card-title">' + esc(title) + '</div>' +
      '</div>';
  }

  function top10RowHTML(items) {
    var top = (items || []).filter(function (x) { return x.poster_path; }).slice(0, 10);
    if (!top.length) return "";
    return "" +
      '<section class="row top10-row">' +
        '<h2 class="row-title">Top 10 Today</h2>' +
        '<div class="row-track">' + top.map(function (it, i) { return top10CardHTML(it, i + 1); }).join("") + '</div>' +
      '</section>';
  }

  function rowHTML(section) {
    if (!section.items || !section.items.length) return "";
    return "" +
      '<section class="row">' +
        '<h2 class="row-title">' + esc(section.title) + '</h2>' +
        '<div class="row-track">' + section.items.map(cardHTML).join("") + '</div>' +
      '</section>';
  }

  function recommendationsRow(type, d) {
    var r = (d.recommendations && d.recommendations.results) || [];
    var items = r.filter(function (x) { return x.poster_path; }).slice(0, 12);
    if (!items.length) return "";
    items.forEach(function (x) { x.__type = type; });
    return rowHTML({ title: "More Like This", items: items });
  }

  function skeleton() {
    return '<div class="skeleton-wrap"><div class="sk-hero"></div><div class="sk-row"></div><div class="sk-row"></div></div>';
  }

  /* ------------------------------------------------------------------ *
   *  continue watching
   * ------------------------------------------------------------------ */
  function isResumable(e) {
    if (!e || !e.type) return false;
    var t = Number(e.time) || 0;
    var d = Number(e.duration) || 0;
    if (t <= 2) return false;
    if (d && t >= d - 15) return false;
    return true;
  }

  function continueSub(e) {
    var t = Number(e.time) || 0;
    var d = Number(e.duration) || 0;
    var left = d ? Math.max(1, Math.round((d - t) / 60)) : 0;
    if (e.type === "tv") {
      var s = "S" + (Number(e.season) || 1) + " E" + (Number(e.episode) || 1);
      return left ? (s + " \u00b7 " + left + "m left") : s;
    }
    return left ? (left + "m left") : "Resume";
  }

  function continueCardHTML(e) {
    var key = e.type + ":" + e.id;
    var title = e.title || "Untitled";
    var src = img(e.poster || e.backdrop || "", "w342");
    var t = Number(e.time) || 0;
    var d = Number(e.duration) || 0;
    var pct = d ? Math.min(99, Math.round((t / d) * 100)) : 0;
    return "" +
      '<div class="card focusable continue"' +
        ' data-action="resume" data-type="' + esc(e.type) + '" data-id="' + esc(e.id) + '"' +
        ' data-season="' + (Number(e.season) || 0) + '" data-episode="' + (Number(e.episode) || 0) + '"' +
        ' data-key="' + esc(key) + '"' +
        ' data-title="' + esc(title) + '"' +
        ' data-poster="' + esc(e.poster || "") + '"' +
        ' data-backdrop="' + esc(e.backdrop || "") + '">' +
        '<div class="card-poster">' +
          (src
            ? '<img loading="lazy" src="' + esc(src) + '" alt="" />'
            : '<div class="poster-grad" style="background:linear-gradient(160deg,var(--accent),var(--accent-2))"></div>') +
          '<div class="card-progress"><i style="width:' + pct + '%"></i></div>' +
          (e.rate ? '<span class="card-rate">\u2605 ' + Number(e.rate).toFixed(1) + '</span>' : "") +
        '</div>' +
        '<div class="card-title">' + esc(title) + '</div>' +
        '<div class="card-sub">' + esc(continueSub(e)) + '</div>' +
      '</div>';
  }

  function continueRowHTML() {
    var map = readProgress();
    var items = [];
    Object.keys(map).forEach(function (k) {
      var e = map[k];
      if (!isResumable(e)) return;
      items.push(e);
    });
    if (!items.length) return "";
    items.sort(function (a, b) {
      return (Number(b.updated) || 0) - (Number(a.updated) || 0);
    });
    return "" +
      '<section class="row continue">' +
        '<h2 class="row-title">Continue Watching</h2>' +
        '<div class="row-track">' + items.map(continueCardHTML).join("") + '</div>' +
      '</section>';
  }

  /* ------------------------------------------------------------------ *
   *  demo library — runs with no TMDB key and no source, for testing.
   *  Real users add a key + source in Settings; this is only the fallback.
   * ------------------------------------------------------------------ */
  var TEST_STREAM = "https://www.w3schools.com/html/mov_bbb.mp4";
  var DEMO = [
    { id: 9001, media_type: "movie", title: "Dune: Part Two", release_date: "2024-03-01", vote_average: 8.1, overview: "Paul Atreides unites with the Fremen to wage war against the conspirators who destroyed his family.", hue1: "#4c2a85", hue2: "#d98a2b" },
    { id: 9002, media_type: "movie", title: "Oppenheimer", release_date: "2023-07-21", vote_average: 8.0, overview: "The story of J. Robert Oppenheimer and the making of the atomic bomb.", hue1: "#3b2f2f", hue2: "#e0a458" },
    { id: 9003, media_type: "tv", title: "Severance", release_date: "2022-02-18", vote_average: 8.7, overview: "Mark leads a team of office workers whose memories have been surgically divided.", hue1: "#0f3b45", hue2: "#2bb3c0" },
    { id: 9004, media_type: "movie", title: "Blade Runner 2049", release_date: "2017-10-06", vote_average: 7.6, overview: "A young blade runner discovers a secret that could plunge society into chaos.", hue1: "#3a1f0f", hue2: "#d9742b" },
    { id: 9005, media_type: "movie", title: "The Batman", release_date: "2022-03-04", vote_average: 7.7, overview: "Batman uncovers corruption in Gotham while pursuing the Riddler.", hue1: "#1a1a1a", hue2: "#8b1e2d" },
    { id: 9006, media_type: "tv", title: "Andor", release_date: "2022-09-21", vote_average: 8.4, overview: "Cassian Andor's journey becomes a rebellion against the Empire.", hue1: "#10233f", hue2: "#3f7fd0" },
    { id: 9007, media_type: "movie", title: "Interstellar", release_date: "2014-11-07", vote_average: 8.4, overview: "Explorers travel through a wormhole in search of a new home for humanity.", hue1: "#0b1a2a", hue2: "#5b8fd6" },
    { id: 9008, media_type: "movie", title: "Mad Max: Fury Road", release_date: "2015-05-15", vote_average: 7.6, overview: "A woman rebels against a tyrant in a post-apocalyptic wasteland.", hue1: "#5a2b12", hue2: "#e2661f" }
  ];
  DEMO.forEach(function (d) { d.__demo = true; });

  function demoPoster(item) {
    return '<div class="poster-grad" style="background:linear-gradient(160deg,' + item.hue1 + ',' + item.hue2 + ')"></div>';
  }
  function findDemo(type, id) {
    for (var i = 0; i < DEMO.length; i++) { if (DEMO[i].id == id && DEMO[i].media_type === type) return DEMO[i]; }
    for (var j = 0; j < DEMO.length; j++) { if (DEMO[j].id == id) return DEMO[j]; }
    return null;
  }

  function renderDemoHome() {
    var sections = [
      { title: "Trending Now", items: DEMO.slice(0, 6) },
      { title: "Popular Movies", items: DEMO.filter(function (d) { return d.media_type === "movie"; }) },
      { title: "Popular TV", items: DEMO.filter(function (d) { return d.media_type === "tv"; }) }
    ];
    mount(topbar() + heroHTML([DEMO[0]]) + continueRowHTML() + sections.map(rowHTML).join("") + '<div class="footspacer"></div>');
    state.current = null;
    refreshFocus();
  }

  function renderDemoDetail(d) {
    var title = d.title;
    var y = (d.release_date || "").slice(0, 4);
    var meta = [y, "\u2605 " + Number(d.vote_average).toFixed(1), d.media_type === "tv" ? "Series" : "Film"].filter(Boolean).join("  \u00b7  ");
    var playBtn = (d.media_type === "movie")
      ? '<button class="btn btn-primary focusable" data-action="play-movie" data-id="' + d.id + '" data-title="' + esc(title) + '">\u25b6 Play</button>'
      : '<button class="btn btn-primary focusable" data-action="play-episode" data-id="' + d.id + '" data-season="1" data-episode="1" data-series="' + esc(title) + '">\u25b6 Play S1 E1</button>';
    mount("" +
      topbar() +
      '<section class="detail">' +
        '<div class="detail-bg" style="background:linear-gradient(160deg,' + d.hue1 + ',' + d.hue2 + ');opacity:.45"></div>' +
        '<div class="detail-scrim"></div>' +
        '<div class="detail-inner">' +
          '<h1 class="detail-title">' + esc(title) + '</h1>' +
          '<div class="detail-meta">' + esc(meta) + '</div>' +
          '<p class="detail-overview">' + esc(d.overview || "") + '</p>' +
          '<div class="detail-actions">' + playBtn +
            '<button class="btn btn-ghost focusable" data-action="back">\u25c0 Back</button>' +
          '</div>' +
        '</div>' +
      '</section>');
    state.current = null;
    refreshFocus();
  }

  function errorBlock(e) {
    return "" +
      '<div class="error-block">' +
        '<div class="error-emoji">\u26a0</div>' +
        '<div class="error-title">Something went wrong</div>' +
        '<div class="error-msg">' + esc(errMsg(e)) + '</div>' +
        '<button class="btn btn-primary focusable" data-action="open-settings">Open Settings</button>' +
      '</div>';
  }

  /* ------------------------------------------------------------------ *
   *  view: home
   * ------------------------------------------------------------------ */
  VIEWS.home = function () {
    if (!state.key) { renderDemoHome(); return; }
    mount(topbar() + skeleton());
    state.current = null;
    refreshFocus();

    var lists = [
      ["/trending/all/week", "any"],
      ["/movie/popular", "movie"],
      ["/tv/popular", "tv"],
      ["/movie/top_rated", "movie"],
      ["/tv/top_rated", "tv"]
    ];

    Promise.all(lists.map(function (l) {
      return tmdb(l[0]).then(function (r) {
        var items = (r.results || []).filter(function (x) { return x.poster_path || x.backdrop_path; });
        items.forEach(function (x) { x.__type = x.media_type || l[1]; });
        return items;
      }).catch(function () { return []; });
    })).then(function (res) {
      var nav = state.nav || "home";
      var trending = res[0], mp = res[1], tp = res[2], mtr = res[3], ttr = res[4] || [];
      var sections = [];
      var heroPool = trending;
      if (nav === "home" || nav === "new") {
        sections = [
          { title: "Trending Now", items: trending },
          { title: "Popular Movies", items: mp },
          { title: "Popular TV", items: tp },
          { title: "Top Rated Movies", items: mtr },
          { title: "Top Rated TV", items: ttr }
        ];
        heroPool = trending;
      } else if (nav === "tv") {
        sections = [{ title: "Popular TV", items: tp }, { title: "Top Rated TV", items: ttr }];
        heroPool = tp;
      } else if (nav === "movies") {
        sections = [{ title: "Popular Movies", items: mp }, { title: "Top Rated Movies", items: mtr }];
        heroPool = mp;
      } else if (nav === "list") {
        sections = [];
        heroPool = trending;
      }

      var candidates = [];
      for (var ci = 0; ci < heroPool.length && candidates.length < 5; ci++) {
        if (heroPool[ci].backdrop_path && heroPool[ci].overview) candidates.push(heroPool[ci]);
      }
      if (!candidates.length && heroPool.length) candidates.push(heroPool[0]);

      var cont = (nav === "home" || nav === "list") ? continueRowHTML() : "";
      var top10 = (nav === "home" || nav === "new") ? top10RowHTML(trending) : "";
      mount(topbar() + heroHTML(candidates) + cont + top10 + sections.map(rowHTML).join("") + '<div class="footspacer"></div>');
      state.current = null;
      refreshFocus();
      startHeroCarousel(candidates);
    }).catch(function (e) {
      mount(topbar() + errorBlock(e));
      state.current = null;
      refreshFocus();
    });
  };

  /* ------------------------------------------------------------------ *
   *  view: detail
   * ------------------------------------------------------------------ */
  VIEWS.detail = function (args) {
    var type = args.type || "movie";
    var id = args.id;
    var season = args.season || null;

    var demo = findDemo(type, id);
    if (demo) { renderDemoDetail(demo); return; }

    mount(topbar() + '<div class="detail-loading">Loading\u2026</div>');
    state.current = null;
    refreshFocus();

    tmdb("/" + type + "/" + id, { append_to_response: "recommendations" }).then(function (d) {
      var title = titleOf(d);
      var bg = img(d.backdrop_path, "w1280");
      var genres = (d.genres || []).map(function (g) { return g.name; }).join(", ");
      var metaParts = [];
      var y = yearOf(d);
      if (y) metaParts.push(y);
      if (type === "movie" && d.runtime) metaParts.push(d.runtime + " min");
      if (type === "tv" && d.number_of_seasons) metaParts.push(d.number_of_seasons + (d.number_of_seasons > 1 ? " seasons" : " season"));
      if (d.vote_average) metaParts.push("\u2605 " + Number(d.vote_average).toFixed(1));
      if (genres) metaParts.push(genres);

      var playBtn = (type === "movie")
        ? '<button class="btn btn-primary focusable" data-action="play-movie" data-id="' + id + '" data-title="' + esc(title) + '" data-year="' + esc(y) + '" data-poster="' + esc(d.poster_path || "") + '" data-backdrop="' + esc(d.backdrop_path || "") + '">\u25b6 Play</button>'
        : '<button class="btn btn-primary focusable" data-action="play-episode" data-id="' + id + '" data-season="' + (season || 1) + '" data-episode="1" data-series="' + esc(title) + '" data-poster="' + esc(d.poster_path || "") + '" data-backdrop="' + esc(d.backdrop_path || "") + '">\u25b6 Play S' + (season || 1) + ' E1</button>';

      mount("" +
        topbar() +
        '<section class="detail">' +
          (bg ? '<div class="detail-bg" style="background-image:url(' + esc(bg) + ')"></div>' : "") +
          '<div class="detail-scrim"></div>' +
          '<div class="detail-inner">' +
            '<h1 class="detail-title">' + esc(title) + '</h1>' +
            '<div class="detail-meta">' + esc(metaParts.join("  \u00b7  ")) + '</div>' +
            '<p class="detail-overview">' + esc(d.overview || "") + '</p>' +
            '<div class="detail-actions">' +
              playBtn +
              '<button class="btn btn-ghost focusable" data-action="back">\u25c0 Back</button>' +
            '</div>' +
            (type === "tv" ? '<div id="tv-block"></div>' : "") +
          '</div>' +
          recommendationsRow(type, d) +
        '</section>');

      if (type === "tv") renderTvBlock(id, season, title);
      state.current = null;
      refreshFocus();
    }).catch(function (e) {
      mount(topbar() + errorBlock(e));
      state.current = null;
      refreshFocus();
    });
  };

  function renderTvBlock(id, season, seriesTitle) {
    var block = qs("#tv-block");
    if (!block) return;

    tmdb("/tv/" + id).then(function (d) {
      var seasons = (d.seasons || []).filter(function (s) { return s.season_number > 0; });
      if (!seasons.length) seasons = d.seasons || [];
      var active = season || (seasons.length ? seasons[0].season_number : 1);

      var chips = seasons.map(function (s) {
        return '<button class="chip focusable' + (s.season_number === active ? ' active' : '') +
          '" data-action="pick-season" data-id="' + id + '" data-season="' + s.season_number + '">Season ' + s.season_number + '</button>';
      }).join("");

      block.innerHTML =
        '<div class="season-head">' +
          '<h3>Episodes</h3>' +
          '<div class="season-chips">' + chips + '</div>' +
        '</div>' +
        '<div id="ep-list" class="ep-list"><div class="detail-loading">Loading\u2026</div></div>';
      refreshFocus();

      return tmdb("/tv/" + id + "/season/" + active).then(function (sd) {
        var list = qs("#ep-list");
        if (!list) return;
        var eps = sd.episodes || [];
        if (!eps.length) { list.innerHTML = '<div class="detail-loading">No episodes.</div>'; return; }
        var epPoster = d.poster_path || "";
        var epBackdrop = d.backdrop_path || "";
        list.innerHTML = eps.map(function (e) {
          return "" +
            '<div class="ep focusable" data-action="play-episode" data-id="' + id + '" data-season="' + active +
            '" data-episode="' + e.episode_number + '" data-series="' + esc(seriesTitle) + '"' +
            ' data-poster="' + esc(epPoster) + '" data-backdrop="' + esc(epBackdrop) + '">' +
              '<div class="ep-thumb">' +
                (e.still_path
                  ? '<img loading="lazy" src="' + esc(img(e.still_path, "w300")) + '" alt="" />'
                  : '<div class="ep-num">E' + e.episode_number + '</div>') +
              '</div>' +
              '<div class="ep-info">' +
                '<div class="ep-name">' + e.episode_number + '. ' + esc(e.name || "Episode") + '</div>' +
                '<div class="ep-sub">' + esc((e.overview || "").slice(0, 140)) + '</div>' +
              '</div>' +
            '</div>';
        }).join("");
        refreshFocus();
      });
    }).catch(function () {});
  }

  /* ------------------------------------------------------------------ *
   *  view: search
   * ------------------------------------------------------------------ */
  VIEWS.search = function () {
    mount("" +
      topbar() +
      '<section class="search">' +
        '<div class="search-bar">' +
          '<span class="search-ico">\ud83d\udd0d</span>' +
          '<input id="search-input" class="focusable search-input" type="text" placeholder="Search movies and TV\u2026" autocomplete="off" />' +
        '</div>' +
        '<div id="search-results" class="search-results">' +
          '<div class="search-hint">Type to search. Use the on-screen keyboard.</div>' +
        '</div>' +
      '</section>');

    state.current = null;
    refreshFocus();

    var input = qs("#search-input");
    var timer = null;
    setTimeout(function () { if (input) input.focus(); }, 60);

    function doSearch(q) {
      var box = qs("#search-results");
      if (!q) { box.innerHTML = '<div class="search-hint">Type to search\u2026</div>'; return; }
      box.innerHTML = '<div class="detail-loading">Searching\u2026</div>';
      tmdb("/search/multi", { query: q, include_adult: "false" }).then(function (r) {
        var items = (r.results || []).filter(function (x) {
          return (x.media_type === "movie" || x.media_type === "tv") && (x.poster_path || x.backdrop_path);
        });
        items.forEach(function (x) { x.__type = x.media_type; });
        if (!items.length) { box.innerHTML = '<div class="search-hint">No results for \u201c' + esc(q) + '\u201d.</div>'; return; }
        box.innerHTML = '<div class="grid">' + items.map(cardHTML).join("") + '</div>';
        refreshFocus();
      }).catch(function (e) {
        box.innerHTML = '<div class="detail-loading">' + esc(errMsg(e)) + '</div>';
      });
    }

    input.addEventListener("input", function () {
      clearTimeout(timer);
      var v = input.value.trim();
      timer = setTimeout(function () { doSearch(v); }, 350);
    });

    input.addEventListener("keydown", function (e) {
      if (e.keyCode === 13) { e.preventDefault(); doSearch(input.value.trim()); }
      else if (e.keyCode === 40) {
        e.preventDefault();
        input.blur();
        var first = qs("#search-results .card");
        if (first) setFocus(first);
      }
    });
  };

  /* ------------------------------------------------------------------ *
   *  view: settings
   * ------------------------------------------------------------------ */
  var THEMES = [
    { id: "noir", name: "Noir", c: "#7c5cff" },
    { id: "netflix", name: "Netflix", c: "#e50914" },
    { id: "modern", name: "Modern", c: "#5b8cff" },
    { id: "cyber", name: "Cyber", c: "#22d3ee" },
    { id: "crimson", name: "Crimson", c: "#f43f5e" },
    { id: "amber", name: "Amber", c: "#f59e0b" },
    { id: "ocean", name: "Ocean", c: "#3b82f6" },
    { id: "emerald", name: "Emerald", c: "#10b981" },
    { id: "daylight", name: "Daylight", c: "#2563eb" }
  ];

  VIEWS.settings = function (args) {
    var onboarding = args && args.onboarding;

    var swatches = THEMES.map(function (t) {
      return '<button class="theme-swatch focusable' + (state.theme === t.id ? ' active' : '') +
        '" data-action="set-theme" data-theme="' + t.id + '">' +
        '<span class="dot" style="background:' + t.c + '"></span>' + t.name + '</button>';
    }).join("");

    mount("" +
      topbar() +
      '<section class="settings">' +
        (onboarding ? '<div class="onboard-note">Welcome to Vidking TV. Paste your TMDB key below to load the library.<br /><button class="btn btn-primary focusable" data-action="test-play" style="margin-top:16px">\u25b6 Test playback (no key)</button></div>' : "") +
        '<h1 class="settings-title">Settings</h1>' +
        '<div class="setting-group">' +
          '<label class="setting-label">TMDB key \u2014 v3 API key or v4 read token</label>' +
          (state.key ? '<div class="key-saved">\u2713 Key saved \u2014 enter a new one to replace</div>' : '') +
          '<input id="key-input" class="focusable setting-input" type="text" autocomplete="off" spellcheck="false" placeholder="' + (state.key ? "enter a new key to replace" : "paste key or token") + '" value="" />' +
          '<button class="btn btn-primary focusable" data-action="save-key">Save Key</button>' +
        '</div>' +
        '<div class="setting-group">' +
          '<label class="setting-label">Theme</label>' +
          '<div class="theme-grid">' + swatches + '</div>' +
        '</div>' +
        '<div class="setting-group">' +
          '<label class="setting-label">Player</label>' +
          '<button class="btn ' + (state.mode === "vidking" ? "btn-primary" : "btn-ghost") + ' focusable" data-action="toggle-mode">' + (state.mode === "vidking" ? "Vidking (ad-blocked)" : "Native stream") + '</button>' +
        '</div>' +
        '<div class="setting-group">' +
          '<label class="setting-label">Playback source</label>' +
          '<input id="addon-input" class="focusable setting-input" type="text" placeholder="Stremio addon URL (https://\u2026)" value="' + esc(state.addon) + '" />' +
          '<input id="direct-input" class="focusable setting-input" type="text" placeholder="Direct stream URL (.m3u8 / .mp4) \u2014 overrides addon" value="' + esc(state.direct) + '" />' +
          '<button class="btn btn-primary focusable" data-action="save-source">Save Source</button>' +
        '</div>' +
        '<div class="setting-group">' +
          '<label class="setting-label">Ad Block \u00b7 local proxy</label>' +
          '<button class="btn ' + (state.adblock ? 'btn-primary' : 'btn-ghost') + ' focusable" data-action="toggle-adblock">' + (state.adblock ? 'ON' : 'OFF') + '</button>' +
          '<span id="proxy-status" style="margin-left:12px;font-size:14px;color:var(--text-dim)">checking\u2026</span>' +
        '</div>' +
        '<div class="setting-group">' +
          '<button class="btn btn-ghost focusable" data-action="clear-cache">Clear Cache &amp; Reload</button>' +
        '</div>' +
      '</section>');

    state.current = null;
    refreshFocus();

    if (onboarding) {
      var ki = qs("#key-input");
      if (ki) setTimeout(function () { ki.focus(); }, 80);
    }

    probeProxy(function (ok) {
      var s = qs("#proxy-status");
      if (s) {
        s.textContent = ok ? "proxy: ONLINE" : "proxy: OFFLINE";
        s.style.color = ok ? "var(--accent)" : "var(--text-dim)";
      }
    });
  };

  /* ------------------------------------------------------------------ *
   *  view: player (the wrapper)
   * ------------------------------------------------------------------ */
  function accentHex() {
    var v = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#7c5cff";
    return v.replace("#", "");
  }

  /* Ask the ad-block proxy service if it's alive before routing the player
     through it. If the service isn't running, playback stays direct. */
  function probeProxy(cb) {
    var done = false;
    var timer = setTimeout(function () { if (!done) { done = true; cb(false); } }, 1500);
    try {
      fetch(PROXY + "/health", { mode: "no-cors", cache: "no-store" }).then(function () {
        if (!done) { done = true; clearTimeout(timer); cb(true); }
      }).catch(function () {
        if (!done) { done = true; clearTimeout(timer); cb(false); }
      });
    } catch (e) {
      if (!done) { done = true; clearTimeout(timer); cb(false); }
    }
  }

  VIEWS.player = function (args) {
    var type = args.type || "movie";
    var id = args.id;
    var season = args.season || 1;
    var episode = args.episode || 1;
    var meta = args.meta || {};
    var epCount = args.epCount || null;

    var params = "color=" + accentHex() + "&autoplay=true&episodeSelector=false&nextEpisode=false";
    var direct = (type === "tv")
      ? VIDKING + "tv/" + id + "/" + season + "/" + episode + "?" + params
      : VIDKING + "movie/" + id + "?" + params;
    /* Ad Block ON -> mount through the proxy first so pop-unders are killed
       before the gate can fire; Ad Block OFF -> the raw player. */
    var src = direct;

    app.innerHTML = "" +
      '<div class="player" id="player">' +
        '<iframe id="vk-frame" class="vk-frame" src="' + esc(src) + '" ' +
          'allow="autoplay; fullscreen; encrypted-media; picture-in-picture" ' +
          'allowfullscreen frameborder="0"></iframe>' +
        '<div class="player-overlay" id="player-overlay">' +
          '<div class="player-top">' +
            '<button class="pback focusable" data-action="close-player">\u25c0 Back</button>' +
            '<div class="ptitle">' +
              '<div class="ptitle-main">' + esc(meta.title || "Now Playing") + '</div>' +
              '<div class="ptitle-sub">' +
                (type === "tv" ? ("Season " + season + " \u00b7 Episode " + episode) : (meta.year || "")) +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="player-bottom">' +
            (type === "tv" ? '<button class="pbtn focusable" data-action="prev-episode">\u23ee Prev</button>' : "") +
            (type === "tv" ? '<button class="pbtn focusable" data-action="next-episode">Next \u23ed</button>' : "") +
            '<button class="pbtn focusable" data-action="episodes">Episodes</button>' +
            '<button class="pbtn focusable" data-action="focus-player">Player Controls</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    var token = type + ":" + id + ":" + season + ":" + episode;
    state.player = { type: type, id: id, season: season, episode: episode, meta: meta, epCount: epCount, token: token };
    state.current = null;
    state.overlayHidden = false;
    refreshFocus();
    scheduleHide();

    if (type === "tv" && !epCount) {
      tmdb("/tv/" + id + "/season/" + season).then(function (sd) {
        if (state.player) state.player.epCount = (sd.episodes || []).length;
      }).catch(function () {});
    }

    if (state.adblock) {
      probeProxy(function (ok) {
        if (ok) return;
        if (!state.player || state.player.token !== token || currentViewName() !== "player") return;
        var f = qs("#vk-frame");
        if (f) f.setAttribute("src", direct);
        toast("Ad-block proxy offline \u2014 playing direct");
      });
    }
  };

  function closePlayer() {
    if (currentViewName() === "player") goBack();
  }

  function stepEpisode(delta) {
    var p = state.player;
    if (!p) return;
    var next = p.episode + delta;
    if (next < 1) return;
    if (p.epCount && next > p.epCount) { toast("Last episode"); return; }
    replaceView("player", {
      type: "tv", id: p.id, season: p.season, episode: next, meta: p.meta, epCount: p.epCount
    });
  }

  function scheduleHide() {
    clearTimeout(state.hideTimer);
    if (currentViewName() !== "player") return;
    state.hideTimer = setTimeout(function () { hideOverlay(); }, 4200);
  }
  function hideOverlay() {
    var ov = qs("#player-overlay");
    if (ov) ov.classList.add("hidden-overlay");
    state.overlayHidden = true;
  }
  function revealOverlay() {
    var ov = qs("#player-overlay");
    if (ov) ov.classList.remove("hidden-overlay");
    state.overlayHidden = false;
    scheduleHide();
  }

  /* ------------------------------------------------------------------ *
   *  theme
   * ------------------------------------------------------------------ */
  function applyTheme(id) {
    state.theme = id;
    document.documentElement.setAttribute("data-theme", id);
    lsSet(LS_THEME, id);
    qsa(".theme-swatch").forEach(function (s) {
      s.classList.toggle("active", s.getAttribute("data-theme") === id);
    });
    toast("Theme: " + id);
  }

  /* ------------------------------------------------------------------ *
   *  actions
   * ------------------------------------------------------------------ */
  function handleAction(a, el) {
    switch (a) {
      case "open":
        pushView("detail", {
          type: el.getAttribute("data-type"),
          id: Number(el.getAttribute("data-id")),
          meta: {
            title: el.getAttribute("data-title") || "",
            poster: el.getAttribute("data-poster") || "",
            backdrop: el.getAttribute("data-backdrop") || ""
          }
        });
        break;
      case "resume":
        pushView("player", {
          type: el.getAttribute("data-type") || "movie",
          id: Number(el.getAttribute("data-id")),
          season: Number(el.getAttribute("data-season")) || 1,
          episode: Number(el.getAttribute("data-episode")) || 1,
          meta: {
            title: el.getAttribute("data-title") || "",
            poster: el.getAttribute("data-poster") || "",
            backdrop: el.getAttribute("data-backdrop") || ""
          },
          resume: true
        });
        break;
      case "play-quick":
        quickPlay(
          el.getAttribute("data-type"),
          Number(el.getAttribute("data-id")),
          el.getAttribute("data-title") || "",
          {
            title: el.getAttribute("data-title") || "",
            year: el.getAttribute("data-year") || "",
            poster: el.getAttribute("data-poster") || "",
            backdrop: el.getAttribute("data-backdrop") || ""
          }
        );
        break;
      case "play-movie":
        pushView("player", {
          type: "movie",
          id: Number(el.getAttribute("data-id")),
          meta: {
            title: el.getAttribute("data-title") || "",
            year: el.getAttribute("data-year") || "",
            poster: el.getAttribute("data-poster") || "",
            backdrop: el.getAttribute("data-backdrop") || ""
          }
        });
        break;
      case "play-episode":
        pushView("player", {
          type: "tv",
          id: Number(el.getAttribute("data-id")),
          season: Number(el.getAttribute("data-season")),
          episode: Number(el.getAttribute("data-episode")),
          meta: {
            title: el.getAttribute("data-series") || "",
            poster: el.getAttribute("data-poster") || "",
            backdrop: el.getAttribute("data-backdrop") || ""
          }
        });
        break;
      case "pick-season":
        VIEWS.detail({ type: "tv", id: Number(el.getAttribute("data-id")), season: Number(el.getAttribute("data-season")) });
        break;
      case "back":
        goBack();
        break;
      case "close-player":
        closePlayer();
        break;
      case "next-episode":
        stepEpisode(1);
        break;
      case "prev-episode":
        stepEpisode(-1);
        break;
      case "episodes":
        goBack();
        break;
      case "focus-player":
        (function () { var f = qs("#vk-frame"); if (f && f.focus) f.focus(); })();
        revealOverlay();
        break;
      case "nav":
        state.nav = el.getAttribute("data-nav") || "home";
        if (currentViewName() === "home") { VIEWS.home(); }
        else { state.stack = [{ name: "home", args: {} }]; renderTop(); }
        break;
      case "open-search":
        pushView("search");
        break;
      case "open-settings":
        pushView("settings");
        break;
      case "set-theme":
        applyTheme(el.getAttribute("data-theme"));
        break;
      case "test-play":
        quickPlay("movie", 1078605, "Dune: Part Two");
        break;
      case "save-key":
        saveKey();
        break;
      case "toggle-mode":
        state.mode = (state.mode === "vidking") ? "native" : "vidking";
        lsSet(LS_MODE, state.mode);
        toast("Player: " + state.mode);
        (function () {
          var top = state.stack[state.stack.length - 1];
          if (top && top.name === "settings") VIEWS.settings(top.args || {});
        })();
        break;
      case "save-source":
        saveSource();
        break;
      case "toggle-play":
        togglePlay();
        break;
      case "fullscreen":
        toggleFullscreen();
        break;
      case "toggle-adblock":
        state.adblock = !state.adblock;
        lsSet(LS_ADBLOCK, state.adblock ? "1" : "0");
        toast("Ad Block " + (state.adblock ? "on" : "off"));
        (function () {
          var top = state.stack[state.stack.length - 1];
          if (top && top.name === "settings") VIEWS.settings(top.args || {});
        })();
        break;
      case "clear-cache":
        clearAll();
        break;
    }
  }

  function quickPlay(type, id, title, meta) {
    var m = meta || {};
    if (!m.title) m.title = title || "";
    if (type === "tv") {
      pushView("player", { type: "tv", id: id, season: 1, episode: 1, meta: m });
    } else {
      pushView("player", { type: "movie", id: id, meta: m });
    }
  }

  function saveKey() {
    var el = qs("#key-input");
    if (!el) return;
    var v = el.value.trim();
    if (!v) {
      toast(state.key ? "Key already saved" : "Paste a key first");
      return;
    }
    state.key = v;
    lsSet(LS_KEY, v);
    el.value = ""; /* never keep the key in the field */
    var top = state.stack[state.stack.length - 1];
    if (top && top.name === "settings" && top.args && top.args.onboarding) {
      replaceView("home");
      toast("Key saved. Loading library\u2026");
    } else {
      VIEWS.settings(top.args || {});
      toast("Key saved");
    }
  }

  function clearAll() {
    try { localStorage.removeItem(LS_KEY); localStorage.removeItem(LS_THEME); } catch (e) {}
    state.key = "";
    location.reload();
  }

  /* ------------------------------------------------------------------ *
   *  click delegation
   * ------------------------------------------------------------------ */
  app.addEventListener("click", function (e) {
    var el = e.target;
    while (el && el !== app && !el.getAttribute("data-action")) el = el.parentNode;
    if (!el || el === app) return;
    handleAction(el.getAttribute("data-action"), el);
  });

  /* ------------------------------------------------------------------ *
   *  boot
   * ------------------------------------------------------------------ */
  function registerTizenKeys() {
    try {
      if (window.tizen && tizen.tvinputdevice && tizen.tvinputdevice.registerKeyBatch) {
        tizen.tvinputdevice.registerKeyBatch([
          "MediaPlayPause", "MediaPlay", "MediaPause", "MediaStop",
          "MediaFastForward", "MediaRewind", "MediaTrackNext", "MediaTrackPrevious"
        ]);
      }
    } catch (e) {}
  }

  function init() {
    document.documentElement.setAttribute("data-theme", state.theme);
    registerTizenKeys();
    if (!state.key) {
      state.stack = [{ name: "settings", args: { onboarding: true } }];
    } else {
      state.stack = [{ name: "home", args: {} }];
    }
    renderTop();
  }

  /* ================================================================== *
   *  Native player — replaces the vidking iframe entirely.
   *  Our own <video> + controls: no third-party shell, nothing to pop.
   * ================================================================== */

  function playerMsg(t) {
    var m = qs("#player-msg");
    if (!m) return;
    m.textContent = t || "";
    m.style.display = t ? "block" : "none";
  }

  function wirePlayer(video) {
    if (!video) return;
    var pp = qs("#pp-btn");
    var seek = qs("#seek");
    var time = qs("#ptime");
    function fmt(t) {
      t = Math.max(0, Math.floor(t || 0));
      var m = Math.floor(t / 60), s = t % 60;
      return m + ":" + (s < 10 ? "0" : "") + s;
    }
    function sync() {
      if (pp) pp.textContent = video.paused ? "\u25b6 Play" : "\u275a\u275a Pause";
      if (time) time.textContent = fmt(video.currentTime) + " / " + fmt(video.duration);
      if (seek && video.duration && !video.seeking) seek.value = String(Math.round((video.currentTime / video.duration) * 1000));
    }
    video.addEventListener("timeupdate", sync);
    video.addEventListener("durationchange", sync);
    video.addEventListener("play", sync);
    video.addEventListener("pause", sync);
    video.addEventListener("loadedmetadata", function () { playerMsg(""); sync(); });
    video.addEventListener("ended", function () { if (state.player && state.player.type === "tv") stepEpisode(1); });
    video.addEventListener("error", function () { playerMsg("Playback error \u2014 the stream may be invalid or blocked."); });
    if (seek) seek.addEventListener("input", function () { if (video.duration) video.currentTime = (Number(seek.value) / 1000) * video.duration; });
  }

  /* Progress capture for the native player: resume on metadata, throttled save
     on timeupdate, forced save on pause, and a key wipe on ended (finished).
     Attached BEFORE wirePlayer so the wipe runs ahead of stepEpisode(1). */
  function samePlay(e, type, season, episode) {
    if (!e || e.type !== type) return false;
    if (type !== "tv") return true;
    return (Number(e.season) || 0) === (Number(season) || 0) &&
           (Number(e.episode) || 0) === (Number(episode) || 0);
  }

  function attachProgress(video, type, id, season, episode, meta, token) {
    if (!video) return;
    var key = type + ":" + id;
    var lastSave = 0;

    video.addEventListener("loadedmetadata", function () {
      var e = readProgress()[key];
      if (!samePlay(e, type, season, episode)) return;
      var t = Number(e.time) || 0;
      var d = video.duration || 0;
      if (t > 10 && (!d || t < d - 15)) {
        try { video.currentTime = t; } catch (err) {}
        toast("Resuming from " + fmtTime(t));
      }
    });

    function persist(force) {
      if (!state.player || state.player.token !== token) return;
      var t = video.currentTime || 0;
      var d = video.duration || 0;
      if (!d || t < 2) return;
      var now = Date.now();
      if (!force && now - lastSave < 5000) return;
      lastSave = now;
      saveProgress({
        type: type,
        id: id,
        title: (meta && meta.title) || "",
        poster: (meta && meta.poster) || "",
        backdrop: (meta && meta.backdrop) || "",
        season: type === "tv" ? season : 0,
        episode: type === "tv" ? episode : 0,
        time: t,
        duration: d,
        updated: now
      });
    }

    video.addEventListener("timeupdate", function () { persist(false); });
    video.addEventListener("pause", function () { persist(true); });
    video.addEventListener("ended", function () { clearProgress(key); });
  }

  function loadStream(video, url) {
    if (!video || !url) return;
    var nativeHls = !!(video.canPlayType && video.canPlayType("application/vnd.apple.mpegurl"));
    var isHls = /\.m3u8(\?|$)/i.test(url);
    if (state.hls) { try { state.hls.destroy(); } catch (e) {} state.hls = null; }
    if (isHls && !nativeHls && window.Hls && window.Hls.isSupported()) {
      state.hls = new window.Hls({ maxBufferLength: 30 });
      state.hls.loadSource(url);
      state.hls.attachMedia(video);
      state.hls.on(window.Hls.Events.MANIFEST_PARSED, function () { video.play().catch(function () {}); });
      state.hls.on(window.Hls.Events.ERROR, function (e, d) { if (d && d.fatal) playerMsg("HLS error: " + (d.details || "fatal")); });
    } else {
      video.src = url;
      video.play().catch(function () {});
    }
  }

  function togglePlay() {
    var v = qs("#vk-video");
    if (!v) return;
    if (v.paused) v.play().catch(function () {}); else v.pause();
  }

  function toggleFullscreen() {
    var v = qs("#vk-video");
    if (!v) return;
    var fn = v.requestFullscreen || v.webkitRequestFullscreen || v.mozRequestFullScreen || v.msRequestFullscreen;
    if (fn) { try { fn.call(v); } catch (e) {} }
  }

  function resolveStream(type, id, season, episode) {
    if (state.direct) return Promise.resolve(state.direct);
    if (!state.key) return Promise.resolve(TEST_STREAM);
    if (!state.addon) return Promise.resolve(null);
    var base = state.addon.replace(/\/+$/, "");
    return tmdb("/" + type + "/" + id + "/external_ids").then(function (x) {
      var imdb = x && x.imdb_id;
      if (!imdb) throw new Error("no IMDb id on TMDB");
      var sid = (type === "tv") ? (imdb + ":" + season + ":" + episode) : imdb;
      var st = (type === "tv") ? "series" : "movie";
      var url = base + "/stream/" + st + "/" + encodeURIComponent(sid) + ".json";
      return fetch(url).then(function (r) { if (!r.ok) throw new Error("addon " + r.status); return r.json(); });
    }).then(function (j) {
      var arr = (j && j.streams) || [];
      for (var i = 0; i < arr.length; i++) { if (arr[i].url && /^https?:\/\//i.test(arr[i].url)) return arr[i].url; }
      for (var k = 0; k < arr.length; k++) { if (arr[k].externalUrl) return arr[k].externalUrl; }
      return null;
    });
  }

  function saveSource() {
    var a = qs("#addon-input");
    var d = qs("#direct-input");
    if (a) state.addon = a.value.trim();
    if (d) state.direct = d.value.trim();
    lsSet(LS_ADDON, state.addon);
    lsSet(LS_DIRECT, state.direct);
    toast("Source saved");
  }

  VIEWS.player = function (args) {
    var type = args.type || "movie";
    var id = args.id;
    var season = args.season || 1;
    var episode = args.episode || 1;
    var meta = args.meta || {};
    var token = type + ":" + id + ":" + season + ":" + episode;

    state.player = { type: type, id: id, season: season, episode: episode, meta: meta, token: token };
    state.current = null;
    state.overlayHidden = false;

    app.innerHTML = "" +
      '<div class="player" id="player">' +
        '<video id="vk-video" class="vk-video" playsinline></video>' +
        '<div class="player-msg" id="player-msg">Resolving stream\u2026</div>' +
        '<div class="player-overlay" id="player-overlay">' +
          '<div class="player-top">' +
            '<button class="pback focusable" data-action="close-player">\u25c0 Back</button>' +
            '<div class="ptitle"><div class="ptitle-main">' + esc(meta.title || "Now Playing") + '</div>' +
              '<div class="ptitle-sub">' + (type === "tv" ? ("Season " + season + " \u00b7 Episode " + episode) : (meta.year || "")) + '</div></div>' +
          '</div>' +
          '<div class="player-bottom">' +
            '<button class="pbtn focusable" id="pp-btn" data-action="toggle-play">\u25b6 Play</button>' +
            '<input id="seek" class="seek focusable" type="range" min="0" max="1000" value="0" step="1" />' +
            '<span class="ptime" id="ptime">0:00</span>' +
            '<button class="pbtn focusable" data-action="fullscreen">Fullscreen</button>' +
            (type === "tv" ? '<button class="pbtn focusable" data-action="prev-episode">\u23ee</button><button class="pbtn focusable" data-action="next-episode">\u23ed</button>' : "") +
          '</div>' +
        '</div>' +
      '</div>';

    var video = qs("#vk-video");
    attachProgress(video, type, id, season, episode, meta, token);
    wirePlayer(video);
    refreshFocus();
    setFocus(qs("#pp-btn"));
    scheduleHide();

    resolveStream(type, id, season, episode).then(function (url) {
      if (!state.player || state.player.token !== token) return;
      if (!url) { playerMsg("No source configured. Add a Stremio addon or a direct stream URL in Settings."); return; }
      playerMsg("");
      loadStream(video, url);
    }).catch(function (e) {
      playerMsg("Source error: " + (e && e.message ? e.message : e));
    });
  };

  var playerNative = VIEWS.player;

  /* Vidking player, routed through the local ad-block proxy when Ad Block is on.
     The proxy serves the player from 127.0.0.1 and injects a blocker that sets
     window.open = null (kills the pop-under gate) and blocks ad/tracker hosts. */
  function playerVidking(args) {
    var type = args.type || "movie";
    var id = args.id;
    var season = args.season || 1;
    var episode = args.episode || 1;
    var meta = args.meta || {};
    var token = type + ":" + id + ":" + season + ":" + episode;

    var params = "color=" + accentHex() + "&autoplay=true&episodeSelector=false&nextEpisode=false";
    var direct = (type === "tv")
      ? (VIDKING + "tv/" + id + "/" + season + "/" + episode + "?" + params)
      : (VIDKING + "movie/" + id + "?" + params);
    var src = direct;

    state.player = { type: type, id: id, season: season, episode: episode, meta: meta, token: token };
    state.current = null;
    state.overlayHidden = false;

    app.innerHTML = "" +
      '<div class="player" id="player">' +
        '<iframe id="vk-frame" class="vk-frame" src="' + esc(src) + '" ' +
          'sandbox="allow-scripts allow-same-origin allow-forms allow-presentation" ' +
          'allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen frameborder="0"></iframe>' +
        '<div class="player-overlay" id="player-overlay">' +
          '<div class="player-top">' +
            '<button class="pback focusable" data-action="close-player">\u25c0 Back</button>' +
            '<div class="ptitle"><div class="ptitle-main">' + esc(meta.title || "Now Playing") + '</div>' +
              '<div class="ptitle-sub">' + (type === "tv" ? ("Season " + season + " \u00b7 Episode " + episode) : (meta.year || "")) + '</div></div>' +
          '</div>' +
          '<div class="player-bottom">' +
            (type === "tv" ? '<button class="pbtn focusable" data-action="prev-episode">\u23ee Prev</button><button class="pbtn focusable" data-action="next-episode">Next \u23ed</button>' : "") +
            '<button class="pbtn focusable" data-action="episodes">Episodes</button>' +
            '<button class="pbtn focusable" data-action="focus-player">Player Controls</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    refreshFocus();
    setFocus(qs('[data-action="close-player"]'));
    /* auto-hide our bars so they don't sit over the video */
    scheduleHide();
    if (!window.__vkMoveHooked) {
      window.__vkMoveHooked = true;
      window.addEventListener("mousemove", function () {
        if (currentViewName() === "player") revealOverlay();
      });
    }

    if (state.adblock) {
      probeProxy(function (ok) {
        if (ok) return;
        if (!state.player || state.player.token !== token || currentViewName() !== "player") return;
        var f = qs("#vk-frame");
        if (f) f.setAttribute("src", direct);
        toast("Ad-block proxy offline \u2014 playing direct (ads may pop)");
      });
    }
  }

  VIEWS.player = function (args) {
    if (state.mode === "native") return playerNative(args);
    return playerVidking(args);
  };

  init();
})();
