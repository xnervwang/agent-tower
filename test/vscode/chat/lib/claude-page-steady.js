// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A chat page does not shift sideways while a turn runs, for test/vscode/chat/run.js: the conversation's log and the
 * message box keep their left and right edges, and the page itself never scrolls. The page is read on every frame,
 * from the empty box before a message to a few seconds after its turn has ended, without touching the box (the message
 * goes in through the page's own form): the left and right edges of the log (#log) and of the box (#composer), what
 * document.scrollingElement reports (scrollLeft, scrollTop, scrollWidth, scrollHeight, clientWidth, clientHeight),
 * innerWidth and documentElement.clientWidth, the width the page keeps for the log's scrollbar (--sb), the width of
 * the part the log's layout queries (#middle) and the page's side margin (--page-side). Each edge moves by no more
 * than a page pixel (a screen pixel in a zoomed-out window, where that is larger) and both scroll offsets stay 0. On a
 * frame where anything moved or the page could be scrolled, the elements that reach past the page's frame (selector
 * and box) are kept with the reading and printed, which names the cause.
 *
 * Each turn goes through the same phases: the page at rest, the message sent and the turn running with no reply yet, a
 * reply streaming in word by word, a status line coming and going (on a Claude Code page a retry the program announces:
 * the working line names the retry, with a note under the line, until the retry is under way; on the others the working
 * line standing while the turn goes on), the turn ending, and the page at rest again. The log's last rows are read too
 * (the last six it shows but the working line and the queue, by their ids, where they stand on the page), and how far
 * it is scrolled: when the turn ends with the log scrolled to its end, the working line goes and the turn's last row
 * stays where it was, as the Claude Code panel puts the row of Copy and Bookmark in its spinner row's place and moves
 * nothing over it. Each page has at least one turn that ends with its log scrolled to its end. A page whose driver
 * fills its log first (the Codex page) plays turns before each page is read until its log reaches FILL_ROOM pixels past
 * its view and is scrolled to its end, and the step checks both as the message is sent: a log with room left under its
 * last row moves that row down as anything over it grows, which is the page laid out, not the row jumping. Then, still
 * read on every frame, two elements are put past the page's right and bottom
 * edges, as a part that reaches past the frame for a while makes room to scroll, and scrolled into view with
 * scrollIntoView() and focus(); they are taken away again. The page holds still through that too: nothing past its
 * frame makes it narrower or scrolls it. From the message sent to a while after its turn the log stays at its end, and
 * lib/jump-watch.js reads its last row against the bar under it on the same frames: the row neither moves and comes
 * back within 800ms nor moves one way and then the other, so that the message and the turn's working line under it
 * come on one frame and the end of the turn moves the row once. Every page is read 393 pixels wide and as wide as the
 * editor area, in a dark and in a light theme:
 *   claude-page-steady     a Claude Code page on the stand-in claude program, its turn helper/stand-in-turns/
 *                          claude-page-steady.js
 *   cx-page-steady         a Codex page on the stand-in app-server (test/fake-codex-app-server.js), its turn driven
 *                          by lib/cx-composer-steady.js, its log filled first
 *   opencode-page-steady   an OpenCode page on the fake backend, its turn played from a script (lib/opencode-turns.js)
 * The theme, the layout and the channel settings go back as they were, and the tab closes.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const common = require('./t3-replies-common');
const OC = require('./opencode-turns');
const { pointerAway } = require('./pointer-away');
const TURN = require('../helper/stand-in-turns/claude-page-steady');
const JW = require('./jump-watch');
const SB = require('./steady-begun');
const { sideBarAwayFor } = require('./editor-room');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const CX_FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const CX_TURNS = path.join(__dirname, 'cx-composer-steady.js');
const EDITOR = '#workbench\\.parts\\.editor';
const CX_CHANNEL = 'Page steady stand-in';
/* The page widths read; 0 is the editor area's own width. */
const WIDTHS = Object.freeze([393, 0]);
const THEMES = Object.freeze([['Dark 2026', 'vscode-dark'], ['Light 2026', 'vscode-light']]);
/* How long the page is read in each phase: at rest before the message and after the turn, while the turn runs before
   any reply, and while the status line comes and goes. A Claude Code page's retry is announced RETRY_MS ahead and is
   under way 2 seconds after that (chat/media/retry-note.js). */
const REST_MS = 1500;
const AFTER_MS = 3000;
const RUNNING_MS = 1200;
const RETRY_MS = 1000;
const STATUS_MS = RETRY_MS + 2000 + 800;
/* The phases while pushPast()'s elements are past the frame and just after they are removed. */
const PAST = Object.freeze(['past the frame', 'taken away']);
/* The phases in which the log's last row must keep its place. */
const TURN_PHASES = Object.freeze(['sending', 'running', 'streaming', 'status', 'ending', 'after']);
/* The words of a reply, and how many of them each delta of an OpenCode reply brings, which keeps its played script,
   shown as the message's words, short. */
const WORDS = 60;
const OC_WORDS = 4;
/* A filled log reaches this many pixels past its view before the message, more than the growth of a row over its last
   one (a command's card getting its output) and the rounding of the turn's rows. */
