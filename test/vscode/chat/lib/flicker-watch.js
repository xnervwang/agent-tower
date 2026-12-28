// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Records the changes a chat page makes to what it has already drawn. The window steps that look for a page that
 * flickers as a reply comes in (lib/reply-flicker.js) use it, and so do the probes that do the same on Claude Code's
 * and Codex's own pages (lib/cc-probe.js, lib/cx-jumps-compare.js). It judges no pixel. In the page, watch() keeps,
 * with the time of each (wall-clock milliseconds, as the window's screencast stamps its frames):
 *   - every layout-shift entry the page's PerformanceObserver gives, with its score, whether input came just before it,
 *     and the elements that moved (their row's data-id where they have one, and whether they are in the part of the
 *     page that holds the message box);
 *   - the words the step sends from the message box itself (sendFromBox()), and the frames the box holds them for;
 *   - every element under the log that is taken out or put in once the page has drawn it: a row of the log (a child of
 *     the element that holds the rows) or a part inside a row, each with its row's id (data-id, or its words where the
 *     row has no id), and whether an element put in is one that was taken out a moment before;
 *   - the log's scrollTop, scrollHeight and clientHeight on every animation frame where one of them changed, with its
 *     padding below the last row then (Agent Tower's log runs down behind the message box and pads its end by the
 *     box's height, chat-log.css #log);
 *   - how many rows the log shows, whether the page is hidden, whether the opening block (#atSplash) is over it,
 *     whether its message box shows with the box's row of buttons held back (#tools hidden while the page opens), and
 *     the page's turn status, on each frame they change;
 *   - every image and every Mermaid diagram's picture (.diagram-picture) under the log taken out or put in, by its
 *     source, and whether one put in is one the log had shown before;
 *   - the labels the step gives its actions (mark()), and, from the time the watch begins, each message the page is
 *     sent (its type), each time the document is hidden or shown, and each long task (50 ms or more) of the page (those
 *     since its start too), so that what a page did as it was shown again can be read beside the window's frames.
 * The log is the element `log` names (Agent Tower's #log), or with 'auto' Agent Tower's #log where the page has one and
 * otherwise the largest element of the page that scrolls up and down (Claude Code's and Codex's own pages, which give
 * theirs no id); its rows are the children of the first element under it with more than one child. install() puts
 * watch() in every frame the window loads from then on, so that a page built again (a tab shown again, a reload) is
 * read from its start. It also puts openingWatch() in every page of a webview: that tells the test through a binding
 * each time the page shows or stops showing the opening block, with the webview's origin (one for each tab) and the
 * conversation, so that the tabs which showed it are known after those pages are gone (openings()). It reads the block
 * from the changes to the document, which come as the page makes them, rather than from a timer of the page's.
 *
 * In the test, judge() reads one stretch of such a record:
 *   cls        the sum of the layout-shift scores with no input just before them, and the largest one, leaving out
 *              what the message box's part of the page alone moves while the box holds the step's own words
 *   rebuilt    rows drawn, taken out and put in again with the same id within REBUILD_MS: the row built anew
 *   redrawn    parts inside a row drawn, taken out and put in again with the same words within REDRAW_MS, by row
 *   back       frames on which a log that was at its end (END_PX) scrolled up by more than a pixel, leaving out a
 *              frame, while the box holds words the step put in it itself, on which the log's padding below its last
 *              row fell by as much as its scrollTop or more: the log followed its end down as the box let go of the
 *              step's words and grew short again
 *   behind     stretches longer than BEHIND_MS in which a log that had been at its end was not, with no scroll of the
 *              step's own between
 *   shrunk     frames on which the log's scrollHeight fell by more than SHRINK_PX
 *   blank      frames on which the log showed no row after it had shown some, or the page was hidden after it showed
 *   bareBox    frames on which the page, with no opening block over it, showed its message box without the box's row
 *              of buttons
 *   media      images and diagram pictures drawn, taken out and made anew with the same source within REDRAW_MS
 */
const fs = require('fs');
const path = require('path');

const REBUILD_MS = 2000;
const REDRAW_MS = 300;
const END_PX = 2;
const BEHIND_MS = 150;
const SHRINK_PX = 8;

/* ---- in the page ---- */

function watch(cfg) {
  if (typeof window === 'undefined' || typeof document === 'undefined' || location.protocol === 'vscode-file:') return false;
  if (cfg.until && Date.now() > cfg.until) return false;
  const was = window.__fw;
  if (was && (was.on || was.waiting)) { if (cfg.mark) was.markAt(cfg.mark); return true; }
  const epoch = () => Math.round((performance.timeOrigin + performance.now()) * 10) / 10;
  const st = { on: false, waiting: true, from: epoch(), marks: [], shifts: [], muts: [], scroll: [], seen: [], frames: [], msgs: [], vises: [], longs: [], logs: 0,
    cap: cfg.cap || 60000, lsOk: false, lsErr: '', mark: cfg.mark || 'start', conversation: '' };
  window.__fw = st;
  st.markAt = (name) => { st.mark = name; st.marks.push({ t: epoch(), name }); };
  /* The words the step puts in the page's message box itself (sendFromBox()), each with the stretch the box holds them
     for: from the frame before the last one drawn before they went in (`after`) to the frame after the first one drawn
     once the box no longer holds them (`to`, 0 while it does). The page keeps a message's words in its box until its
     panel says it took the message (media/chat.js sendTaken), which a frame or two can show. */
  st.boxes = [];
  st.ownBox = (words) => {
    const t = epoch();
    for (const b of st.boxes) if (!b.to) b.to = t;
    const f = st.frames;
    if (st.boxes.length < st.cap) st.boxes.push({ after: f.length > 1 ? f[f.length - 2] : f.length ? f[0] : t, at: t, gone: 0, to: 0, words: String(words || '') });
    return true;
  };
  st.marks.push({ t: st.from, name: st.mark });
  const push = (arr, x) => { if (arr.length < st.cap) arr.push(x); };
  /* Listens for the messages the page is sent, for its document being hidden and shown, and for its long tasks
     (buffered, so those since the page's start are included). The listeners are added when the watch begins, once the
     page has its log: a webview's page is written into a document that ran this script first, and writing it removes
     the listeners that document had. */
  const hear = () => {
    addEventListener('message', (e) => { const d = e && e.data; push(st.msgs, { t: epoch(), type: d && typeof d === 'object' ? String(d.type || '?').slice(0, 40) : typeof d }); }, true);
    document.addEventListener('visibilitychange', () => push(st.vises, { t: epoch(), hidden: document.hidden }));
    try {
      new PerformanceObserver((list) => { for (const e of list.getEntries()) push(st.longs, { t: Math.round((performance.timeOrigin + e.startTime) * 10) / 10, d: Math.round(e.duration) }); })
        .observe({ type: 'longtask', buffered: true });
    } catch (_) { /* no long tasks to read */ }
  };
  const describe = (e) => {
    if (!e || e.nodeType !== 1) return e && e.nodeType === 3 ? '#text' : '?';
    const cls = typeof e.className === 'string' ? e.className.split(/\s+/).filter(Boolean).slice(0, 2).join('.') : '';
    return `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${cls ? `.${cls}` : ''}`;
  };
  const words = (e) => String(e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const rect = (r) => (r ? [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] : null);
  let log = null, rowsAt = null, mo = null;
  const addedAt = new WeakMap();
  const taken = new WeakSet();
  const painted = new WeakSet();
  /* The images and diagram pictures the log has had. */
  const mediaSeen = new WeakSet();
  const mediaIn = (n) => (n.nodeType !== 1 ? [] : [...(n.matches('img, .diagram-picture') ? [n] : []), ...n.querySelectorAll('img, .diagram-picture')]);
  const mediaKey = (m) => {
    if (m.tagName === 'IMG') { const src = (m.dataset && m.dataset.src) || m.getAttribute('src') || ''; return `img:${src.length}:${src.slice(-24)}`; }
    const pre = m.parentElement && m.parentElement.querySelector('pre');
    return `diagram:${pre ? String(pre.textContent).slice(0, 60) : ''}`;
  };
  const findLog = () => {
    const sel = cfg.log || '#log';
    if (sel !== 'auto') return document.querySelector(sel);
    const own = document.getElementById('log');
    if (own && document.getElementById('input')) return own;
    let best = null, area = 0;
    for (const e of document.querySelectorAll('div, main, section, ul, ol')) {
      const s = getComputedStyle(e);
      if (!/(auto|scroll|overlay)/.test(s.overflowY)) continue;
      const r = e.getBoundingClientRect();
      const a = r.width * r.height;
      if (r.height > innerHeight * 0.3 && a > area) { area = a; best = e; }
    }
    return best;
  };
  /* The element whose children are the log's rows. */
  const rowsOf = (l) => {
    let e = l;
    for (let i = 0; i < 8 && e && e.children.length === 1; i++) e = e.children[0];
    return e || l;
  };
  const rowOf = (n) => {
    let e = n;
    while (e && e.parentElement && e.parentElement !== rowsAt) e = e.parentElement;
    return e && e.parentElement === rowsAt ? e : null;
  };
  const keyOf = (row) => (row.dataset && row.dataset.id) || (row.id ? `#${row.id}` : `${describe(row)}:${words(row).slice(0, 40)}`);
  const frameSince = (t) => st.frames.length > 0 && st.frames[st.frames.length - 1] > t;
  /* Whether an element was on the page through a frame: one put in since the watch began counts once a frame has been
     drawn since; one that was there before counts where its row was seen drawn. */
  const drawn = (n, row) => {
    const a = addedAt.get(n);
    if (a !== undefined) return frameSince(a);
    return !!row && (painted.has(row) || painted.has(n));
  };
  const observe = () => {
    if (mo) mo.disconnect();
    rowsAt = rowsOf(log);
    for (const m of mediaIn(log)) mediaSeen.add(m);
    mo = new MutationObserver((recs) => {
      const t = epoch();
      for (const r of recs) {
        if (r.type !== 'childList') continue;
        const atRows = r.target === rowsAt;
        const row = atRows ? null : rowOf(r.target);
        if (!atRows && !row && r.target !== log && !log.contains(r.target)) continue;
        for (const n of r.removedNodes) {
          if (n.nodeType !== 1) continue;
          const host = atRows ? n : row;
          if (!host || !drawn(n, host)) continue;
          taken.add(n);
          push(st.muts, { t, m: st.mark, k: 'del', l: atRows ? 'row' : 'part', row: keyOf(host), tag: describe(n), w: words(n), n: n.getElementsByTagName('*').length });
          for (const x of mediaIn(n)) push(st.muts, { t, m: st.mark, k: 'del', l: 'media', row: keyOf(host), tag: describe(x), key: mediaKey(x) });
        }
        for (const n of r.addedNodes) {
          if (n.nodeType !== 1) continue;
          addedAt.set(n, t);
          const host = atRows ? n : row;
          if (!host) continue;
          push(st.muts, { t, m: st.mark, k: taken.has(n) ? 'move' : 'add', l: atRows ? 'row' : 'part', row: keyOf(host), tag: describe(n), w: words(n) });
          for (const x of mediaIn(n)) {
            push(st.muts, { t, m: st.mark, k: mediaSeen.has(x) ? 'move' : 'add', l: 'media', row: keyOf(host), tag: describe(x), key: mediaKey(x) });
            mediaSeen.add(x);
          }
        }
      }
    });
    mo.observe(log, { childList: true, subtree: true });
    st.logs++;
  };
  let lastSig = '';
  const tick = () => {
    if (!st.on) return;
    const t = epoch();
    if (st.frames.length < st.cap) st.frames.push(t);
    if (!log || !log.isConnected) {
      const l = findLog();
      if (l) { log = l; observe(); push(st.marks, { t, name: `${st.mark} (log found again)` }); }
    }
    if (log) {
      if (rowsAt && !rowsAt.isConnected) observe();
      const top = Math.round(log.scrollTop * 10) / 10, h = log.scrollHeight, ch = log.clientHeight;
      const last = st.scroll[st.scroll.length - 1];
      if (!last || last.top !== top || last.h !== h || last.ch !== ch) {
        const pb = Math.round((parseFloat(getComputedStyle(log).paddingBottom) || 0) * 10) / 10;
        push(st.scroll, { t, top, h, ch, pb, m: st.mark });
      }
      let vis = 0;
      for (const r of rowsAt.children) {
        const b = r.getBoundingClientRect();
        if (b.height > 0.5) { painted.add(r); vis++; }
      }
      const body = document.body;
      const mid = document.getElementById('middle');
      const hid = document.hidden || !body || getComputedStyle(body).visibility === 'hidden' || (!!mid && getComputedStyle(mid).opacity === '0');
      const s = body ? (body.dataset.status || '') : '';
      const cover = !!document.getElementById('atSplash');
      const box = document.getElementById('composer');
      const tools = document.getElementById('tools');
      const bare = !!box && !!tools && box.getClientRects().length > 0 && getComputedStyle(tools).visibility === 'hidden';
      const sig = `${vis}|${hid ? 1 : 0}|${s}|${cover ? 1 : 0}|${bare ? 1 : 0}`;
      if (sig !== lastSig) { push(st.seen, { t, vis, hid, s, cover, bare, m: st.mark }); lastSig = sig; }
    }
    for (const b of st.boxes) {
      if (b.to) continue;
      if (b.gone) { b.to = t; continue; }
      const i = document.getElementById('input');
      if (!i || !String(i.value || '').includes(b.words)) b.gone = t;
    }
    if (cfg.maxMs && t - st.from > cfg.maxMs) { st.on = false; if (mo) mo.disconnect(); return; }
    requestAnimationFrame(tick);
  };
  const begin = () => {
    st.waiting = false;
    st.on = true;
    hear();
    st.started = epoch();
    st.conversation = (document.body && document.body.dataset.conversation) || '';
    try {
      /* The part of the page that holds the message box (Agent Tower's footer#bottom). */
      const boxPart = () => { const i = document.getElementById('input'); return i ? i.closest('footer') || i.parentElement : null; };
      const po = new PerformanceObserver((list) => {
        const bp = boxPart();
        for (const e of list.getEntries()) {
          push(st.shifts, { t: Math.round((performance.timeOrigin + e.startTime) * 10) / 10, v: Math.round(e.value * 100000) / 100000, input: !!e.hadRecentInput, m: st.mark,
            src: (e.sources || []).slice(0, 4).map((x) => {
              const n = x.node && x.node.nodeType === 1 ? x.node : x.node && x.node.parentElement;
              const r = n && n.closest ? n.closest('[data-id]') : null;
              return { n: `${describe(x.node)}${r ? `@${r.dataset.id}` : ''}`, p: rect(x.previousRect), c: rect(x.currentRect), ...(bp && n && bp.contains(n) ? { box: true } : {}) };
            }) });
        }
      });
      po.observe({ type: 'layout-shift', buffered: true });
      st.lsOk = true;
    } catch (e) { st.lsErr = String(e && e.message); }
    log = findLog();
    if (log) observe();
    requestAnimationFrame(tick);
  };
  /* Waits for the page's log, and for the conversation `cfg.conversation` where it names one. */
  const giveUp = Date.now() + (cfg.waitMs || 120000);
  const look = () => {
    const ok = document.body && findLog() && (!cfg.conversation || document.body.dataset.conversation === cfg.conversation);
    if (ok) { begin(); return; }
    if (Date.now() > giveUp) { st.waiting = false; return; }
    setTimeout(look, 25);
  };
  look();
  return true;
}
/* Labels what the step does from now on; returns false where the page has no watch. */
function mark(name) {
  const st = window.__fw;
  if (!st) return false;
  st.markAt(name);
  return st.on;
}
/* Sends `words` from the page's message box, as lib/claude-page-steady.js sendThroughForm does (the words put in the
   box and the form submitted, in one task), first telling the page's watch that the box holds words of the step's own
   (ownBox()); false where the page has no box. */
function sendFromBox(words) {
  const input = document.getElementById('input'), form = document.getElementById('composer');
  if (!input || !form) return false;
  const st = window.__fw;
  if (st && typeof st.ownBox === 'function') st.ownBox(words);
  input.value = words;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  form.requestSubmit();
  return true;
}
/* What the watch kept from wall-clock time `from` on, without stopping it. */
function take(from = 0) {
  const st = window.__fw;
  if (!st) return null;
  const after = (x) => x.t >= from;
  return { on: st.on, from: st.from, started: st.started || 0, lsOk: st.lsOk, lsErr: st.lsErr, logs: st.logs, conversation: st.conversation,
    marks: st.marks.filter(after), shifts: st.shifts.filter(after), muts: st.muts.filter(after), scroll: st.scroll.filter(after), seen: st.seen.filter(after),
    frames: st.frames.filter((t) => t >= from), msgs: (st.msgs || []).filter(after), vises: (st.vises || []).filter(after), longs: (st.longs || []).filter(after),
    boxes: (st.boxes || []).filter((b) => !b.to || b.to >= from).map((b) => ({ after: b.after, at: b.at, gone: b.gone, to: b.to })),
    dpr: window.devicePixelRatio || 1, view: [innerWidth, innerHeight] };
}
/* Stops the watch; what it kept. */
function stop() {
  const st = window.__fw;
  if (!st) return null;
  const got = take(0);
  st.on = false;
  window.__fw = null;
  return got;
}

/* Runs in every page of a webview until `cfg.until`. Each time the page starts or stops showing the opening block
   (#atSplash), it calls the binding __fwOpening with the time, the webview (the id its frames' addresses carry, since
   every webview of a window has the same origin), the conversation the block or the page names, whether the page is
   a chat page, and what saw it (`by`: a change to the document, or a look every 8 ms).
   The changes to the document are what it goes by: as a webview's page opens, its timers can be held back for most of
   a second while the page goes on drawing, long enough for the page to show the block and take it away before the
   next look. The frame this script starts in gets a blank page of the webview's own, which keeps the frame's window
   and so this script, and the page is written into that page's document once it has loaded; so the observer moves to
   the document the frame has as that page loads (its DOMContentLoaded reaches the window), and at each look besides.
   It is let go of once the page has its log and no block, and a block put in and taken out again between two of its
   readings is read from the changes themselves. */
function openingWatch(cfg) {
  if (typeof window === 'undefined' || typeof document === 'undefined' || location.protocol === 'vscode-file:') return false;
  if (cfg.until && Date.now() > cfg.until) return false;
  const epoch = () => Math.round((performance.timeOrigin + performance.now()) * 10) / 10;
  const end = Date.now() + (cfg.maxMs || 120000);
  let was = null;
  const send = (on, sp, by) => {
    was = on;
    const conv = (sp && sp.dataset && sp.dataset.conversation) || (document.body && document.body.dataset.conversation) || '';
    /* Every webview of the window has the same origin; its frames' addresses name the webview (id=). */
    let view = '';
    try { view = new URLSearchParams(location.search).get('id') || ''; } catch (_) { view = ''; }
    try { if (typeof window.__fwOpening === 'function') window.__fwOpening({ t: epoch(), view: view || location.href.slice(0, 160), href: location.href.slice(0, 160), splash: on, conv, chat: !!document.getElementById('log'), by }); } catch (_) { /* gone */ }
  };
  const tell = (gone = false, by = 'look') => {
    const sp = document.getElementById && document.getElementById('atSplash');
    const on = !gone && !!sp;
    if (on !== was) send(on, sp, by);
  };
  const putIn = (recs) => {
    for (const r of recs) {
      for (const n of r.addedNodes) {
        if (n.nodeType !== 1) continue;
        const b = n.id === 'atSplash' ? n : n.querySelector('#atSplash');
        if (b) return b;
      }
    }
    return null;
  };
  let mo = null, reading = null, done = false;
  const letGo = () => { done = true; mo.disconnect(); };
  /* Puts the observer on the document the frame has now. */
  const read = () => {
    if (!mo || done || reading === document) return;
    try { mo.disconnect(); mo.observe(document, { childList: true, subtree: true }); reading = document; } catch (_) { /* the looks only */ }
  };
  try {
    mo = new MutationObserver((recs) => {
      if (Date.now() > end) { letGo(); return; }
      if (was !== true && !document.getElementById('atSplash')) { const b = putIn(recs); if (b) send(true, b, 'change'); }
      tell(false, 'change');
      if (!was && document.getElementById('log')) letGo();
    });
  } catch (_) { mo = null; }
  read();
  addEventListener('DOMContentLoaded', read);
  const look = () => { if (Date.now() > end) return; read(); tell(); setTimeout(look, 8); };
  look();
  addEventListener('pagehide', () => tell(true));
  return true;
}

/* ---- in the test ---- */

/* The page frames of window `page` loaded in the next `ms` milliseconds start a watch as soon as they have a log, and
   tell the test when they show the opening block (openingWatch, read with openings()). */
async function install(page, { ms = 20 * 60000, maxMs = 10 * 60000, log = '#log' } = {}) {
  if (page.__fwUntil && page.__fwUntil > Date.now() + 60000) return;
  page.__fwUntil = Date.now() + ms;
  await page.addInitScript(watch, { until: page.__fwUntil, maxMs, log, mark: 'opening' });
  if (!page.__fwOpen) {
    page.__fwOpen = [];
    try {
      await page.exposeBinding('__fwOpening', (src, ev) => { if (ev && typeof ev === 'object') page.__fwOpen.push({ ...ev, at: Date.now() }); });
      await page.addInitScript(openingWatch, { until: page.__fwUntil, maxMs });
      page.__fwOpenOk = true;
    } catch (e) { page.__fwOpenErr = String(e && e.message); }
  }
}
/* The opening-block events the webviews of window `page` reported for conversation `conv` between wall-clock times
   `from` and `to`. Returns { ok, tabs }: for each webview (one tab) that showed the block, when it first showed it and
   when it last stopped showing it, and every event in the stretch (`seen`); `err` when the watch could not be installed
   in the window. */
function openings(page, conv, from, to) {
  if (!page.__fwOpenOk) return { ok: false, err: page.__fwOpenErr || 'not installed', tabs: [] };
  const evs = page.__fwOpen.filter((e) => e.t >= from && e.t <= to);
  const tabs = new Map();
  for (const e of evs) {
    if (!e.splash || (conv && e.conv && e.conv !== conv)) continue;
    const x = tabs.get(e.view) || { view: e.view, first: e.t, shows: 0 };
    x.shows++;
    tabs.set(e.view, x);
  }
  for (const x of tabs.values()) {
    const offs = evs.filter((e) => e.view === x.view && !e.splash && e.t >= x.first);
    x.last = offs.length ? offs[offs.length - 1].t : null;
  }
  return { ok: true, tabs: [...tabs.values()].sort((a, b) => a.first - b.first), events: evs.length,
    seen: evs.map((e) => ({ t: Math.round(e.t - from), view: String(e.view).slice(0, 12), splash: e.splash, conv: String(e.conv).slice(0, 8), chat: e.chat, by: e.by || '' })) };
}
const begin = (f, opts = {}) => f.evaluate(watch, { log: '#log', maxMs: 10 * 60000, ...opts });

/* Records the window frame by frame (the DevTools screencast) until stop(); restart() after a reload of the window. */
async function screencast(page, { maxWidth = 1100, maxHeight = 1000, quality = 55 } = {}) {
  const frames = [];
  let cdp = null;
  const start = async () => {
    cdp = await page.context().newCDPSession(page);
    cdp.on('Page.screencastFrame', (f) => {
      frames.push({ at: Math.round(f.metadata.timestamp * 1000), data: f.data, w: f.metadata.deviceWidth || 0 });
      if (frames.length > 20000) frames.shift();
      cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality, maxWidth, maxHeight, everyNthFrame: 1 });
  };
  const end = async () => {
    if (!cdp) return;
    await cdp.send('Page.stopScreencast').catch(() => {});
    await cdp.detach().catch(() => {});
    cdp = null;
  };
  await start();
  return { frames, stop: end, async restart() { await end(); await start(); } };
}

/* Runs in the window's page. Returns the share of the pixels of screencast frame `b64` (a JPEG of a page `w` CSS pixels
   wide) inside `rect` (CSS pixels) that differ from the part's most common shade by more than INK_STEP: words, lines
   and icons. A part that shows nothing gives 0: VS Code's own faint mark, drawn where no editor is open, stays under
   the step. */
const INK_STEP = 32;
async function inkOf({ b64, w, rect, step }) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
  const k = w ? bmp.width / w : 1;
  const sx = Math.max(0, Math.floor(rect.x * k)), sy = Math.max(0, Math.floor(rect.y * k));
  const sw = Math.max(1, Math.min(bmp.width - sx, Math.floor(rect.width * k))), sh = Math.max(1, Math.min(bmp.height - sy, Math.floor(rect.height * k)));
  const c = new OffscreenCanvas(sw, sh);
  const g = c.getContext('2d');
  g.drawImage(bmp, sx, sy, sw, sh, 0, 0, sw, sh);
  const d = g.getImageData(0, 0, sw, sh).data;
  const hist = new Array(256).fill(0);
  const lum = new Uint8Array(sw * sh);
  for (let i = 0, j = 0; i < d.length; i += 4, j++) { const l = (d[i] * 3 + d[i + 1] * 6 + d[i + 2]) / 10 | 0; lum[j] = l; hist[l]++; }
  let mode = 0;
  for (let l = 1; l < 256; l++) if (hist[l] > hist[mode]) mode = l;
  let ink = 0;
  for (let j = 0; j < lum.length; j++) if (Math.abs(lum[j] - mode) > step) ink++;
  return Math.round((ink / lum.length) * 1e6) / 1e6;
}
/* Returns [{ at, ink }]: the ink (inkOf) of each screencast frame in `frames` taken between wall-clock times `from` and
   `to`, inside the part of window `page` that selector `sel` picks, leaving out `top` pixels at its top (a tab bar) and
   `bottom` pixels at its bottom. */
async function inks(page, frames, from, to, { sel = '#workbench\\.parts\\.editor', top = 40, bottom = 10 } = {}) {
  const box = await page.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }, sel).catch(() => null);
  if (!box) return [];
  const rect = { x: box.x + 4, y: box.y + top, width: Math.max(1, box.width - 8), height: Math.max(1, box.height - top - bottom) };
  const out = [];
  for (const f of frames.filter((x) => x.at >= from && x.at <= to)) {
    const ink = await page.evaluate(inkOf, { b64: f.data, w: f.w, rect, step: INK_STEP }).catch(() => -1);
    out.push({ at: f.at, ink });
  }
  return out;
}
/* The part shows nothing: fewer than BLANK_INK of its pixels stand out. */
const BLANK_INK = 0.0005;
/* What `seen` (inks()) shows of a switch at wall-clock time `at`: the frames after it that showed nothing in the part
   (blank), the times of the first and the last of them, and the time of the first frame after them that shows
   something. */
function blanks(seen, at) {
  const after = seen.filter((x) => x.at >= at && x.ink >= 0);
  const empty = after.filter((x) => x.ink < BLANK_INK);
  const first = empty[0] || null;
  const last = empty[empty.length - 1] || null;
  const back = last ? after.find((x) => x.at > last.at && x.ink >= BLANK_INK) : null;
  return { frames: after.length, blank: empty.length, firstAt: first ? Math.round(first.at - at) : null, lastAt: last ? Math.round(last.at - at) : null,
    shownAt: back ? Math.round(back.at - at) : null, blankMs: first && back ? Math.round(back.at - first.at) : 0 };
}

const r1 = (v) => Math.round(v * 10) / 10;
const fromEnd = (s) => s.h - s.top - s.ch;

/* What record `got` (take()) shows in wall-clock stretch [from, to]; `own` lists the times of scrolls the step made
   itself, which are no jump. */
function judge(got, from, to, { own = [] } = {}) {
  if (!got) return { read: false };
  const inside = (x) => x.t >= from && x.t <= to;
  /* Three kinds of layout shift are left out. The first comes under the opening block or while the page is hidden, in
     the frame it came in or the one before it (got.seen, the page's state on each frame it changed): what moved there
     was not shown before it moved, or not after. The second is a shift all of whose sources had no box in the frame
     before (previousRect 0x0): a row the browser skipped while it was out of sight (chat.css content-visibility: auto)
     has no box for anything in it, and when the row is laid out again as it comes into sight, the browser reports its
     contents as shifted from nowhere. The third is a shift all of whose sources are in the part of the page that holds
     the message box, while the box holds words the step put in it itself (got.boxes, sendFromBox()): the box made taller
     by what the step sent and, once the panel took it, short again. A user's words come with their keys, and the
     browser leaves out what moves just after them (hadRecentInput); the step's are put in by a script. */
  const stateAt = (t) => { let x = null; for (const y of got.seen || []) { if (y.t > t) break; x = y; } return x; };
  const unseen = (sh) => [stateAt(sh.t - 20), stateAt(sh.t)].some((x) => !!x && (x.cover || x.hid));
  const appearing = (sh) => Array.isArray(sh.src) && sh.src.length > 0 && sh.src.every((x) => Array.isArray(x.p) && x.p[2] === 0 && x.p[3] === 0);
  const boxes = Array.isArray(got.boxes) ? got.boxes : [];
  const ownBox = (sh) => Array.isArray(sh.src) && sh.src.length > 0 && sh.src.every((x) => x.box === true) && boxes.some((b) => sh.t > b.after && (!b.to || sh.t <= b.to));
  const all = got.shifts.filter((s) => inside(s) && !s.input);
  const shifts = all.filter((s) => !unseen(s) && !appearing(s) && !ownBox(s));
  const leftOut = { unseen: all.filter(unseen).length, appearing: all.filter((s) => !unseen(s) && appearing(s)).length, ownBox: all.filter((s) => !unseen(s) && !appearing(s) && ownBox(s)).length };
  const cls = Math.round(shifts.reduce((a, s) => a + s.v, 0) * 100000) / 100000;
  const top = [...shifts].sort((a, b) => b.v - a.v).slice(0, 5);
  const muts = got.muts.filter(inside);
  const quiet = (k) => /^#(status|queued)$/.test(k) || /status|working|spinner/i.test(k.split(':')[0]);
  const rebuilt = [];
  const dels = muts.filter((m) => m.k === 'del' && m.l === 'row' && !quiet(m.row));
  for (const d of dels) {
    const a = muts.find((m) => m.k === 'add' && m.l === 'row' && m.row === d.row && m.t >= d.t && m.t <= d.t + REBUILD_MS);
    if (a) rebuilt.push({ row: d.row, at: d.t, back: r1(a.t - d.t), tag: d.tag, w: d.w.slice(0, 50), m: d.m });
  }
  const moved = muts.filter((m) => m.k === 'move' && m.l === 'row').length;
  const redrawn = {};
  let redrawnAll = 0;
  const pdels = muts.filter((m) => m.k === 'del' && m.l === 'part' && m.w);
  const used = new Set();
  for (const d of pdels) {
    const i = muts.findIndex((m, j) => !used.has(j) && m.k === 'add' && m.l === 'part' && m.row === d.row && m.tag === d.tag && m.w === d.w && m.t >= d.t && m.t <= d.t + REDRAW_MS);
    if (i < 0) continue;
    used.add(i);
    redrawnAll++;
    const r = redrawn[d.row] || (redrawn[d.row] = { n: 0, first: d.t, tags: {} });
    r.n++;
    r.tags[d.tag] = (r.tags[d.tag] || 0) + 1;
  }
  const sc = got.scroll.filter((s) => s.t >= from - 50 && s.t <= to);
  const back = [], shrunk = [], behind = [];
  let lost = null;
  const ownNear = (t) => own.some((o) => Math.abs(o - t) < 250);
  /* The log's end padded by the message box's height, a box made short again as it lets go of the step's own words
     takes as much off the log's scrollHeight, and the browser brings the scrollTop of a log at its end down with it:
     the log follows its end, which comes down, and has not scrolled up. Only that much of a fall is the box's, and only
     while the box holds such words (as ownBox() above). */
  const boxFall = (a, b) => boxes.some((x) => b.t > x.after && (!x.to || b.t <= x.to)) && (a.pb || 0) - (b.pb || 0) >= a.top - b.top - 1;
  for (let i = 1; i < sc.length; i++) {
    const a = sc[i - 1], b = sc[i];
    if (b.t < from) continue;
    if (fromEnd(a) <= END_PX && b.top < a.top - 1 && !ownNear(b.t) && !boxFall(a, b)) back.push({ at: b.t, from: a.top, to: b.top, h: [a.h, b.h], pb: [a.pb || 0, b.pb || 0], m: b.m });
    if (b.h < a.h - SHRINK_PX && b.ch === a.ch) shrunk.push({ at: b.t, from: a.h, to: b.h, m: b.m });
    if (fromEnd(a) <= END_PX && fromEnd(b) > END_PX && !ownNear(b.t)) lost = { at: b.t, far: fromEnd(b), m: b.m };
    else if (lost && fromEnd(b) <= END_PX) {
      if (b.t - lost.at > BEHIND_MS) behind.push({ ...lost, ms: r1(b.t - lost.at) });
      lost = null;
    } else if (lost) lost.far = Math.max(lost.far, fromEnd(b));
  }
  if (lost && to - lost.at > BEHIND_MS) behind.push({ ...lost, ms: r1(to - lost.at), open: true });
  const seen = got.seen.filter((s) => s.t >= from - 50 && s.t <= to);
  const blank = [];
  let had = false, shown = false;
  for (const s of seen) {
    if (s.t >= from && had && s.vis === 0) blank.push({ at: s.t, what: 'no row shown', m: s.m });
    if (s.t >= from && shown && s.hid) blank.push({ at: s.t, what: 'page hidden', m: s.m });
    if (s.vis > 0) had = true;
    if (!s.hid) shown = true;
  }
  const bareBox = seen.filter((s) => s.t >= from && !s.hid && !s.cover && s.bare).map((s) => ({ at: s.t, m: s.m }));
  const media = [];
  const mdels = muts.filter((m) => m.l === 'media' && m.k === 'del');
  for (const d of mdels) {
    const a = muts.find((m) => m.l === 'media' && m.k === 'add' && m.row === d.row && m.key === d.key && m.t >= d.t && m.t <= d.t + REDRAW_MS);
    if (a) media.push({ row: d.row, key: d.key, at: d.t, tag: d.tag, m: d.m });
  }
  const mediaShown = muts.filter((m) => m.l === 'media' && m.k !== 'del').length;
  const frames = got.frames.filter((t) => t >= from && t <= to).length;
  const heights = sc.length ? { first: sc[0].h, last: sc[sc.length - 1].h, min: Math.min(...sc.map((s) => s.h)), max: Math.max(...sc.map((s) => s.h)) } : null;
  return { read: true, lsOk: got.lsOk, ms: Math.round(to - from), pageFrames: frames, cls, maxShift: top.length ? top[0].v : 0, shifts: shifts.length, shiftsLeftOut: leftOut, top,
    rebuilt, moved, redrawnAll, redrawn, rowDels: dels.length, back, behind, shrunk, blank, bareBox, media, mediaShown, heights,
    end: sc.length ? r1(fromEnd(sc[sc.length - 1])) : null };
}

/* The times worth a look in judgement `j`: { at, what }. */
function events(j) {
  if (!j || !j.read) return [];
  const out = [];
  for (const s of j.top) if (s.v >= 0.001) out.push({ at: s.t, what: `layout shift ${s.v} (${s.src.map((x) => x.n).join(', ')})` });
  for (const r of j.rebuilt) out.push({ at: r.at, what: `row ${r.row} taken out and put in again ${r.back}ms later` });
  for (const [row, r] of Object.entries(j.redrawn)) out.push({ at: r.first, what: `${r.n} drawn part(s) of row ${row} built again with the same words` });
  for (const b of j.back) out.push({ at: b.at, what: `log at its end scrolled up from ${b.from} to ${b.to}` });
  for (const b of j.behind) out.push({ at: b.at, what: `log left its end by up to ${b.far}px for ${b.ms}ms` });
  for (const s of j.shrunk) out.push({ at: s.at, what: `log height fell from ${s.from} to ${s.to}` });
  for (const b of j.blank) out.push({ at: b.at, what: b.what });
  for (const b of (j.bareBox || []).slice(0, 3)) out.push({ at: b.at, what: 'message box shown without its row of buttons' });
  for (const x of (j.media || []).slice(0, 5)) out.push({ at: x.at, what: `${x.key.split(':')[0]} of row ${x.row} taken out and made anew` });
  return out.sort((a, b) => a.at - b.at).slice(0, 30);
}

/* Writes the screencast frames of stretch [from, to] to <dir>/frames/ (each named by its position and its milliseconds
   after `from`), the record and its judgement to <dir>/record.json, and for each event the frames just before and after
   it to <dir>/events.txt. Returns the number of frames written and the event lines. */
function keep(dir, frames, from, to, got, j, { maxFrames = 600 } = {}) {
  fs.mkdirSync(path.join(dir, 'frames'), { recursive: true });
  const mine = frames.filter((f) => f.at >= from - 300 && f.at <= to + 300);
  const step = mine.length > maxFrames ? Math.ceil(mine.length / maxFrames) : 1;
  const evs = events(j);
  const near = new Set();
  for (const e of evs) {
    const i = mine.findIndex((f) => f.at > e.at);
    for (const k of [i - 2, i - 1, i, i + 1, i + 2]) if (k >= 0 && k < mine.length) near.add(k);
  }
  const names = [];
  mine.forEach((f, i) => {
    if (i % step !== 0 && !near.has(i)) return;
    const name = `${String(i).padStart(4, '0')}-${Math.round(f.at - from)}ms.jpg`;
    fs.writeFileSync(path.join(dir, 'frames', name), Buffer.from(f.data, 'base64'));
    names[i] = name;
  });
  fs.writeFileSync(path.join(dir, 'frames', 'INDEX.txt'), `${names.filter(Boolean).join('\n')}\n`);
  const lines = evs.map((e) => {
    const i = mine.findIndex((f) => f.at > e.at);
    const pick = [i - 2, i - 1, i, i + 1].filter((k) => k >= 0 && k < mine.length && names[k]).map((k) => names[k]);
    return `${Math.round(e.at - from)}ms ${e.what} :: ${pick.join(' ')}`;
  });
  fs.writeFileSync(path.join(dir, 'events.txt'), `${lines.join('\n')}\n`);
  const span = mine.length > 1 ? (mine[mine.length - 1].at - mine[0].at) / 1000 : 0;
  fs.writeFileSync(path.join(dir, 'record.json'), JSON.stringify({ from, to, screencast: { frames: mine.length, fps: span ? Math.round(mine.length / span) : 0 }, judge: j, record: got }));
  return { frames: mine.length, fps: span ? Math.round(mine.length / span) : 0, events: lines };
}

module.exports = { REBUILD_MS, REDRAW_MS, END_PX, BEHIND_MS, SHRINK_PX, INK_STEP, BLANK_INK, watch, openingWatch, mark, sendFromBox, take, stop, install, openings, begin, screencast, judge, events, keep,
  inkOf, inks, blanks };
