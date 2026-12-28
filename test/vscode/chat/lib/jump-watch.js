// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Records how the parts of a chat page move from frame to frame, for the window steps that check a page does not jump:
 * a part that moves and comes back within a moment, or moves while nothing on the page changed.
 *
 * In the page, watch() reads the place and size of each part the page's layout names (LAYOUTS) on every frame, after
 * the frame's layout and before it is painted: a 1px probe off the page changes its width on each animation frame, and
 * its ResizeObserver reads the page then, as lib/cx-composer-steady.js reads it. The parts are the message box, the
 * text area in it, the row of buttons under the text and each button in that row, the space under the buttons' line
 * inside the box, the space under the box, what sits over the box, the log's sides and width, how far the log is
 * scrolled and from its end, and the bars at the top. Only changes are kept: each value is stored with the frame on
 * which it changed, so that a long watch stays small. It also keeps the frames on which these changed: the log's rows
 * and words, what sits over the box, the row's parts, the text in the box, the page's classes and status, the window's
 * size, and the parts of the bottom bar. The step names what it is doing with mark(); each frame is kept with the name
 * it had.
 *
 * In the test, jumps() reads those back as three kinds of jump:
 *   back      a part moves from a value and comes back to it within BACK_MS, as a row of buttons that goes up while a
 *             command runs for a moment and back down after it
 *   flicker   a part moves one way and then, within BACK_MS, the other way, without coming back to where it was, as a
 *             pill that widens for a few frames while its words load and then narrows to less than it was
 *   unasked   a part moves on a frame when none of the changes kept above came in the frames before it and the
 *             window kept its size
 * and steady() and oneWay() check a mark's frames: a part did not move at all, or moved in one direction only.
 *
 * install() puts watch() in every frame the window loads from then on (Playwright's addInitScript), so that a page that
 * is just opening is read from its first frame: the watch starts as soon as a message box is in the page, of Agent
 * Tower's page or of Codex's own. VS Code loads a webview's page into a frame it keeps hidden until the page has
 * loaded, so the frames read before then are not seen: in the parent frame (VS Code's own page for the webview), the
 * same script records when each frame in it is shown or hidden (window.__jwFrames), and seenFrom() gives the first of
 * the page's frames read once its frame was shown.
 */

/* A move of this many pixels or less is not a move: the page is laid out in fractions of a pixel, the log's last row
   settles by a fraction of one as its words come in, and a part rounds to the pixel above or below as its row grows. */
const EPS = 1;
/* The time limit of a `back` jump, in milliseconds. */
const BACK_MS = 800;
/* The frames before a move in which a change on the page counts as its cause. */
const CAUSE_FRAMES = 4;

/*
 * The parts each kind of page has, by selector. `box` is the message box, `text` its text area, `row` the row of
 * buttons under the text (each shown child of it is a part of its own), `line` the part whose bottom is the buttons'
 * line, `over` what holds the parts over the box (each shown child but the box is a part), `foot` the bottom bar,
 * `log` the conversation, which scrolls, and `heads` the bars over the log.
 */
const LAYOUTS = Object.freeze({
  tower: { box: '#composer', text: '#input', row: '#tools', line: '#tools .send-group', over: '#dock', foot: '#bottom', log: '#log',
    heads: 'body > :not(#middle):not(#bottom):not(script):not(template):not(#dropCover)', status: 'body' },
  /* Codex's own page (openai.chatgpt), whose parts have no ids: officialParts() marks them (data-jw-part) on each frame
     until they are found, from the hooks its code keeps (data-composer-surface-variant for the box,
     data-codex-composer-root around it, data-app-action-timeline-scroll for the log). Its row is the nearest element
     holding every button under the box's text, and the row's parts are those buttons. */
  official: { box: '[data-jw-part="box"]', text: '[data-jw-part="text"]', row: '[data-jw-part="row"]', line: '[data-jw-part="line"]',
    over: '[data-jw-part="over"]', foot: '[data-jw-part="foot"]', log: '[data-jw-part="log"]', heads: '[data-jw-part="head"]', status: 'body',
    find: 'official', parts: 'buttons' },
});

/* ---- in the page ---- */

/* Starts reading the page on every frame, once `layout` (a key of LAYOUTS, given as its value) has its box in the
   page. Called on a page that already has a watch, it keeps that watch. */
function watch(cfg) {
  if (typeof window === 'undefined' || location.protocol === 'vscode-file:') return false;
  /* The watch install() adds to the frames a window loads is no longer added after `until`, and each watch stops
     itself `maxMs` after it starts, so that the frames of later steps are not read. */
  if (cfg.until && Date.now() > cfg.until) return false;
  let L = cfg.layout || cfg.layouts.tower;
  if (window.__jw && window.__jw.on) return true;
  const st = { on: true, mark: cfg.mark || 'start', frame: 0, t0: 0, last: {}, moves: [], changes: [], marks: [], frames: [], sizes: [], lasts: [], floats: {}, cap: cfg.cap || 200000 };
  window.__jw = st;
  const r2 = (v) => Math.round(v * 100) / 100;
  /* Shown: laid out and not hidden, by display or by visibility, as a page holds its row of buttons back while it
     opens (chat.css body[data-opening]): a part kept hidden is not read, so that what it does before it shows is not
     taken for a jump the reader saw. */
  const shown = (e) => { if (!e || e.hidden || !e.getClientRects().length) return false; const c = getComputedStyle(e); return c.display !== 'none' && c.visibility !== 'hidden'; };
  const nameOf = (e) => e.id || [...e.classList].filter((c) => !/^(codicon|pill|tool-btn)$/.test(c)).slice(0, 2).join('.') || e.tagName.toLowerCase();
  /* The kinds of change the observers below saw since the frame before. */
  let heard = new Set();
  const hear = (kind) => { heard.add(kind); };
  let mo = null;
  function observe() {
    const q = (s) => document.querySelector(s);
    const log = q(L.log), over = q(L.over), row = q(L.row), text = q(L.text);
    mo = [];
    const on = (el, kind, opts) => { if (!el) return; const m = new MutationObserver((recs) => { if (recs.some((r) => !(r.target && r.target.dataset && r.target.dataset.jwProbe !== undefined))) hear(kind); }); m.observe(el, opts); mo.push(m); };
    const content = { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'class', 'open', 'src'] };
    on(log, 'log', content);
    on(q(L.foot), 'foot', { childList: true, attributes: true, attributeFilter: ['hidden'], subtree: false });
    on(over, 'over', { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'open', 'src'] });
    on(row, 'row', { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
    on(document.body, 'page', { attributes: true, attributeFilter: ['class', 'data-status', 'data-agent'] });
    on(document.documentElement, 'page', { attributes: true, attributeFilter: ['class', 'style'] });
    if (text) { text.addEventListener('input', () => hear('text')); }
    for (const h of document.querySelectorAll(L.heads)) on(h, 'head', { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
  }
  /* Marks the parts of Codex's own page (LAYOUTS.official); true once its box is found. Marks still in the page are
     kept while they are. */
  function officialParts() {
    const kept = document.querySelector('[data-jw-part="box"]');
    if (kept && kept.isConnected && shown(kept) && document.querySelector('[data-jw-part="row"]')) return true;
    for (const e of document.querySelectorAll('[data-jw-part]')) e.removeAttribute('data-jw-part');
    const box = [...document.querySelectorAll('[data-composer-surface-variant]')].filter(shown)
      .sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom)[0];
    if (!box) return false;
    const mark = (e, n) => { if (e) e.setAttribute('data-jw-part', n); };
    mark(box, 'box');
    const text = box.querySelector('[contenteditable="true"], textarea');
    mark(text, 'text');
    const tb = text ? text.getBoundingClientRect() : null;
    const btns = [...box.querySelectorAll('button')].filter((b) => shown(b) && (!tb || b.getBoundingClientRect().top >= tb.bottom - 4));
    let row = btns.length ? btns[0].parentElement : null;
    while (row && row !== box && !btns.every((b) => row.contains(b))) row = row.parentElement;
    mark(row, 'row');
    mark([...btns].sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)[0], 'line');
    const root = box.closest('[data-codex-composer-root]') || box.parentElement;
    mark(root && root.parentElement, 'over');
    mark(root, 'foot');
    mark(document.querySelector('[data-app-action-timeline-scroll]'), 'log');
    return true;
  }
  /* The name of the row log.lastGap was read from on this frame (read() sets it), '' where none was. */
  let lastName = '';
  /* The values of this frame, by name. */
  function read() {
    lastName = '';
    const q = (s) => document.querySelector(s);
    if (L.find === 'official') officialParts();
    const v = {};
    const put = (k, x) => { v[k] = r2(x); };
    const box = q(L.box), text = q(L.text), row = q(L.row), line = q(L.line), over = q(L.over), foot = q(L.foot), log = q(L.log);
    if (box && shown(box)) {
      const b = box.getBoundingClientRect(), cs = getComputedStyle(box);
      put('box.top', b.top); put('box.bottom', b.bottom); put('box.left', b.left); put('box.width', b.width);
      const inner = b.bottom - (parseFloat(cs.borderBottomWidth) || 0) - (parseFloat(cs.paddingBottom) || 0);
      const ln = line && shown(line) ? line.getBoundingClientRect().bottom : row && shown(row) ? row.getBoundingClientRect().bottom : inner;
      put('box.under', inner - ln);
      put('box.below', innerHeight - b.bottom);
    }
    if (text && shown(text)) { const b = text.getBoundingClientRect(); put('text.top', b.top); put('text.height', b.height); }
    if (row && shown(row)) {
      const b = row.getBoundingClientRect();
      put('row.top', b.top); put('row.height', b.height);
      const parts = L.parts === 'buttons' ? [...row.querySelectorAll('button')] : [...row.children];
      const named = new Map();
      for (const e of parts) {
        if (!shown(e) || /spacer/.test(e.className)) continue;
        const p = e.getBoundingClientRect();
        if (p.width < 0.5 && p.height < 0.5) continue;
        const base = L.parts === 'buttons' ? (e.getAttribute('aria-label') || e.innerText || 'button').trim().slice(0, 24) || 'button' : nameOf(e);
        const k = named.has(base) ? `${base}#${named.get(base) + 1}` : base;
        named.set(base, (named.get(base) || 0) + 1);
        const n = `row>${k}`;
        put(`${n}.left`, p.left - b.left); put(`${n}.top`, p.top); put(`${n}.width`, p.width);
      }
    }
    if (over) {
      for (const e of over.children) {
        if (e === box || (box && e.contains(box)) || !shown(e)) continue;
        const p = e.getBoundingClientRect();
        if (p.height < 0.5) continue;
        const n = `over>${nameOf(e)}`;
        put(`${n}.top`, p.top); put(`${n}.height`, p.height);
        /* What floats over the box (placed absolutely, as the context ring's box and the menus are) takes no room in
           the page's flow; shapes() leaves it out. */
        const pos = getComputedStyle(e).position;
        if (pos === 'absolute' || pos === 'fixed') st.floats[n] = true;
      }
    }
    if (foot && shown(foot)) { const b = foot.getBoundingClientRect(); put('foot.top', b.top); put('foot.height', b.height); }
    if (log && shown(log)) {
      const b = log.getBoundingClientRect(), cs = getComputedStyle(log);
      put('log.left', b.left + (parseFloat(cs.paddingLeft) || 0)); put('log.right', b.right - (parseFloat(cs.paddingRight) || 0)); put('log.top', b.top);
      put('log.inner', log.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0));
      put('log.scroll', log.scrollTop); put('log.fromEnd', log.scrollHeight - log.scrollTop - log.clientHeight);
      /* The last row shown in the log, against the top of the bottom bar: what a reader sees move when the last
         message jumps. */
      let last = log.lastElementChild;
      while (last && !shown(last)) last = last.previousElementSibling;
      if (last && foot && shown(foot)) {
        put('log.lastGap', foot.getBoundingClientRect().top - last.getBoundingClientRect().bottom);
        lastName = last.dataset && last.dataset.id ? `${nameOf(last)}[${last.dataset.id}]` : nameOf(last);
      }
      /* Rows' sides: the first row's left and width, the message column. */
      const first = [...log.children].find((e) => shown(e) && e.getBoundingClientRect().width > 0);
      if (first) { const p = first.getBoundingClientRect(); put('log.rowLeft', p.left); put('log.rowWidth', p.width); }
    }
    /* The bars over the log in the page's flow; what floats over the page (toasts, popups) as `float>`. */
    let i = 0;
    for (const h of document.querySelectorAll(L.heads)) {
      if (!shown(h) || h.dataset.jwProbe !== undefined) continue;
      const p = h.getBoundingClientRect();
      if (p.height < 0.5) continue;
      const pos = getComputedStyle(h).position;
      const n = `${pos === 'fixed' || pos === 'absolute' ? 'float' : 'head'}>${nameOf(h) || i}`;
      put(`${n}.top`, p.top); put(`${n}.height`, p.height);
      i++;
    }
    return v;
  }
  let size = '';
  function tick() {
    if (!st.on) return;
    if (cfg.maxMs && st.t0 && performance.now() - st.t0 > cfg.maxMs) { st.on = false; return; }
    const f = ++st.frame;
    const t = performance.now();
    if (!st.t0) st.t0 = t;
    if (!st.t0abs) st.t0abs = performance.timeOrigin + st.t0;
    const ms = Math.round(t - st.t0);
    if (st.frames.length < st.cap) st.frames.push(ms);
    const s = `${innerWidth}x${innerHeight}`;
    if (s !== size) { if (size) hear('size'); size = s; if (st.sizes.length < st.cap) st.sizes.push({ f, w: innerWidth, h: innerHeight }); }
    const status = document.body ? document.body.dataset.status || '' : '';
    if (status !== st.status) { if (st.status !== undefined) hear('status'); st.status = status; }
    if (heard.size) { st.changes.push({ f, kinds: [...heard].sort(), status }); heard = new Set(); }
    const v = read();
    for (const k of Object.keys(v)) {
      const was = st.last[k];
      if (was === undefined || Math.abs(was - v[k]) >= 0.01) { if (st.moves.length < st.cap) st.moves.push({ f, k, v: v[k] }); st.last[k] = v[k]; }
    }
    for (const k of Object.keys(st.last)) if (!(k in v)) { if (st.moves.length < st.cap) st.moves.push({ f, k, v: null }); delete st.last[k]; }
    if (lastName !== st.lastName) { st.lastName = lastName; if (st.lasts.length < st.cap) st.lasts.push({ f, name: lastName }); }
  }
  st.markAt = (name) => { st.mark = name; st.marks.push({ f: st.frame + 1, name }); };
  st.marks.push({ f: 1, name: st.mark });
  const start = () => {
    observe();
    const probe = document.createElement('div');
    probe.dataset.jwProbe = '';
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = 'position:fixed;left:-20px;top:0;width:1px;height:1px;pointer-events:none;visibility:hidden';
    document.documentElement.append(probe);
    const ro = new ResizeObserver(() => tick());
    ro.observe(probe);
    let w = 1;
    const flip = () => {
      if (!st.on) { ro.disconnect(); probe.remove(); for (const m of mo || []) m.disconnect(); return; }
      w = 3 - w;
      probe.style.width = `${w}px`;
      requestAnimationFrame(flip);
    };
    requestAnimationFrame(flip);
  };
  /* The page may not have its box yet: a webview's frame starts empty and VS Code writes the page into it with
     document.open(), which drops whatever was registered on the empty one (lib/claude-mode-line-kept.js). So the wait
     is set up again the first time the page adds a listener of its own, which it does once it is written. */
  let started = false;
  /* The frames inside this one, each by the order it was first seen: when each was shown or hidden, by the clock that
     the page frames' readings use (performance.timeOrigin + performance.now()). */
  const framesIn = new WeakMap();
  let frameNo = 0;
  const seeFrames = () => {
    if (!document.body) return;
    const seen = window.__jwFrames || (window.__jwFrames = []);
    for (const fr of document.querySelectorAll('iframe')) {
      if (!framesIn.has(fr)) framesIn.set(fr, { n: ++frameNo, shown: null });
      const k = framesIn.get(fr);
      const c = getComputedStyle(fr);
      const on = c.visibility !== 'hidden' && c.display !== 'none' && fr.getClientRects().length > 0;
      if (on !== k.shown) { k.shown = on; if (seen.length < 200) seen.push({ at: performance.timeOrigin + performance.now(), n: k.n, id: fr.id || '', shown: on }); }
    }
  };
  const wait = () => {
    if (!st.on || started) return;
    if (cfg.maxMs && performance.now() - (st.born || (st.born = performance.now())) > cfg.maxMs) { st.on = false; return; }
    if (document.body && cfg.layouts) {
      if (document.querySelector(cfg.layouts.tower.box)) L = cfg.layouts.tower;
      else if (document.querySelector('[data-composer-surface-variant]')) L = cfg.layouts.official;
    }
    if (document.body && L.find === 'official') officialParts();
    /* Not before the page's own scripts have run: their observers, which fix things up in the frame where they hear of
       a change (keeping the log at its end), run before this one's only if they were created first. */
    if (document.body && document.readyState !== 'loading' && document.querySelector(L.box)) { started = true; start(); return; }
    if (cfg.hook) seeFrames();
    requestAnimationFrame(wait);
  };
  if (cfg.hook) {
    const add = EventTarget.prototype.addEventListener;
    let pending = false;
    EventTarget.prototype.addEventListener = function (type, fn, opts) {
      if (!started && !pending && this === window) { pending = true; setTimeout(() => { pending = false; wait(); }, 0); }
      return add.call(this, type, fn, opts);
    };
  }
  wait();
  return true;
}
/* Names what the step does from the next frame on; -1 where the page has no watch. */
function mark(name) {
  const st = window.__jw;
  if (!st || !st.on) return -1;
  st.markAt(name);
  return st.frame;
}
/* The frames read so far, -1 without a watch. */
function frames() {
  const st = window.__jw;
  return st && st.on ? st.frame : -1;
}
/* Stops the watch and returns its record: { frames: [ms of each frame], moves: [{ f, k, v }], changes: [{ f, kinds,
   status }], marks: [{ f, name }], sizes: [{ f, w, h }] (the page's size from frame f on), lasts: [{ f, name }] (from
   frame f on, the row log.lastGap is read from), floats: [names of the parts over the box placed absolutely], t0, px }. */
function stop() {
  const st = window.__jw;
  if (!st) return null;
  st.on = false;
  window.__jw = null;
  return { frames: st.frames, moves: st.moves, changes: st.changes, marks: st.marks, sizes: st.sizes, lasts: st.lasts, floats: Object.keys(st.floats), t0: st.t0abs || 0, px: 1 / (window.devicePixelRatio || 1) };
}
/* When each frame of this frame (VS Code's page for a webview) was shown or hidden: [{ at, n, id, shown }]. */
function framesSeen() {
  return (window.__jwFrames || []).slice();
}
/* What the watch kept so far, without stopping it. */
function peek() {
  const st = window.__jw;
  if (!st) return null;
  return { frames: st.frames.slice(), moves: st.moves.slice(), changes: st.changes.slice(), marks: st.marks.slice(), sizes: st.sizes.slice(), lasts: st.lasts.slice(), floats: Object.keys(st.floats), t0: st.t0abs || 0, px: 1 / (window.devicePixelRatio || 1) };
}

/* ---- in the test ---- */

/* The page frames of window `page` that load in the next `ms` milliseconds start a watch as soon as their box is in
   them, each for `maxMs` at most: of Agent Tower's layout or of Codex's own page, whichever box the page has. Once a
   window has it, steps after the first need not put it in again until it runs out. */
async function install(page, ms = 300000, maxMs = 120000) {
  if (page.__jwUntil && page.__jwUntil > Date.now() + 30000) return;
  page.__jwUntil = Date.now() + ms;
  await page.addInitScript(watch, { layouts: { tower: LAYOUTS.tower, official: LAYOUTS.official }, mark: 'opening', until: page.__jwUntil, maxMs, hook: true });
}
/* Starts a watch of layout `name` in frame `f`, now. */
function begin(f, name = 'tower', first = 'start') {
  return f.evaluate(watch, { layout: LAYOUTS[name], mark: first });
}

/* The smallest change in a part's place that the screen can show in watch `got`: one screen pixel, measured in page
   pixels (`px`, 1 / devicePixelRatio), and never less than EPS. A window zoomed out, as on a macOS runner (run.js
   fitZoom), has page pixels smaller than screen pixels: there a scroll offset is a whole number of screen pixels, and a
   part that rounds to the screen pixel above or below moves by more than EPS page pixels. */
function pixel(got) {
  return Math.max(EPS, got && got.px > 0 ? got.px : 0);
}

/* The value of each part on each frame, rebuilt from the moves: { key: [[frame, value], ...] } with a value of null
   where the part is not shown. */
function tracks(got) {
  const out = {};
  for (const m of got.moves) (out[m.k] = out[m.k] || []).push([m.f, m.v]);
  return out;
}
/* The mark name frame `f` was kept with. */
function markOf(got, f) {
  let name = '';
  for (const m of got.marks) { if (m.f <= f) name = m.name; else break; }
  return name;
}
const msOf = (got, f) => (got.frames[f - 1] !== undefined ? got.frames[f - 1] : null);
/* The kinds of change heard from frame `a` to frame `b`. */
function heardIn(got, a, b) {
  const kinds = new Set();
  for (const c of got.changes) if (c.f >= a && c.f <= b) for (const k of c.kinds) kinds.add(k);
  return [...kinds].sort();
}
/* Whether `key` is one of the parts named by `only` (prefixes), or any where `only` is empty. */
const among = (key, only) => !only || !only.length || only.some((p) => key === p || key.startsWith(p));

/*
 * The jumps in what a watch kept (stop() or peek()), each { kind, key, from, to, frames, ms, at, f, till, mark, heard }:
 * `kind` 'back' or 'unasked' as the head of this file says; `from` where the part was, `to` where it went (for 'back'
 * the farthest it went), `frames` and `ms` how long it stayed away (for 'back'), `at` the time of the move in ms from
 * the watch's start, `f` its frame and `till` the frame it came back or turned on, `mark` what the step was doing, and
 * `heard` what changed on the page in the frames before.
 * `only` limits the parts to those whose names start with one of its prefixes; `from` and `to` limit the frames to
 * those of the marks named (the frames from the start of the first such mark to the end of the last).
 */
function jumps(got, { only = null, marks = null, eps = EPS, backMs = BACK_MS } = {}) {
  const out = [];
  const tr = tracks(got);
  const inMarks = (f) => !marks || marks.includes(markOf(got, f));
  for (const [key, pts] of Object.entries(tr)) {
    if (!among(key, only)) continue;
    /* Back: from each move off a value, the first frame back on it within backMs. */
    for (let i = 1; i < pts.length; i++) {
      const [f0, base] = pts[i - 1];
      const [f1, v1] = pts[i];
      if (base === null || v1 === null || Math.abs(v1 - base) <= eps || !inMarks(f1)) continue;
      const t1 = msOf(got, f1);
      let far = v1, back = null;
      for (let j = i + 1; j < pts.length; j++) {
        const [fj, vj] = pts[j];
        if (vj === null) break;
        if (msOf(got, fj) - t1 > backMs) break;
        if (Math.abs(vj - base) < eps) { back = fj; break; }
        if (Math.abs(vj - base) > Math.abs(far - base)) far = vj;
      }
      if (back !== null) {
        out.push({ kind: 'back', key, from: base, to: far, frames: back - f1, ms: msOf(got, back) - t1, at: t1, f: f1, till: back, mark: markOf(got, f1), heard: heardIn(got, f1 - CAUSE_FRAMES, back) });
      }
      void f0;
    }
    /* Flicker: a move one way, then within backMs one the other way, not back where it was (that is 'back'). */
    for (let i = 1; i + 1 < pts.length; i++) {
      const base = pts[i - 1][1];
      const [f1, v1] = pts[i];
      if (base === null || v1 === null || Math.abs(v1 - base) <= eps || !inMarks(f1)) continue;
      const t1 = msOf(got, f1);
      const dir = Math.sign(v1 - base);
      for (let j = i + 1; j < pts.length; j++) {
        const [fj, vj] = pts[j];
        const prev = pts[j - 1][1];
        if (vj === null || prev === null || msOf(got, fj) - t1 > backMs) break;
        if (Math.abs(vj - base) < eps) break;
        if (Math.sign(vj - prev) === -dir && Math.abs(vj - prev) > eps) {
          out.push({ kind: 'flicker', key, from: base, to: v1, then: vj, frames: fj - f1, ms: msOf(got, fj) - t1, at: t1, f: f1, till: fj, mark: markOf(got, f1), heard: heardIn(got, f1 - CAUSE_FRAMES, fj) });
          break;
        }
      }
    }
    /* Unasked: a move on a frame with nothing heard in the frames before it. */
    for (let i = 1; i < pts.length; i++) {
      const [f1, v1] = pts[i];
      const base = pts[i - 1][1];
      if (base === null || v1 === null || Math.abs(v1 - base) <= eps || !inMarks(f1)) continue;
      if (heardIn(got, f1 - CAUSE_FRAMES, f1).length) continue;
      out.push({ kind: 'unasked', key, from: base, to: v1, frames: 0, ms: 0, at: msOf(got, f1), f: f1, till: f1, mark: markOf(got, f1), heard: [] });
    }
  }
  return out.sort((a, b) => a.at - b.at || (a.key < b.key ? -1 : 1));
}

/* The frames of the marks named, as [first, last]; null where none of them has a frame. */
function spanOf(got, names) {
  let a = null, b = null;
  const total = got.frames.length;
  for (let i = 0; i < got.marks.length; i++) {
    if (!names.includes(got.marks[i].name)) continue;
    const s = got.marks[i].f, e = (i + 1 < got.marks.length ? got.marks[i + 1].f : total + 1) - 1;
    if (e < s) continue;
    if (a === null || s < a) a = s;
    if (b === null || e > b) b = e;
  }
  return a === null ? null : [a, b];
}
/* Each part's values over the frames of the marks named: { key: { first, last, min, max, turns } }, `turns` the times
   it changed direction by more than `eps`. A part shown in only some of those frames is measured over the frames that show it. */
function paths(got, names, { only = null, eps = EPS } = {}) {
  const span = spanOf(got, names);
  if (!span) return {};
  const out = {};
  for (const [key, pts] of Object.entries(tracks(got))) {
    if (!among(key, only)) continue;
    let cur;
    for (const [f, v] of pts) if (f <= span[0]) cur = v;
    const vals = [];
    if (cur !== undefined && cur !== null) vals.push(cur);
    for (const [f, v] of pts) if (f > span[0] && f <= span[1] && v !== null) vals.push(v);
    if (!vals.length) continue;
    let turns = 0, dir = 0, ref = vals[0];
    for (const v of vals.slice(1)) {
      const d = v - ref;
      if (Math.abs(d) <= eps) continue;
      const s = Math.sign(d);
      if (dir && s !== dir) turns++;
      dir = s;
      ref = v;
    }
    out[key] = { first: vals[0], last: vals[vals.length - 1], min: Math.min(...vals), max: Math.max(...vals), turns };
  }
  return out;
}
/* The parts among `only` that moved more than `tol` pixels over the frames of the marks named: [{ key, min, max }]. */
function moved(got, names, only, tol = EPS) {
  return Object.entries(paths(got, names, { only })).filter(([, p]) => p.max - p.min > tol).map(([key, p]) => ({ key, min: p.min, max: p.max }));
}
/* The parts among `only` that changed direction over the frames of the marks named: [{ key, first, last, min, max,
   turns }]; none where each moved in one direction to its new place, or not at all. */
function turned(got, names, only, eps = EPS) {
  return Object.entries(paths(got, names, { only, eps })).filter(([, p]) => p.turns > 0).map(([key, p]) => ({ key, ...p }));
}
/* The parts of a frame that make up its shape (shapes): the box's height, its distance from the page's bottom and the
   room under its row, the row's height and each part's place in it (its left and width from the row's left, its top
   from the row's top), the text's height, and the heights of the bottom bar and of what is over the box in the page's
   flow. All of it is measured from the box or the page's bottom, so that a page made taller or shorter at its top, as
   VS Code's tab bar takes a second line, changes none of it. What floats over the box (`floats`, the watch's record)
   takes no room in the box or its row and opens by the pointer or the keyboard, as the context ring's box opens once
   the pointer rests on the ring, so it is no part of the shape. */
const r2n = (v) => Math.round(v * 100) / 100;
const SHAPE_KEYS = (k) => k === 'box.below' || k === 'box.under' || k === 'row.height' || k === 'text.height' || k === 'foot.height'
  || /^row>.*\.(left|width)$/.test(k) || /^over>.*\.height$/.test(k);
function shapeOf(cur, floats = new Set()) {
  const out = {};
  for (const [k, v] of Object.entries(cur)) if (SHAPE_KEYS(k) && !floats.has(k.replace(/\.height$/, ''))) out[k] = v;
  if (cur['row.top'] !== undefined) for (const [k, v] of Object.entries(cur)) if (/^row>.*\.top$/.test(k)) out[k] = r2n(v - cur['row.top']);
  if (cur['box.top'] !== undefined && cur['box.bottom'] !== undefined) out['box.height'] = r2n(cur['box.bottom'] - cur['box.top']);
  return out;
}
/*
 * The frames of the marks named (all where `names` is null) whose shape (SHAPE_KEYS) differs from the shape of the last
 * such frame at the same width, by which time the row has been laid out for that width: a frame drawn at a new width
 * with the old one's layout, or a part that comes and goes while the width stays. A page made wider and back, or
 * dragged across a width in both directions, has one shape at each width and so none. Gives one entry for each width
 * and part, { w, key, now, settled, frames, f, at, mark }: `frames` how many frames had `now` instead of `settled`, `f`
 * and `at` the first of them.
 */
function shapes(got, names = null, { eps = EPS } = {}) {
  if (!got || !Array.isArray(got.sizes) || !got.sizes.length) return [];
  const span = names ? spanOf(got, names) : [1, got.frames.length];
  if (!span) return [];
  const at = new Map();
  for (const m of got.moves) { if (!at.has(m.f)) at.set(m.f, []); at.get(m.f).push(m); }
  const floats = new Set(Array.isArray(got.floats) ? got.floats : []);
  const cur = {};
  const rows = [];
  let si = 0, w = null;
  for (let f = 1; f <= span[1]; f++) {
    while (si < got.sizes.length && got.sizes[si].f <= f) { w = got.sizes[si].w; si++; }
    for (const m of at.get(f) || []) { if (m.v === null) delete cur[m.k]; else cur[m.k] = m.v; }
    if (f >= span[0] && w !== null) rows.push({ f, w, shape: shapeOf(cur, floats) });
  }
  const settled = new Map();
  for (const r of rows) settled.set(r.w, r.shape);
  const out = new Map();
  for (const r of rows) {
    const last = settled.get(r.w);
    for (const k of new Set([...Object.keys(last), ...Object.keys(r.shape)])) {
      const a = r.shape[k], b = last[k];
      const differs = a === undefined || b === undefined ? a !== b : Math.abs(a - b) > eps;
      if (!differs) continue;
      const id = `${r.w} ${k}`;
      if (out.has(id)) { out.get(id).frames++; continue; }
      out.set(id, { w: r.w, key: k, now: a === undefined ? null : r2n(a), settled: b === undefined ? null : r2n(b), frames: 1, f: r.f, at: msOf(got, r.f), mark: markOf(got, r.f) });
    }
  }
  return [...out.values()].sort((x, y) => x.f - y.f || (x.key < y.key ? -1 : 1));
}
/* A line for a shape that differs at a width (shapes), for the notes. */
const sayShape = (d) => `at ${d.w}px ${d.key}: ${d.now} for ${d.frames} frame${d.frames === 1 ? '' : 's'} from ${d.at}ms while "${d.mark}", ${d.settled} once laid out`;

/*
 * The frames around jump `j` (jumps()) of watch `got`, one line each, for the run's notes: from `before` frames ahead
 * of its move to `after` frames past where it came back or turned, at most `max` lines. Each line has the frame's time
 * from the watch's start and its number, what the step was doing, the kinds of change seen in it, every part among
 * `only` (name prefixes; an empty `only` means every part) that moved in it, with its new value (`-` where it went),
 * and, where it changed, the row log.lastGap was read from.
 */
function trace(got, j, { only = null, before = 3, after = 3, max = 80 } = {}) {
  if (!got || !j || !Number.isFinite(j.f)) return [];
  const a = Math.max(1, j.f - before), b = Math.min(got.frames.length, (Number.isFinite(j.till) ? j.till : j.f) + after);
  const at = new Map();
  for (const m of got.moves) if (m.f >= a && m.f <= b && among(m.k, only)) { if (!at.has(m.f)) at.set(m.f, []); at.get(m.f).push(m); }
  const heard = new Map();
  for (const c of got.changes) if (c.f >= a && c.f <= b) heard.set(c.f, c.kinds);
  const rows = new Map();
  let row = '';
  for (const l of got.lasts || []) { if (l.f <= a) row = l.name; else if (l.f <= b) rows.set(l.f, l.name); }
  const out = [`frame ${a}: last row ${row || '(none)'}`];
  for (let f = a; f <= b && out.length < max; f++) {
    const ms = at.get(f), h = heard.get(f), r = rows.get(f);
    if (!ms && !h && r === undefined) continue;
    const parts = (ms || []).map((m) => `${m.k}=${m.v === null ? '-' : m.v}`);
    out.push(`${msOf(got, f)}ms f${f} "${markOf(got, f)}"${h ? ` heard ${h.join('+')}` : ''}${r !== undefined ? ` last row ${r || '(none)'}` : ''}${parts.length ? `: ${parts.join(' ')}` : ''}`);
  }
  return out;
}

/* Describes a jump in one line for the run's notes. */
function say(j) {
  const how = j.kind === 'back' ? `${j.from} -> ${j.to} and back in ${j.frames} frames (${j.ms}ms)`
    : j.kind === 'flicker' ? `${j.from} -> ${j.to} -> ${j.then} within ${j.frames} frames (${j.ms}ms)` : `${j.from} -> ${j.to} with nothing changed on the page`;
  return `${j.key}: ${how}, at ${j.at}ms while "${j.mark}"${j.heard.length ? `, after ${j.heard.join('+')}` : ''}`;
}

/* The first frame of watch `got` read once its page's frame was shown, from `seen` (framesSeen() of the frame that
   holds it): the frame read at or after the last time a frame there was shown; 1 where none was hidden first. */
function seenFrom(got, seen) {
  const shownAt = (seen || []).filter((x) => x.shown).map((x) => x.at);
  const hiddenFirst = (seen || []).some((x) => !x.shown);
  if (!shownAt.length || !hiddenFirst || !got.t0) return 1;
  const at = Math.max(...shownAt) - got.t0;
  const i = got.frames.findIndex((ms) => ms >= at);
  return i < 0 ? got.frames.length + 1 : i + 1;
}
/* Watch `got` with the frames before `from` under the mark 'unseen'. */
function unseenBefore(got, from) {
  if (from <= 1) return got;
  const kept = got.marks.filter((m) => m.f <= from);
  const at = kept.length ? kept[kept.length - 1].name : 'opening';
  return { ...got, marks: [{ f: 1, name: 'unseen' }, { f: from, name: at }, ...got.marks.filter((m) => m.f > from)] };
}

module.exports = { EPS, BACK_MS, LAYOUTS, watch, mark, frames, stop, peek, framesSeen, install, begin, pixel, tracks, jumps, paths, moved, turned, spanOf, shapes, sayShape, seenFrom, unseenBefore, say, trace };