const FILL_ROOM = 120;
const FILL_WORDS = 120;
const FILL_TURNS = 4;

/* ---- read in the page ---- */

/*
 * Starts reading the page on every frame. A 1px probe off the page changes its width on each animation frame, and its
 * ResizeObserver runs after layout and before paint, so each reading sees the frame as it is drawn.
 * The probe is fixed in place, outside the area the page can scroll. Each reading is kept with the phase the step last
 * named (window.__pageSteady.phase). The first reading is the one the others are measured from; where a reading's
 * edges are off it by more than `tol` pixels, or the page scrolls or could scroll, what reaches past the page's frame
 * is kept with it (`over`), for the first few such readings and for each change in the area the page can scroll.
 */
function startSteady() {
  if (window.__pageSteady && window.__pageSteady.on) window.__pageSteady.on = false;
  const tol = Math.max(1, 1 / (window.devicePixelRatio || 1)) + 0.01;
  const st = { on: true, phase: 'rest', samples: [], kept: [], tol, base: null, room: '' };
  window.__pageSteady = st;
  const r2 = (v) => Math.round(v * 100) / 100;
  const nameOf = (e) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${[...e.classList].slice(0, 3).map((c) => `.${c}`).join('')}`;
  const pathOf = (e) => { const out = []; for (let n = e; n && n !== document.body && out.length < 4; n = n.parentElement) out.unshift(nameOf(n)); return out.join(' > '); };
  /* Whether `s` (a computed style) keeps what is in its box from adding to the area the page can scroll. */
  const clips = (s) => s.overflowX !== 'visible' || s.overflowY !== 'visible' || /paint|strict|content/.test(s.contain);
  /* The elements whose box reaches past the page's frame and adds to the area the page can scroll: none under a box
     that clips what it holds, none placed fixed. At most 12. */
  function over() {
    const se = document.scrollingElement || document.documentElement;
    const w = se.clientWidth, h = se.clientHeight, x0 = se.scrollLeft, y0 = se.scrollTop;
    const out = [];
    const walk = (node) => {
      for (const c of node.children) {
        if (out.length >= 12) return;
        const s = getComputedStyle(c);
        if (s.display === 'none' || s.position === 'fixed') continue;
        const r = c.getBoundingClientRect();
        const right = r.right + x0, bottom = r.bottom + y0;
        if ((r.width || r.height) && (right > w + 0.5 || bottom > h + 0.5)) {
          out.push({ sel: pathOf(c), box: [r2(r.left + x0), r2(r.top + y0), r2(right), r2(bottom)], position: s.position, past: [r2(Math.max(0, right - w)), r2(Math.max(0, bottom - h))] });
        }
        if (!clips(s)) walk(c);
      }
    };
    walk(document.body);
    return out;
  }
  /* The log's end: whether the working line shows in it (stat), the last six rows it shows but the working line and
     the queue, the last first, each by its id (or its place from the end) and its top on the page (tail), and how far
     the log is scrolled, how high it is and how high its view is (lsc, lsh, lch). */
  function logEnd(log) {
    const status = document.getElementById('status');
    const stat = !!status && status.parentElement === log && !status.hidden && status.getClientRects().length > 0;
    const tail = [];
    let back = 0;
    for (let n = log.lastElementChild; n && tail.length < 6; n = n.previousElementSibling, back++) {
      if (n === status || n.id === 'queued' || !n.getClientRects().length) continue;
      const r = n.getBoundingClientRect();
      if (r.height < 0.5) continue;
      tail.push([n.dataset.id || n.id || `${[...n.classList].slice(0, 2).join('.')}@-${back}`, r2(r.top)]);
    }
    return { stat, tail, lsc: r2(log.scrollTop), lsh: log.scrollHeight, lch: log.clientHeight };
  }
  function read() {
    const log = document.getElementById('log'), box = document.getElementById('composer'), mid = document.getElementById('middle');
    if (!log || !box) return;
    const se = document.scrollingElement || document.documentElement;
    const l = log.getBoundingClientRect(), b = box.getBoundingClientRect();
    const sb = document.body.style.getPropertyValue('--sb') || getComputedStyle(document.body).getPropertyValue('--sb');
    const s = { at: Math.round(performance.now()), phase: st.phase, status: document.body.dataset.status || '',
      logL: r2(l.left), logR: r2(l.right), boxL: r2(b.left), boxR: r2(b.right),
      sl: r2(se.scrollLeft), st: r2(se.scrollTop), sw: se.scrollWidth, sh: se.scrollHeight, cw: se.clientWidth, ch: se.clientHeight,
      iw: innerWidth, dw: document.documentElement.clientWidth, bsl: document.body.scrollLeft, bst: document.body.scrollTop,
      sb: sb.trim(), mid: mid ? r2(mid.getBoundingClientRect().width) : 0, side: getComputedStyle(log).getPropertyValue('--page-side').trim(),
      ...logEnd(log) };
    st.samples.push(s);
    if (st.samples.length > 30000) st.samples.splice(0, 15000);
    if (!st.base) st.base = s;
    const off = ['logL', 'logR', 'boxL', 'boxR'].some((k) => Math.abs(s[k] - st.base[k]) > tol);
    const scrolls = s.sl || s.st || s.bsl || s.bst;
    const room = `${s.sw}x${s.sh}/${s.cw}x${s.ch}`;
    const could = s.sw > s.cw || s.sh > s.ch;
    if (((off || scrolls || could) && st.kept.filter((k) => k.why !== 'room').length < 8) || (room !== st.room && st.kept.length < 24)) {
      st.kept.push({ why: off || scrolls ? 'moved' : could ? 'could scroll' : 'room', ...s, over: over() });
    }
    st.room = room;
  }
  const probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'position:fixed;left:-20px;top:0;width:1px;height:1px;pointer-events:none;visibility:hidden';
  document.body.append(probe);
  const ro = new ResizeObserver(() => { if (st.on) read(); });
  ro.observe(probe);
  let w = 1;
  const tick = () => {
    if (!st.on) { ro.disconnect(); probe.remove(); return; }
    w = 3 - w;
    probe.style.width = `${w}px`;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return true;
}
/* Sets the phase the next readings belong to, and passes its name to the page's jump watch (lib/jump-watch.js) where
   there is one; returns how many readings were kept so far, -1 when none are taken. */
function phaseIs(name) {
  const st = window.__pageSteady;
  if (!st || !st.on) return -1;
  st.phase = name;
  if (window.__jw && window.__jw.on) window.__jw.markAt(name);
  return st.samples.length;
}
/* Stops reading and returns what it read, with the page's performance.timeOrigin, which the readings' times count
   from. */
function stopSteady() {
  const st = window.__pageSteady;
  if (!st) return null;
  st.on = false;
  return { samples: st.samples, kept: st.kept, tol: st.tol, origin: performance.timeOrigin };
}
/* Sends `words` through the page's own form, as Enter in the box sends them, without moving the focus or the pointer. */
function sendThroughForm(words) {
  const input = document.getElementById('input'), form = document.getElementById('composer');
  if (!input || !form) return false;
  input.value = words;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  form.requestSubmit();
  return true;
}
/*
 * Puts two elements past the page's frame, in places a real part of the page could reach: one beside the message box's
 * dock reaching past the page's right edge, one under the page's bottom edge, and asks the page to bring each into
 * view, as scrollIntoView() and a focus() without preventScroll do; the first takes the focus. Any part that reaches
 * past the frame for a while (a row of buttons wider than the box, a list or a note placed past the edge) has the same
 * effect.
 */
function pushPast() {
  const dock = document.getElementById('dock') || document.body;
  const side = document.createElement('div');
  side.className = 'steady-past';
  side.tabIndex = -1;
  side.style.cssText = 'position:absolute;left:calc(100% + 40px);top:0;width:60px;height:20px';
  dock.append(side);
  const below = document.createElement('div');
  below.className = 'steady-past';
  below.style.cssText = 'position:absolute;left:0;top:calc(100% + 30px);width:20px;height:20px';
  document.body.append(below);
  side.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  below.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  side.focus();
  return true;
}
/* Takes pushPast()'s elements away again. */
function takePast() {
  for (const e of document.querySelectorAll('.steady-past')) e.remove();
  return true;
}
/* Whether the log and the box have stood still for `n` frames running, the box empty: the page has settled. */
function settled(n) {
  return new Promise((resolve) => {
    let last = '', same = 0, frames = 0;
    const tick = () => {
      const l = document.getElementById('log').getBoundingClientRect(), b = document.getElementById('composer').getBoundingClientRect();
      const key = [l.left, l.right, b.left, b.right, b.top, innerWidth].map((v) => Math.round(v * 10)).join(',');
      same = key === last ? same + 1 : 0;
      last = key;
      if (same >= n && !document.getElementById('input').value) { resolve(true); return; }
      if (++frames > 600) { resolve(false); return; }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

/* ---- judged here ---- */

const r2 = (v) => Math.round(v * 100) / 100;

/* The readings `got` summed up: how far each edge moved from the first reading, the most each scroll offset reached,
   how far at most the area the page can scroll reached past its frame, the values --sb, --page-side, #middle's width
   and the page's frame took, and the readings per phase. */
function summary(got, keep = () => true) {
  const base = got.samples[0] || {};
  const xs = got.samples.filter(keep);
  const most = (k) => (xs.length ? r2(Math.max(...xs.map((s) => Math.abs(s[k] - base[k])))) : null);
  const top = (k) => (xs.length ? Math.max(...xs.map((s) => Math.abs(s[k]))) : null);
  const set = (f) => [...new Set(xs.map(f))];
  const phases = {};
  for (const s of xs) (phases[s.phase] = phases[s.phase] || []).push(s);
  return {
    frames: xs.length, tol: got.tol, base,
    moved: { logL: most('logL'), logR: most('logR'), boxL: most('boxL'), boxR: most('boxR') },
    scrolled: { left: top('sl'), top: top('st'), bodyLeft: top('bsl'), bodyTop: top('bst') },
    past: { x: xs.length ? Math.max(...xs.map((s) => s.sw - s.cw)) : null, y: xs.length ? Math.max(...xs.map((s) => s.sh - s.ch)) : null },
    widths: { inner: set((s) => s.iw), doc: set((s) => s.dw), sb: set((s) => s.sb), side: set((s) => s.side), middle: set((s) => s.mid) },
    phases: Object.fromEntries(Object.entries(phases).map(([p, v]) => [p, v.length])),
    kept: got.kept.filter(keep),
  };
}
/* Checks the readings `got` of a turn on page `label` against the first one, using only the readings `keep` accepts,
   and prints the notes. */
function judge(check, label, got, keep) {
  const sm = summary(got, keep);
  const tol = sm.tol;
  const m = sm.moved, sc = sm.scrolled;
  console.log(`  note  ${label}: ${sm.frames} frames (${JSON.stringify(sm.phases)}); from the first, the log's left edge moved ${m.logL}px and its right ${m.logR}px, the box's left ${m.boxL}px and its right ${m.boxR}px; the page scrolled ${sc.left}px sideways and ${sc.top}px down; the area it can scroll reached past its frame by ${sm.past.x}px sideways and ${sm.past.y}px down`);
  console.log(`  note  ${label}: innerWidth ${JSON.stringify(sm.widths.inner)}, documentElement.clientWidth ${JSON.stringify(sm.widths.doc)}, --sb ${JSON.stringify(sm.widths.sb)}, --page-side ${JSON.stringify(sm.widths.side)}, #middle ${JSON.stringify(sm.widths.middle)}; first reading ${JSON.stringify(sm.base)}`);
  for (const k of sm.kept.slice(0, 12)) {
    const { over, ...s } = k;
    console.log(`  note  ${label}: ${k.why} at ${s.at}ms (${s.phase}, ${s.status}): ${JSON.stringify(s)}; past the frame: ${over.length ? JSON.stringify(over) : 'nothing'}`);
  }
  const edges = Math.max(m.logL, m.logR, m.boxL, m.boxR);
  check(sm.frames > 0 && edges <= tol, `${label}: the log's and the message box's left and right edges stay put from before the message until a while after the turn (the most one moved: ${edges}px)`,
    { moved: m, tol, kept: sm.kept.filter((k) => k.why === 'moved').slice(0, 4) });
  check(sm.frames > 0 && !sc.left && !sc.top && !sc.bodyLeft && !sc.bodyTop, `${label}: the page itself never scrolls (it scrolled ${sc.left}px sideways, ${sc.top}px down)`,
    { scrolled: sc, past: sm.past, kept: sm.kept.slice(0, 4) });
  return sm;
}
/* The readings of `got` (stopSteady()) taken around jump `j` of watch `jw`, from `pad` ms before it to `pad` ms after,
   one line each where the log's end differs from the line before, at most 40: the time on the watch's clock, the phase,
   whether the working line shows, the log's scroll offset, its height and its view's height, and its last rows by id
   and top. */
function endsDuring(got, jw, j, pad = 50) {
  if (!got || !jw || !jw.t0 || !Number.isFinite(got.origin)) return [];
  const from = j.at - pad, to = j.at + (j.ms || 0) + pad;
  const out = [];
  let was = '';
  for (const s of got.samples) {
    const ms = Math.round(got.origin + s.at - jw.t0);
    if (ms < from || ms > to) continue;
    const now = `${s.phase} stat=${s.stat} lsc=${s.lsc} lsh=${s.lsh} lch=${s.lch} tail=${(s.tail || []).map(([id, top]) => `${id}@${top}`).join(',')}`;
    if (now !== was && out.length < 40) out.push(`${ms}ms ${now}`);
    was = now;
  }
  return out;
}
/* Checks what the jump watch `jw` read of a turn on page `label` against the rule above for the log's last row (within
   JW.BACK_MS), and prints each move that breaks it. A move counts once it is more than a screen pixel (JW.pixel): in a
   zoomed-out window the log's scroll offset is a whole number of screen pixels, so the last row of a log that follows
   its end can sit up to one screen pixel from where it was as the rows above it grow. For the first two it also prints
   the frames around it (JW.trace) and the log's end on them from the readings `got`, and where `out` names the run's
   folder, keeps both records whole in page-steady/ there. */
function lastRowStill(check, label, jw, got = null, out = '') {
  const js = jw ? JW.jumps(jw, { only: ['log.lastGap'], marks: [...TURN_PHASES], eps: JW.pixel(jw) }).filter((j) => j.kind === 'back' || j.kind === 'flicker') : [];
  if (jw) console.log(`  note  ${label}: from the message sent to a while after the turn, the log's last row against the bar under it and the log's distance from its end: ${JSON.stringify(JW.paths(jw, [...TURN_PHASES], { only: ['log.lastGap', 'log.fromEnd'] }))}`);
  for (const j of js.slice(0, 12)) console.log(`  note  ${label}: ${j.kind} ${JW.say(j)}`);
  for (const j of js.slice(0, 2)) {
    for (const line of JW.trace(jw, j, { only: ['log.', 'foot.', 'over>', 'box.top', 'box.bottom', 'head>', 'float>'] })) console.log(`  note  ${label}: around ${j.at}ms: ${line}`);
    for (const line of endsDuring(got, jw, j)) console.log(`  note  ${label}: log's end around ${j.at}ms: ${line}`);
  }
  if (js.length && out) {
    try {
      const dir = path.join(out, 'page-steady');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${label.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '')}.json`), JSON.stringify({ label, jumps: js, watch: jw, readings: got }));
    } catch (e) { console.log(`  note  ${label}: the records were not kept: ${e.message}`); }
  }
  check(!!jw && !js.length, `${label}: the log's last row keeps its place against the bar under it from the message sent to a while after its turn, never moving and coming back, or one way and then the other, within ${JW.BACK_MS}ms`,
    { read: !!jw, count: js.length, jumps: js.slice(0, 8).map(JW.say) });
}

/* Whether in reading `s` the log can scroll and is scrolled to its end. There, a log that got shorter at its end moves
   its rows, and its last row is held against the bar under it. */
const atEnd = (s) => !!s && s.lsh > s.lch + 1 && s.lsh - s.lsc - s.lch <= 2;
/* The first reading of the sending phase in `got`, and whether the log could scroll and was at its end at that moment
   (`atEnd`). */
function sentAtEnd(got) {
  const s = got && got.samples ? got.samples.find((x) => x.phase === 'sending') : null;
  if (!s) return { read: false, atEnd: false };
  return { read: true, at: s.at, lsc: s.lsc, lsh: s.lsh, lch: s.lch, atEnd: atEnd(s) };
}

/* How a turn's last rows moved as the turn ended, from readings `got` (those `keep` takes): the last reading in which
   the working line showed in the log while the turn ran (its streaming, status or ending phase), the first after it
   without, and for each of the three rows the log ended with in that reading, the most its top moved from there in the
   readings taken within AFTER_END_MS after the line went, wherever the row is then among the last six (a row the turn's
   end adds, such as a Codex turn's figures, comes after them). `pinned` says the log could scroll and was scrolled to
   its end then, which is where a log that got shorter at its end moves its rows; `seen` that a reading caught the line
   going. */
const AFTER_END_MS = 1500;
const ENDS_IN = Object.freeze(['streaming', 'status', 'ending']);
function turnEnd(got, keep = () => true) {
  const xs = got.samples.filter(keep);
  let e = -1;
  for (let i = 0; i < xs.length; i++) if (xs[i].stat && ENDS_IN.includes(xs[i].phase)) e = i;
  if (e < 0 || !Array.isArray(xs[e].tail)) return { seen: false };
  const at = xs[e];
  const gone = xs.findIndex((x, i) => i > e && !x.stat);
  if (gone < 0) return { seen: false, at: { at: at.at, phase: at.phase } };
  const after = xs.slice(gone).filter((x) => x.at <= xs[gone].at + AFTER_END_MS);
  const rows = at.tail.slice(0, 3).map(([key, top]) => {
    const tops = after.map((x) => (x.tail.find((t) => t[0] === key) || [])[1]).filter((v) => v != null);
    const far = tops.map((v) => r2(v - top)).sort((a, b) => Math.abs(b) - Math.abs(a))[0];
    return { key, top, moved: far == null ? null : far, read: tops.length };
  });
  const pinned = atEnd(at);
  const most = rows.length && rows.every((r) => r.moved != null) ? Math.max(...rows.map((r) => Math.abs(r.moved))) : null;
  const first = xs[gone];
  return { seen: true, pinned, most, rows, before: { at: at.at, phase: at.phase, lsc: at.lsc, lsh: at.lsh, lch: at.lch },
    after: { at: first.at, phase: first.phase, lsc: first.lsc, lsh: first.lsh, lch: first.lch } };
}

/* ---- the steps ---- */

/*
 * What each step shares: for each theme and width, the page laid out, settled and read through one turn that
 * `turn(k, phase, f)` plays (k counts the turns; phase(name, ms, shows, within) names the readings that follow and waits
 * `ms`, after the log shows the words `shows` where they are given, in a row that `within` picks when it is given; f the
 * page's frame), then judged. `d` is the page's
 * driver: { f() the page's frame now, again() finds the page again, turn, shot(label) the step's picture on the first
 * page read, working(label) its picture while the working line stands at the end of the first page's status phase }.
 */
async function eachPage(t, d, name) {
  const { page, call, check, until, sleep } = t;
  const setTheme = (theme) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', theme);
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const single = () => call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  const area = await page.evaluate((sel) => { const e = document.querySelector(sel); return e ? e.getBoundingClientRect().width : 0; }, EDITOR).catch(() => 0);
  /* Makes the page `want` pixels wide (0: the editor area's own width) by sizing its conversation's editor group beside
     an empty one. After each layout it reads the page's own width until four reads in a row, two frames apart, agree.
     Returns the width it got, or 0. */
  const widthTo = async (want) => {
    const width = async () => {
      let last = -1, same = 0;
      const w = await until(async () => {
        const f = d.f();
        const x = f ? await f.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(innerWidth))))).catch(() => 0) : 0;
        same = x > 0 && x === last ? same + 1 : 0;
        last = x;
        return same >= 3 ? x : null;
      }, 8000, 100);
      return w || 0;
    };
    if (!want) {
      await single();
      await d.again();
      return (await until(() => d.f().evaluate((a) => (innerWidth >= a - 40 ? innerWidth : null), area).catch(() => null), 8000)) || 0;
    }
    let share = area > 0 ? Math.min(0.85, Math.max(0.1, want / area)) : 0.45;
    let w = 0;
    for (let i = 0; i < 6; i++) {
      await layout(share);
      await d.again();
      w = await width();
      if (w && Math.abs(w - want) <= 2) break;
      if (w) share = Math.min(0.85, Math.max(0.05, share * want / w));
    }
    return w;
  };
  let k = 0, shotTaken = false, workingShot = false, endsPinned = 0;
  for (const [theme, kind] of THEMES) {
    await setTheme(theme);
    await d.again();
    const themed = await until(() => d.f().evaluate((c) => (document.body.classList.contains(c) ? true : null), kind).catch(() => null), 15000);
    if (!check(!!themed, `${name}: the page is in ${theme}`)) continue;
    for (const want of WIDTHS) {
      const w = await widthTo(want);
      await d.again();
      const label = `${name}, ${theme}, ${want ? `${want}px` : `the editor area's width (${w}px)`}`;
      if (!check(!!w && (!want || Math.abs(w - want) <= 3), `${label}: the page has the width asked for`, w)) continue;
      if (d.fill) check(await d.fill(), `${label}: turns played first fill the log ${FILL_ROOM}px past its view and leave it scrolled to its end`);
      await pointerAway(page, d.f(), until);
      check(!!(await d.f().evaluate(settled, 20).catch(() => false)), `${label}: the page has settled before the message`);
      k++;
      await d.f().evaluate(startSteady);
      await JW.begin(d.f(), 'tower', 'rest').catch(() => false);
      const phases = [];
      const phase = async (p, ms = 0, shows = '', within = '') => {
        const f = d.f();
        if ((await f.evaluate(phaseIs, p).catch(() => -1)) < 0) return false;
        const from = Date.now();
        const ok = !shows || !!(await until(() => f.evaluate(([x, sel]) => ((sel ? [...document.querySelectorAll(sel)] : [document.getElementById('log')]).some((n) => n.textContent.includes(x)) ? true : null), [shows, within]).catch(() => null), 20000));
        const left = ms - (Date.now() - from);
        if (left > 0) await sleep(left);
        phases.push([p, ok]);
        if (p === 'status' && !workingShot && d.working) { workingShot = true; await d.working(label); }
        return ok;
      };
      await phase('rest', REST_MS);
      const played = await d.turn(k, phase);
      await phase('after', AFTER_MS);
      if (!shotTaken && played) { shotTaken = true; await d.shot(label); }
      const jw = await d.f().evaluate(JW.stop).catch(() => null);
      await d.f().evaluate(phaseIs, PAST[0]);
      const pushed = await d.f().evaluate(pushPast).catch(() => false);
      await sleep(700);
      await d.f().evaluate(phaseIs, PAST[1]);
      await d.f().evaluate(takePast).catch(() => {});
      await sleep(500);
      const got = await d.f().evaluate(stopSteady).catch(() => null);
      check(played && phases.every(([, ok]) => ok), `${label}: the turn goes through all its phases`, phases);
      if (!check(!!got && got.samples.length > 0, `${label}: the page was read on every frame`)) continue;
      judge(check, label, got, (s) => !PAST.includes(s.phase));
      if (d.fill) {
        const sent = sentAtEnd(got);
        check(sent.atEnd, `${label}: as the message is sent the log can scroll and is at its end`, sent);
      }
      lastRowStill(check, label, jw, got, t.out);
      const end = turnEnd(got, (s) => !PAST.includes(s.phase));
      console.log(`  note  ${label}: as the turn ended: ${JSON.stringify(end)}`);
      if (check(end.seen, `${label}: the working line is read showing in the log while the turn runs and going as it ends`, end) && end.pinned) {
        endsPinned++;
        check(end.most != null && end.most <= got.tol, `${label}: the turn ends with the log scrolled to its end, and as the working line goes the rows the log ended with stay where they were (the most one moved: ${end.most}px)`, end);
      }
      check(pushed, `${label}: two elements are put past the page's right and bottom edges and brought into view`);
      judge(check, `${label}, with an element past the page's right edge and one under its bottom, each brought into view and then taken away`, got, (s) => PAST.includes(s.phase));
    }
  }
  check(endsPinned > 0, `${name}: at least one turn ends with the log scrolled to its end, where the rows' place as the working line goes is read (${endsPinned} of ${k})`);
}

/* Puts the theme back to `was` and the editor area back to a single group. */
async function putBack(call, was) {
  await call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', was).catch(() => {});
  await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
}
const themeNow = (call) => call('const i = vscode.workspace.getConfiguration("workbench").inspect("colorTheme"); return i ? i.globalValue : undefined;').catch(() => undefined);
/* Waits until page `f()` shows the turn status `test` ('busy' or 'idle'). */
const statusIs = (until, f, test, ms = 20000) => until(() => f().evaluate((x) => {
  const s = document.body.dataset.status || '';
  return (x === 'idle' ? s === 'idle' : !!s && s !== 'idle') ? true : null;
}, test).catch(() => null), ms).then((x) => !!x);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until } = t;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'page-steady-'));
  const ctl = path.join(dir, 'turn.txt');
  fs.writeFileSync(ctl, '');
  const say = (line) => fs.appendFileSync(ctl, `${line}\n`);
  const was = await themeNow(call);
  const c = await common.open(t, 'claude-page-steady', { CLAUDE_PAGE_STEADY: ctl });
  if (!c) return;
  try {
    await c.send('Reply with the single word READY');
    check(!!(await c.ended('READY', 30000)), 'claude-page-steady: a first turn runs and ends');
    const d = {
      f: () => c.f,
      again: () => c.again(),
      async turn(k, phase) {
        const id = `m${k}`;
        await c.f.evaluate(phaseIs, 'sending');
        if (!(await c.f.evaluate(sendThroughForm, `[turn:claude-page-steady] Hold steady, turn ${k}`).catch(() => false))) return false;
        if (!(await statusIs(until, () => c.f, 'busy'))) return false;
        await phase('running', RUNNING_MS);
        say(`stream ${id} ${WORDS}`);
        await phase('streaming', 300, TURN.wordOf(id, WORDS - 1, WORDS));
        say(`retry ${RETRY_MS}`);
        await phase('status', STATUS_MS, 'Retrying');
        say('end');
        await phase('ending');
        return statusIs(until, () => c.f, 'idle');
      },
      working: (label) => shot('claude-page-steady-02-working', { features: ['page-steady'], part: EDITOR,
        expect: `A Claude Code chat tab (${label}) while a turn runs: your message "Hold steady, turn 1", the reply's rows of words such as "word0 word1" ending with "done-m1.", and a line under them the working line, three dots and a verb ending in "…" with how long the turn has worked, its words clear of the faded strip over the message box and not touching the reply's words.` }),
      shot: (label) => shot('claude-page-steady-01', { features: ['page-steady'], part: EDITOR,
        expect: `A Claude Code chat tab (${label}) after a turn: your message "Hold steady, turn 1", then the reply's lines of text such as "word0 word1", ending with "done-m1.", and the empty message box under them; the log and the box start at the page's left margin and nothing is cut off at the page's right edge.` }),
    };
    await eachPage(t, d, 'claude-page-steady');
  } finally {
    await c.close();
    await putBack(call, was);
  }
}

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function runCodex(t) {
  const { call, check, shot, until, sleep, frameWith } = t;
  const { setting } = require('./window').helpers(call);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-page-steady-'));
  const ctl = path.join(dir, 'turn.txt');
  fs.writeFileSync(ctl, '');
  const say = (line) => fs.appendFileSync(ctl, `${line}\n`);
  const was = await themeNow(call);
  let f = null;
  const find = async () => {
    const x = await until(async () => {
      const fr = await frameWith(t.page, 'body[data-agent="Codex"] #input', 30000);
      return fr && (await fr.evaluate(() => !!document.body.dataset.status).catch(() => false)) ? fr : null;
    }, 30000);
    if (x) f = x;
    return f;
  };
  try {
    await setting('agentTower.chat.codex.channels', [{ name: CX_CHANNEL, program: process.execPath, args: [CX_FAKE],
      env: { FAKE_CODEX_EXTRA: CX_TURNS, FAKE_CODEX_STEADY: ctl } }]);
    await sleep(500);
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("agentTower.chat.newCodexConversation"); return true;').catch(() => {});
    if (!check(!!(await find()), 'cx-page-steady: a Codex page opens through the stand-in channel')) return;
    /* One short turn first: a new conversation's first message starts its thread and loads the page again. Each turn's
       lines are written once the stand-in has started it (lib/steady-begun.js): the page shows the turn running before
       Codex starts it, and a line written before then would be counted as an earlier turn's. */
    const first = SB.begun(ctl);
    await f.evaluate(sendThroughForm, 'Hold steady, first');
    await until(async () => ((await find()) && (await statusIs(until, () => f, 'busy', 2000)) ? true : null), 30000);
    await SB.startedAfter(until, ctl, first);
    say('end');
    await find();
    check(await statusIs(until, () => f, 'idle', 30000), 'cx-page-steady: a first turn runs and ends');
    const room = () => f.evaluate(() => { const l = document.getElementById('log'); return { past: l.scrollHeight - l.clientHeight, end: l.scrollHeight - l.scrollTop - l.clientHeight }; }).catch(() => null);
    const filled = (r) => !!r && r.past >= FILL_ROOM && r.end <= 2;
    let fills = 0;
    const d = {
      f: () => f,
      again: find,
      async fill() {
        for (let i = 0; i < FILL_TURNS && !filled(await room()); i++) {
          const id = `fill${++fills}`;
          const before = SB.begun(ctl);
          if (!(await f.evaluate(sendThroughForm, `Hold steady, fill ${fills}`).catch(() => false))) return false;
          if (!(await statusIs(until, () => f, 'busy')) || !(await SB.startedAfter(until, ctl, before))) return false;
          say(`stream ${id} ${FILL_WORDS}`);
          await until(() => f.evaluate((x) => (document.getElementById('log').textContent.includes(x) ? true : null), `done-${id}.`).catch(() => null), 30000);
          say('end');
          if (!(await statusIs(until, () => f, 'idle', 30000))) return false;
        }
        return filled(await room());
      },
      async turn(k, phase) {
        const id = `m${k}`;
        const before = SB.begun(ctl);
        await f.evaluate(phaseIs, 'sending');
        if (!(await f.evaluate(sendThroughForm, `Hold steady, turn ${k}`).catch(() => false))) return false;
        if (!(await statusIs(until, () => f, 'busy')) || !(await SB.startedAfter(until, ctl, before))) return false;
        await phase('running', RUNNING_MS);
        say(`stream ${id} ${WORDS}`);
        await phase('streaming', 300, `done-${id}.`);
        say(`cmd c${k}`);
        await phase('status', 1500, 'npm test');
        say(`cmdend c${k}`);
        /* The command's card takes its output in before the turn ends, so that at the turn's end only the working line
           and the figures change at the bottom of the log. */
        await sleep(600);
        say('end');
        await phase('ending');
        return statusIs(until, () => f, 'idle');
      },
      working: (label) => shot('cx-page-steady-02-working', { features: ['page-steady'], part: EDITOR,
        expect: `A Codex chat tab (${label}) while a turn runs, under the rows of the turns before it: your message "Hold steady, turn 1", the reply's rows of words ending with "done-m1.", a row for the command "npm test" that is still running, and under it the working line, its green dots and "Working…". Its words stay clear of the faded strip over the message box.` }),
      shot: (label) => shot('cx-page-steady-01', { features: ['page-steady'], part: EDITOR,
        expect: `A Codex chat tab (${label}) after a turn, under the rows of the turns before it: your message "Hold steady, turn 1", the reply's lines of text such as "word0 word1" ending with "done-m1.", a finished command row for "npm test", and the empty message box under them; nothing is cut off at the page's right edge.` }),
    };
    await eachPage(t, d, 'cx-page-steady');
  } finally {
    await putBack(call, was);
    await call('await vscode.commands.executeCommand("workbench.action.closeActiveEditor"); return true;').catch(() => {});
    await setting('agentTower.chat.codex.channels', undefined).catch(() => {});
  }
}

/* t: { page, call, check, shot, until, sleep } */
async function runOpenCode(t) {
  const { call, check, shot, until } = t;
  const was = await themeNow(call);
  const c = await OC.open(t);
  if (!c) return;
  try {
    const d = {
      f: () => c.f,
      again: () => c.again(),
      async turn(k, phase) {
        const id = `o${k}`;
        /* The played turn: a wait, the reply in deltas of OC_WORDS words, another wait, then the end. The reply's last
           paragraph ends with a blank line, as each of its others does: by paragraphs, the page's default, a paragraph
           is drawn once the blank line after it comes, and OpenCode says nothing when a reply's words are done, so a last
           paragraph without one would be drawn only as the turn ends (src/opencode/mapper.js textEnd), in the same frame
           as the working line goes, moving the rows over it by its height. */
        const words = Array.from({ length: WORDS }, (_, i) => TURN.wordOf(id, i, WORDS) + (i === WORDS - 1 ? '\n\n' : ''));
        const steps = [{ wait: RUNNING_MS + 300 }];
        for (let i = 0; i < WORDS; i += OC_WORDS) steps.push({ type: 'text', delta: words.slice(i, i + OC_WORDS).join('') }, { wait: TURN.DELTA_MS * OC_WORDS });
        steps.push({ wait: 2500 });
        await c.f.evaluate(phaseIs, 'sending');
        if (!(await c.f.evaluate(sendThroughForm, `Hold steady, turn ${k}\nPlay: ${JSON.stringify(steps)}`).catch(() => false))) return false;
        if (!(await statusIs(until, () => c.f, 'busy'))) return false;
        await phase('running', RUNNING_MS);
        /* The last word drawn in the reply: your message shows the played script, the reply's words among them. */
        await phase('streaming', 300, TURN.wordOf(id, WORDS - 1, WORDS), '#log .msg.reply');
        await phase('status', 1500);
        await phase('ending');
        return statusIs(until, () => c.f, 'idle');
      },
      working: (label) => shot('opencode-page-steady-02-working', { features: ['page-steady'], part: EDITOR,
        expect: `An OpenCode chat tab (${label}) while a turn runs: your message "Hold steady, turn 1", the reply's time line over its rows of words ending with "done-o1.", and a line under them the working line, its blue dots and "Working…", its words clear of the faded strip over the message box and not touching the reply's words.` }),
      shot: (label) => shot('opencode-page-steady-01', { features: ['page-steady'], part: EDITOR,
        expect: `An OpenCode chat tab (${label}) after a turn: your message "Hold steady, turn 1", the reply's lines of text such as "word0 word1" ending with "done-o1.", and the empty message box under them; nothing is cut off at the page's right edge.` }),
    };
    await eachPage(t, d, 'opencode-page-steady');
  } finally {
    await c.close();
    await putBack(call, was);
  }
}

module.exports = { run: sideBarAwayFor(run), runCodex: sideBarAwayFor(runCodex), runOpenCode: sideBarAwayFor(runOpenCode), summary, judge, lastRowStill, turnEnd, atEnd, sentAtEnd, AFTER_END_MS, FILL_ROOM, startSteady, stopSteady, phaseIs, sendThroughForm, pushPast, takePast, WIDTHS, THEMES, PAST, TURN_PHASES };
