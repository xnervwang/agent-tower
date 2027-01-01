// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How long a key typed into a chat page's message box takes to show, for test/vscode/chat/run.js. For each key the
 * page itself notes (startLag()): when the key went down, when its `input` event came, when the page's listeners were
 * done with it, the next animation frame, and the end of that frame's work (a message posted from the frame's callback,
 * whose handler runs once the frame's style, layout and paint are done). For each case these give the median, the 95th
 * percentile and the longest of two spans: input to the next frame (`frame`), and key down to the end of that frame
 * (`drawn`), with `drawn`'s parts: the key's own listeners, the input listeners, the wait for the frame, and the
 * frame's work, split into its style and layout (forced at the start of the frame's callback, where the frame would do
 * them next) and the rest (paint and the frame's other callbacks). Chrome's own event timing (keys of 16 ms or more,
 * from the key's hardware time to the frame it was presented in) and its long animation frames (50 ms or more, with the
 * scripts that ran in them) are recorded alongside, as is how many messages the host posted to the page meanwhile; what
 * those cost the page shows in the profiling pass described below, since the page takes them up after their event.
 *
 * The cases, each typing TYPED (120 keys, DELAY ms apart):
 *   short   into an empty box
 *   long    after LONG (50 lines, about 4500 characters) is put in the box, at its end
 *   push    into an empty box while the host posts the page a list of LISTED conversations every LIST_EVERY ms, one
 *           of them changed each time, and a plan summary with its rows in other states every PLAN_EVERY ms, through
 *           the page's own channel (api.test.postTo, chat-panel.js post()), as Agent Tower's core does while other
 *           conversations run
 * Each case is typed a second time with Chrome's sampling profiler on the page (CDP Profiler, every 100 us), whose
 * samples show which functions took the page's time, by their self time and with their callees; the timings come from
 * the first pass alone.
 *
 * Step typing-lag: Agent Tower's Codex page (the stand-in app-server, after a first turn), Claude Code page (the
 * stand-in claude program) and OpenCode page (the fake backend), each a new conversation in a tab given the view of a
 * long conversation, LOG_ROWS rows of lib/big-history-events.js, sent through the host's channel the way the host sends
 * one ('reset'), since what a key costs can grow with the log; the step checks that every key went into the box, and
 * that the page keeps under ceilings no machine should come near (LIMITS): a short draft's median key down to drawn,
 * its 95th percentile, the input listeners' median, how far a long draft and the host's posts may slow the median
 * compared with a short draft's, and the grow case's median, with no request open and with one.
 * Then the box grows by a line and back (the grow case, growCase()): GROW times Shift+Enter, which puts a new line in
 * the box and so makes the bottom bar a line higher, and Backspace, which takes it out, GROW_GAP ms apart, each key
 * timed as above; its figures are those of the keys after which the bar's height changed. The case is typed a second
 * time under a trace of the browser (devtools.timeline), which gives the page's Layout and style (UpdateLayoutTree)
 * events, from the renderer that spent the most time laying out. After the cases each page measures several ways of
 * making room under its log (relayoutCosts()), as the box growing by a line does. Then a Claude Code or OpenCode page
 * is given the long conversation again with a turn at its end that waits on a request to run a command
 * (withRequest()), whose card stands open over the message box as an engine's permission request does, and the grow
 * case is typed again (`open`), held to the same ceiling. A Codex page has no such case: an approval's card takes the
 * message box's place until it is answered (media/chat.js coverBox()).
 *
 * Step typing-lag-official: Claude Code's own panel and Agent Tower's Claude Code page, on the stand-in claude
 * program, prepared as for lib/cc-compare.js, each in an editor tab about 700px wide, on the conversations of the
 * step's states OFFICIAL_STATES (history: a conversation of a few turns; long: the corpus's long one), the short and
 * long cases on both and the push case on Agent Tower's page (the panel has no host posts of that kind to stand in
 * for). It judges nothing but that the keys went in; the numbers are for the comparison.
 *
 * Steps typing-lag-long-codex, typing-lag-long-claude and typing-lag-long-opencode (LONG_STEPS), each on one page, taken
 * only when AGENT_TOWER_CHAT_UI_STEPS lists them. The page is given a made-up long conversation
 * (lib/shaped-history-events.js) at each size in LONG_SIZES, the way the host gives a page a conversation's view
 * ('reset'). Once the log has drawn it, the step types LONG_KEYS, then presses Shift+Enter and Backspace LONG_GROW times
 * each, PACED ms between keys: on a page slower than the typing, a key that came sooner would wait behind the one
 * before and its time would include that wait. A frame watch of lib/jump-watch.js (cx-jumps, cx-jumps-compare and
 * claude-page-steady put one in) queries the whole page on each frame and would slow every key, so each step fails at
 * once if one is being put in; run them on their own.
 *
 * Everything goes to <out>/typing-lag/<step>.json, the typing-lag-long steps' together to typing-lag-long.json, a page
 * of it for each, and each page's profiles to <out>/typing-lag/<page>-<case>.cpuprofile.gz (open in Chrome DevTools'
 * Performance panel after gunzip).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const SB = require('./steady-begun');
const kit = require('./t7-bg-kit');
const { CHAT } = require('./window');
const { history } = require('./big-history-events');
const vm = require('../../../../chat/src/ui/view-model');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const STEADY = path.join(__dirname, 'cx-composer-steady.js');
const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const EDITOR = '#workbench\\.parts\\.editor';
const CHANNEL = 'Typing lag stand-in';
/* The prefix that makes the Codex stand-in play a message's turn one line at a time (cx-composer-steady.js handle()). */
const WORD = 'Hold steady';

/* The words typed in each case: letters and spaces only, so that typing opens none of the box's menus. */
const TYPED = (() => {
  const words = 'the quick brown fox jumps over the lazy dog and then runs back home ';
  let s = '';
  while (s.length < 120) s += words;
  return s.slice(0, 120).replace(/\s+$/, 'x');
})();
const DELAY = 30;
const LONG = `${Array.from({ length: 50 }, (_, i) => `Line ${i + 1}: the build log shows the step that failed, then the retry and what it printed.`).join('\n')}\n`;
const LISTED = 600;
const LIST_EVERY = 250;
const PLAN_EVERY = 500;
const CASES = ['short', 'long', 'push'];
/* The grow case (growCase()): what is typed first, how many times the box grows by a line and back, and how far apart
   the keys are, enough for a long log's relayout to end before the next. */
const GROW_WORD = 'grow';
const GROW = 12;
const GROW_GAP = 400;
/* The number of rows (lib/big-history-events.js) in the long conversation that step typing-lag gives each page: about
   as many as a Claude Code or OpenCode page first draws of a long conversation (chat/src/host/turn-pages.js). */
const LOG_ROWS = 600;
const OFFICIAL_STATES = ['history', 'long'];
const LONG_SIZES = [50, 3000, 10000];
/* The typing-lag-long steps and the page each takes, in the order they run. */
const LONG_STEPS = Object.freeze({ 'typing-lag-long-codex': 'Codex', 'typing-lag-long-claude': 'Claude Code', 'typing-lag-long-opencode': 'OpenCode' });
const LONG_JUDGED = 10000;
const LONG_KEYS = 'abcdefghijklmnopqrst';
const LONG_GROW = 16;
const PACED = 400;
const DRAWN_MS = 6000;
/*
 * The ceilings of step typing-lag-long on the made-up conversation of LONG_JUDGED rows (9304 rows of the log, 290 to
 * 380 thousand elements), in ms from key down to drawn. On a Linux test machine (c7a.2xlarge, software rendering), with
 * rows that have been drawn once skipped while out of sight, at their own height (chat.js data-drawn), the pages
 * measured on two runs (median / 95th percentile):
 *   Codex        letter 21.3 / 26.9 and 22.5 / 27.4, Shift+Enter 138.5 / 151.6 and 138.2 / 281.1,
 *                Backspace 160.9 / 204.3 and 159.5 / 168.9
 *   Claude Code  letter 43.9 / 54.8 and 37.8 / 49.7, Shift+Enter 165.6 / 184.1 and 150.4 / 165.7,
 *                Backspace 149.7 / 168.2 and 135.6 / 146.5
 *   OpenCode     letter 51.2 / 56.8 and 42.7 / 53.5, Shift+Enter 163.2 / 186 and 177.2 / 191.7,
 *                Backspace 148.4 / 174.5 and 169.4 / 192.2
 * The medians of two runs differed by up to 15 %, so each median ceiling is about 1.3 times the higher of the two: a
 * page that lays out and paints the whole log again on each key goes over. The 95th percentile of 16 keys or so is near
 * their longest, and one pause of the page's garbage collector has put a Shift+Enter or a Backspace up to about 190 ms
 * over the median, so those ceilings are the higher median measured plus 200 ms; a letter's is about 2.5 times its
 * median.
 */
const LONG_LIMITS = Object.freeze({
  Codex: Object.freeze({ letter: [30, 60], enter: [185, 340], backspace: [210, 370] }),
  'Claude Code': Object.freeze({ letter: [60, 110], enter: [220, 370], backspace: [195, 350] }),
  OpenCode: Object.freeze({ letter: [70, 130], enter: [235, 380], backspace: [225, 370] }),
});

/*
 * The ceilings of step typing-lag, in milliseconds: from key down to the end of the frame that draws it, and for the
 * input listeners alone. They are set far above what the pages measured on a Linux test machine (8 cores, software
 * rendering) with a log of 600 rows: a median of 4 to 6 ms from key down to drawn, under 20 ms at the 95th percentile,
 * and 0.1 ms or less in the input listeners. A slow or busy machine stays under them, while a page whose listeners do
 * page-wide work on every key (3.5 to 4.5 ms a key on that machine) goes over. Key down to drawn follows the machine's
 * frames rather than the page: one Linux run measured a median of 20 ms on every page, and one Windows run 24 to 26 ms
 * with a 95th percentile of 66 ms, with the pages' own work the same, which is why its ceilings are this far above the
 * measurements.
 */
const LIMITS = Object.freeze({
  shortMedian: 40,
  shortP95: 100,
  /* The median time the page's own listeners spend on a key's input event, which is the cost of the page's scripts
     whatever the machine's frames take. It measured 0 to 0.2 ms on Linux, Windows and macOS test machines in every
     case; this ceiling catches a page that does more work on each key. */
  inputMedian: 1,
  /* A long draft's median may be this many times a short draft's, or this much more, whichever is larger. */
  longTimes: 3,
  longPlus: 25,
  /* The same for the push case. */
  pushTimes: 3,
  pushPlus: 30,
  /* The ceilings, by page, for the median key down to drawn of the grow case's keys after which the bottom bar's height
     changed. When a size container sat around the log, each such key laid the whole log out again: with the log of 600
     rows, Codex 127 to 129, Claude Code 173 to 176 and OpenCode 236 to 239 ms on Linux test machines (c7a.2xlarge), 91
     to 99, 108 to 134 and 132 to 164 ms on a macOS virtual machine (6 cores), 150, 204 and 281 ms on a Windows test
     machine (8 cores). Without it (chat.css #middle) the same Linux machine measured 23.5, 19.5 and 20.5 ms. The
     ceilings are about four times those, and lower than any machine's figures with the whole log laid out again. They
     also hold the grow case with a request open, which the same Linux machine measured at a median of 44 ms on Claude
     Code's page and 38 ms on OpenCode's, its longest layout 5 to 6 ms: the card's box for typing another answer
     measures a container of its own (claude-look.css .perm-deny-row), and the figures were the same when it measured
     the page's middle. */
  growMedian: Object.freeze({ Codex: 80, 'Claude Code': 85, OpenCode: 90 }),
});

/* ---------- in the page ---------- */

/* In a page: starts noting each key typed, each event Chrome's event timing reports, each long animation frame and
   each message from the host, into window.__typingLag. */
function startLag() {
  if (window.__typingLag && typeof window.__typingLag.stop === 'function') window.__typingLag.stop();
  const rec = { keys: [], events: [], frames: [], messages: [], msg: null };
  window.__typingLag = rec;
  /* Found once: querying the whole page after each key would itself slow each key on a long log. */
  const barEl = document.getElementById('bottom');
  const boxEl = document.querySelector('[data-typing-box]');
  const now = () => performance.now();
  let down = null;
  const onDown = (e) => { if (e.isTrusted) down = { key: e.key, ts: e.timeStamp, kd: now() }; };
  const onInput = (e) => {
    if (!e.isTrusted) return;
    const k = { key: down ? down.key : '', ts: down ? down.ts : null, kd: down ? down.kd : null, in: now(), end: null, raf: null, laid: null, done: null, bar: null, box: null };
    down = null;
    rec.keys.push(k);
    requestAnimationFrame(() => {
      k.raf = now();
      void document.body.offsetHeight;
      k.laid = now();
      const ch = new MessageChannel();
      ch.port1.onmessage = () => {
        k.done = now();
        ch.port1.close();
        /* The bottom bar's and the box's heights once the frame is drawn, when the page's layout is clean. */
        k.bar = barEl ? barEl.offsetHeight : null;
        k.box = boxEl ? boxEl.offsetHeight : null;
      };
      ch.port2.postMessage(0);
    });
  };
  const onInputEnd = (e) => {
    if (!e.isTrusted) return;
    const k = rec.keys[rec.keys.length - 1];
    if (k && k.end === null) k.end = now();
  };
  const onMessage = (e) => { rec.msg = { type: e.data && typeof e.data.type === 'string' ? e.data.type : '', t0: now() }; };
  const onMessageEnd = () => {
    const m = rec.msg;
    rec.msg = null;
    if (m && rec.messages.length < 5000) rec.messages.push({ type: m.type, t0: m.t0, ms: now() - m.t0 });
  };
  addEventListener('keydown', onDown, true);
  addEventListener('input', onInput, true);
  addEventListener('input', onInputEnd, false);
  addEventListener('message', onMessage, true);
  addEventListener('message', onMessageEnd, false);
  const watching = [];
  try {
    const o = new PerformanceObserver((list) => {
      for (const x of list.getEntries()) if (rec.events.length < 5000) rec.events.push({ name: x.name, start: x.startTime, duration: x.duration, processingStart: x.processingStart, processingEnd: x.processingEnd });
    });
    o.observe({ type: 'event', durationThreshold: 16 });
    watching.push(o);
  } catch (_) { /* no event timing */ }
  try {
    const o = new PerformanceObserver((list) => {
      for (const x of list.getEntries()) {
        if (rec.frames.length >= 500) break;
        rec.frames.push({ start: x.startTime, duration: x.duration, blocking: x.blockingDuration, renderStart: x.renderStart, styleAndLayoutStart: x.styleAndLayoutStart,
          scripts: (x.scripts || []).slice(0, 8).map((s) => ({ invoker: s.invoker, fn: s.sourceFunctionName, url: String(s.sourceURL || '').split('/').pop(), duration: s.duration, layout: s.forcedStyleAndLayoutDuration })) });
      }
    });
    o.observe({ type: 'long-animation-frame' });
    watching.push(o);
  } catch (_) { /* no long animation frames */ }
  rec.stop = () => {
    removeEventListener('keydown', onDown, true);
    removeEventListener('input', onInput, true);
    removeEventListener('input', onInputEnd, false);
    removeEventListener('message', onMessage, true);
    removeEventListener('message', onMessageEnd, false);
    for (const o of watching) o.disconnect();
  };
  return true;
}

/* In a page: stops startLag() and returns what it noted. */
function stopLag() {
  const rec = window.__typingLag;
  if (!rec) return null;
  rec.stop();
  window.__typingLag = null;
  return { keys: rec.keys, events: rec.events, frames: rec.frames, messages: rec.messages };
}

/* In a page: marks its message box data-typing-box: Agent Tower's #input, or else the lowest field one can type in. */
function markBox() {
  for (const e of document.querySelectorAll('[data-typing-box]')) e.removeAttribute('data-typing-box');
  let box = document.querySelector('body[data-agent] #input');
  if (!box) {
    const all = [...document.querySelectorAll('[contenteditable]:not([contenteditable="false"]), textarea')].filter((e) => e.getClientRects().length);
    all.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
    box = all[0] || null;
  }
  if (box) box.setAttribute('data-typing-box', '');
  return box ? { tag: box.tagName.toLowerCase(), editable: box.isContentEditable === true } : null;
}

/* In a page: the text of the box markBox() marked, and whether it has the keyboard. */
function boxState() {
  const b = document.querySelector('[data-typing-box]');
  if (!b) return null;
  const text = b.isContentEditable ? b.innerText : b.value;
  return { text: String(text || '').replace(/\u00a0/g, ' '), focused: document.activeElement === b && document.hasFocus() };
}

/*
 * Runs in a page. Measures what it costs to lay the page out again after each of several changes that make room under a
 * long log's last row, as the message box growing by a line does (chat.js floatH()). Each change is applied and removed
 * `n` times, with the layout forced each time, and its median is given in milliseconds:
 *   padding     the log's own padding-bottom 1px more
 *   after       the height of a box after its last row (the log's ::after) through a custom property that is not
 *               inherited, which the box takes from the log by an explicit inherit
 *   inherited   the same through a custom property that is inherited, so that every row's style has it
 *   block       `after` with the log laid out as a block, not a column flex container
 *   hidden      `padding` with the log's rows content-visibility: auto, so that those out of sight are not laid out
 * The result also gives `rows`, the number of the log's rows, those in its blocks too; `children`, the number of its
 * children; `elements`, the number of its elements; and `container`, the log's container-type. Nothing of it is left on the page.
 */
function relayoutCosts(n) {
  const log = document.getElementById('log');
  if (!log) return null;
  const style = document.createElement('style');
  style.textContent = '@property --typing-lag-room { syntax: "<length>"; inherits: false; initial-value: 0px; }'
    + ' #log.typing-lag-after::after { content: ""; display: block; flex: none; --typing-lag-room: inherit; height: var(--typing-lag-room); }'
    + ' #log.typing-lag-inherited::after { content: ""; display: block; flex: none; height: var(--typing-lag-open, 0px); }'
    + ' #log.typing-lag-block { display: block; }'
    + ' #log.typing-lag-hidden > * { content-visibility: auto; contain-intrinsic-size: auto 40px; }';
  document.head.appendChild(style);
  const median = (v) => { const s = v.slice().sort((a, b) => a - b); return Math.round(s[Math.floor(s.length / 2)] * 100) / 100; };
  const time = (change) => {
    const out = [];
    void log.scrollHeight;
    for (let i = 0; i < n; i++) {
      const t0 = performance.now();
      change(i % 2 === 0);
      void log.scrollHeight;
      void document.body.getBoundingClientRect();
      out.push(performance.now() - t0);
    }
    return median(out);
  };
  const pad = log.style.paddingBottom;
  const base = parseFloat(getComputedStyle(log).paddingBottom) || 0;
  const padBy = (up) => { log.style.paddingBottom = `${base + (up ? 1 : 0)}px`; };
  const roomBy = (up) => { log.style.setProperty('--typing-lag-room', `${up ? 21 : 20}px`); };
  const padding = time(padBy);
  log.style.paddingBottom = pad;
  log.classList.add('typing-lag-after');
  const after = time(roomBy);
  log.classList.add('typing-lag-block');
  const block = time(roomBy);
  log.classList.remove('typing-lag-block', 'typing-lag-after');
  log.style.removeProperty('--typing-lag-room');
  log.classList.add('typing-lag-inherited');
  const inherited = time((up) => { log.style.setProperty('--typing-lag-open', `${up ? 21 : 20}px`); });
  log.classList.remove('typing-lag-inherited');
  log.style.removeProperty('--typing-lag-open');
  log.classList.add('typing-lag-hidden');
  const hidden = time(padBy);
  log.style.paddingBottom = pad;
  log.classList.remove('typing-lag-hidden');
  style.remove();
  void log.scrollHeight;
  const rows = [...log.children].reduce((k, e) => k + (e.classList.contains('log-block') ? e.childElementCount : 1), 0);
  return { padding, after, inherited, block, hidden, rows, children: log.children.length, elements: log.getElementsByTagName('*').length, container: getComputedStyle(log).containerType };
}

/*
 * Runs in a page. Measures, `n` times as relayoutCosts() does, what it costs to lay the page out again after the room
 * under its list of messages changes by a pixel: on Claude Code's panel, whose list ([class*="messagesContainer_"])
 * ends in a box as high as the message box that the panel resizes as the box grows, or on an Agent Tower page, whose
 * list is #log with the padding-bottom chat.js floatH() sets. Returns { room, rows, elements }: the median in
 * milliseconds, the number of the list's children and the number of its elements; null where the page has no such list.
 * Nothing of it is left on the page.
 */
function roomCosts(n) {
  const list = document.querySelector('body[data-agent] #log') || document.querySelector('[class*="messagesContainer_"]');
  if (!list) return null;
  const tower = list.id === 'log';
  /* The panel's box sits last in the list's last child, which is display: contents. */
  let end = tower ? null : list.lastElementChild;
  while (end && getComputedStyle(end).display === 'contents') end = end.lastElementChild;
  if (!tower && !end) return null;
  const was = tower ? list.style.paddingBottom : end.style.height;
  const wasMin = tower ? '' : end.style.minHeight;
  const base = tower ? parseFloat(getComputedStyle(list).paddingBottom) || 0 : end.offsetHeight;
  const by = (up) => { if (tower) list.style.paddingBottom = `${base + (up ? 1 : 0)}px`; else { end.style.height = `${base + (up ? 1 : 0)}px`; end.style.minHeight = end.style.height; } };
  const out = [];
  void list.scrollHeight;
  for (let i = 0; i < n; i++) {
    const t0 = performance.now();
    by(i % 2 === 0);
    void list.scrollHeight;
    void document.body.getBoundingClientRect();
    out.push(performance.now() - t0);
  }
  if (tower) list.style.paddingBottom = was; else { end.style.height = was; end.style.minHeight = wasMin; }
  void list.scrollHeight;
  out.sort((a, b) => a - b);
  return { room: Math.round(out[Math.floor(out.length / 2)] * 100) / 100, rows: list.children.length, elements: list.getElementsByTagName('*').length };
}

/* ---------- reading the numbers ---------- */

/* The median, 95th percentile, longest and count of `values` (numbers), rounded to a tenth. */
function stats(values) {
  const v = values.filter((x) => typeof x === 'number' && Number.isFinite(x)).sort((a, b) => a - b);
  const at = (q) => (v.length ? v[Math.min(v.length - 1, Math.max(0, Math.ceil(q * v.length) - 1))] : null);
  const r = (x) => (x === null ? null : Math.round(x * 10) / 10);
  return { n: v.length, median: r(at(0.5)), p95: r(at(0.95)), max: r(v.length ? v[v.length - 1] : null) };
}

/* A case's figures from what startLag() noted (`rec`), with the words the box holds after it (`text`). */
function summarize(rec, { text = '', typed = TYPED, typedMs = 0 } = {}) {
  const keys = (rec && rec.keys) || [];
  const of = (f) => stats(keys.map((k) => { try { return f(k); } catch (_) { return null; } }).map((x) => (Number.isFinite(x) ? x : null)));
  const num = (x) => (typeof x === 'number' ? x : NaN);
  const events = ((rec && rec.events) || []).filter((e) => e.name === 'keydown');
  const byType = new Map();
  for (const m of (rec && rec.messages) || []) byType.set(m.type, (byType.get(m.type) || 0) + 1);
  const messages = [...byType.entries()].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count);
  const frames = ((rec && rec.frames) || []).slice().sort((a, b) => b.duration - a.duration);
  return {
    keys: keys.length,
    /* The words typed, in the box; Claude Code's panel may draw a suggestion after them in the same field. */
    landed: String(text || '').replace(/\s+/g, ' ').includes(typed.replace(/\s+/g, ' ').trim()),
    head: String(text || '').slice(0, 80),
    tail: String(text || '').slice(-80),
    length: String(text || '').length,
    perSecond: typedMs > 0 ? Math.round((keys.length / typedMs) * 10000) / 10 : null,
    frame: of((k) => num(k.raf) - num(k.in)),
    drawn: of((k) => num(k.done) - num(k.kd)),
    parts: {
      keydown: of((k) => num(k.in) - num(k.kd)),
      input: of((k) => num(k.end) - num(k.in)),
      wait: of((k) => num(k.raf) - num(k.end)),
      paint: of((k) => num(k.done) - num(k.raf)),
      layout: of((k) => num(k.laid) - num(k.raf)),
      rest: of((k) => num(k.done) - num(k.laid)),
    },
    chrome: { keys16: events.length, ...stats(events.map((e) => e.duration)) },
    longFrames: { count: frames.length, top: frames.slice(0, 3) },
    messages,
  };
}

/* The functions a CPU profile (CDP Profiler.Profile) spent its samples in: busy and idle milliseconds, and the `n`
   functions with the most self time (`self`) and their time including callees (`total`), each as "name file:line". */
function topOf(profile, n = 25) {
  if (!profile || !Array.isArray(profile.nodes)) return null;
  const nodes = new Map(profile.nodes.map((x) => [x.id, x]));
  const parent = new Map();
  for (const x of profile.nodes) for (const c of x.children || []) parent.set(c, x.id);
  const name = (x) => {
    const c = x.callFrame || {};
    if (!c.url) return c.functionName || '(native)';
    const file = String(c.url).split('?')[0].split('/').pop();
    return `${c.functionName || '(anonymous)'} ${file}:${(c.lineNumber || 0) + 1}`;
  };
  const self = new Map(), total = new Map();
  let busy = 0, idle = 0;
  const samples = profile.samples || [], deltas = profile.timeDeltas || [];
  for (let i = 0; i < samples.length; i++) {
    const ms = (i + 1 < deltas.length ? deltas[i + 1] : 0) / 1000;
    const x = nodes.get(samples[i]);
    if (!x) continue;
    const own = name(x);
    if (own === '(idle)') { idle += ms; continue; }
    busy += ms;
    self.set(own, (self.get(own) || 0) + ms);
    const seen = new Set();
    for (let y = x; y; y = nodes.get(parent.get(y.id))) {
      const k = name(y);
      if (k === '(root)' || seen.has(k)) continue;
      seen.add(k);
      total.set(k, (total.get(k) || 0) + ms);
    }
  }
  const list = (m) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([fn, ms]) => ({ fn, ms: Math.round(ms * 10) / 10 }));
  return { busy: Math.round(busy * 10) / 10, idle: Math.round(idle * 10) / 10, self: list(self), total: list(total) };
}

/* Of the keys startLag() noted (`keys`), those after which the bottom bar's height (or, on a page without one, the
   box's) differs from its height after the previous key; the first key is compared with `start`, the height before any
   of them. */
function grownKeys(keys, start = null) {
  const out = [];
  let was = start;
  for (const k of keys || []) {
    const h = k.bar !== null && k.bar !== undefined ? k.bar : k.box;
    if (h !== null && h !== undefined && was !== null && was !== undefined && h !== was) out.push(k);
    if (h !== null && h !== undefined) was = h;
  }
  return out;
}

/* The page's layout and style recalculation, read from `events` in Chrome's trace event format: the Layout and
   UpdateLayoutTree events of the renderer (pid) that spent the most time in Layout, as { pid, layout, style }, each the
   stats() of the events' durations in milliseconds with their `total`. Returns null when the trace has no Layout
   events. It reads complete events (ph X, with dur) and pairs of begin and end events (ph B and E, on one thread). */
function traceLayouts(events) {
  const NAMES = new Set(['Layout', 'UpdateLayoutTree']);
  const by = new Map();
  const open = new Map();
  const put = (pid, name, us) => {
    if (!by.has(pid)) by.set(pid, { Layout: [], UpdateLayoutTree: [] });
    by.get(pid)[name].push(us / 1000);
  };
  for (const e of events || []) {
    if (!e || !NAMES.has(e.name)) continue;
    if (e.ph === 'X' && typeof e.dur === 'number') put(e.pid, e.name, e.dur);
    else if (e.ph === 'B') {
      const k = `${e.pid}/${e.tid}/${e.name}`;
      if (!open.has(k)) open.set(k, []);
      open.get(k).push(e.ts);
    } else if (e.ph === 'E') {
      const st = open.get(`${e.pid}/${e.tid}/${e.name}`);
      if (st && st.length) put(e.pid, e.name, e.ts - st.pop());
    }
  }
  const sum = (v) => Math.round(v.reduce((a, b) => a + b, 0) * 10) / 10;
  let best = null;
  for (const [pid, x] of by) if (!best || sum(x.Layout) > sum(by.get(best).Layout)) best = pid;
  if (best === null || !by.get(best).Layout.length) return null;
  const x = by.get(best);
  return { pid: best, layout: { ...stats(x.Layout), total: sum(x.Layout) }, style: { ...stats(x.UpdateLayoutTree), total: sum(x.UpdateLayoutTree) } };
}

/* Lists, as sentences, the LIMITS a page's three cases break; the list is empty when they break none. `r` is { short,
   long, push }, each the figures from summarize(), and, when the grow case (growCase()) was typed, also `grow` with no
   request open and `open` with one, both held to the ceiling for page `agent`. */
function overLimits(r, limits = LIMITS, agent = '') {
  const out = [];
  const s = r.short && r.short.drawn;
  if (!s || s.median === null) return ['the short draft has no figures'];
  if (s.median > limits.shortMedian) out.push(`a short draft's median key down to drawn is ${s.median} ms, over ${limits.shortMedian}`);
  if (s.p95 > limits.shortP95) out.push(`a short draft's 95th percentile is ${s.p95} ms, over ${limits.shortP95}`);
  for (const name of ['short', 'long', 'push']) {
    const i = r[name] && r[name].parts && r[name].parts.input;
    if (i && i.median !== null && i.median > limits.inputMedian) out.push(`in the ${name} case the page's input listeners take ${i.median} ms a key (median), over ${limits.inputMedian}`);
  }
  for (const [name, times, plus] of [['long', limits.longTimes, limits.longPlus], ['push', limits.pushTimes, limits.pushPlus]]) {
    const c = r[name] && r[name].drawn;
    if (!c || c.median === null) { out.push(`the ${name} case has no figures`); continue; }
    const most = Math.max(s.median * times, s.median + plus);
    if (c.median > most) out.push(`the ${name} case's median is ${c.median} ms, over ${Math.round(most * 10) / 10} (${times} times the short draft's ${s.median} ms, or ${plus} ms more)`);
  }
  const most = (limits.growMedian || {})[agent] || Math.max(...Object.values(limits.growMedian || { any: Infinity }));
  for (const [name, said] of [['grow', ''], ['open', 'with a request open, ']]) {
    if (!r[name]) continue;
    const g = r[name].drawn;
    if (!g || g.median === null) out.push(`${said}the grow case has no figures`);
    else if (g.median > most) out.push(`${said}the grow case's median, over the keys that changed the bottom bar's height, is ${g.median} ms, over ${most}`);
  }
  return out;
}

/* One line of a case's figures for the run's log. */
function line(who, name, c) {
  const d = c.drawn, f = c.frame, p = c.parts;
  return `${who} ${name}: ${c.keys} keys, drawn median ${d.median} p95 ${d.p95} max ${d.max} ms; input to frame median ${f.median} p95 ${f.p95}; `
    + `parts (median) keydown ${p.keydown.median}, input ${p.input.median}, wait ${p.wait.median}, frame work ${p.paint.median} (style and layout ${p.layout.median}, the rest ${p.rest.median}); `
    + `Chrome keys over 16 ms ${c.chrome.keys16}${c.chrome.max !== null ? ` (max ${c.chrome.max})` : ''}; long frames ${c.longFrames.count}`;
}

/* ---------- in the window ---------- */

/* A CDP session on the renderer of page frame `f`, for its profiler: { start(), stop() -> profile, close() }, or null. */
async function profilerOf(page, f) {
  let top = f;
  while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
  let s = null;
  for (const fr of [f, top]) {
    try { s = await page.context().newCDPSession(fr); break; } catch (_) { /* part of its parent's session */ }
  }
  if (!s) return null;
  try {
    await s.send('Profiler.enable');
    await s.send('Profiler.setSamplingInterval', { interval: 100 });
  } catch (_) { await s.detach().catch(() => {}); return null; }
  return {
    start: () => s.send('Profiler.start'),
    stop: async () => (await s.send('Profiler.stop')).profile,
    close: async () => { await s.send('Profiler.disable').catch(() => {}); await s.detach().catch(() => {}); },
  };
}

/* The keys that select all of a box's text and remove it. */
const ALL = process.platform === 'darwin' ? 'Meta+a' : 'Control+a';

/* Empties the box of page `f` and focuses it; resolves to whether the box is then empty and has the focus. */
async function clearBox(t, f) {
  const { page, sleep, until } = t;
  await f.click('[data-typing-box]', { timeout: 10000 }).catch(() => {});
  await sleep(200);
  await page.keyboard.press(ALL);
  await page.keyboard.press('Backspace');
  return !!(await until(async () => { const b = await f.evaluate(boxState).catch(() => null); return b && !b.text.trim() && b.focused ? true : null; }, 5000, 100));
}

/* For the push case, the extension host posts page `id` a list of LISTED conversations every LIST_EVERY ms and a plan
   summary every PLAN_EVERY ms until stopPush(). */
function startPush(t, id) {
  return t.call(`${CHAT}
    const old = globalThis.__typingLagPush;
    if (old) { clearInterval(old.list); clearInterval(old.plan); }
    const now = Date.now();
    const colors = ['red', 'blue', 'green', 'yellow', 'purple'];
    const list = Array.from({ length: arg.listed }, (_, i) => ({ sourceId: i % 3 ? 'claude-code' : 'openai-codex', label: i % 3 ? 'Claude Code' : 'Codex',
      sessionId: (0x7a000000 + i).toString(16) + '-5d1c-4e0a-9b7f-' + String(100000000000 + i * 7919), title: 'Conversation ' + i + ' about the build and its tests', cwd: '/work/project-' + (i % 7), lastActiveAt: now - i * 60000, color: colors[i % 5] }));
    const states = ['doing', 'waiting', 'discussing', 'todo'];
    const p = { sent: { conversations: 0, planBar: 0 }, rev: 1, tick: 0 };
    p.list = setInterval(() => {
      p.rev++;
      const i = p.rev % list.length;
      const e = { ...list[i], lastActiveAt: Date.now(), title: p.rev % 4 ? list[i].title : 'Conversation ' + i + ' about the build and its tests (' + p.rev + ')' };
      list.splice(i, 1);
      list.unshift(e);
      if (api.test.postTo(arg.id, { type: 'conversations', rev: p.rev, list, self: { sourceId: 'agent-tower', sessionId: arg.id } })) p.sent.conversations++;
    }, arg.listEvery);
    p.plan = setInterval(() => {
      p.tick++;
      const open = Array.from({ length: 12 }, (_, j) => ({ number: String(j + 1), title: 'Row ' + (j + 1) + ' of the plan', state: states[(j + p.tick) % 4], depth: 1 }));
      const counts = { done: 2 };
      for (const r of open) counts[r.state] = (counts[r.state] || 0) + 1;
      const summary = { total: 14, done: 2, questions: 0, counts, asking: {}, current: { number: '1', title: open[0].title }, asks: [], open,
        supervisors: { lead: { sourceId: 'claude-code', sessionId: 'typing-lag-lead', title: 'Steward', open: true } } };
      if (api.test.postTo(arg.id, { type: 'planBar', summary })) p.sent.planBar++;
    }, arg.planEvery);
    globalThis.__typingLagPush = p;
    return true;`, { id, listed: LISTED, listEvery: LIST_EVERY, planEvery: PLAN_EVERY });
}
function stopPush(t) {
  return t.call('const p = globalThis.__typingLagPush; if (!p) return null; clearInterval(p.list); clearInterval(p.plan); globalThis.__typingLagPush = null; return p.sent;').catch(() => null);
}

/* Types case `name` into the box of page `f` (marked by markBox()) once, and resolves to summarize()'s figures; with
   `prof`, a profiler that runs on the page while it types, the figures also hold the profile (`profile`). `id` is the
   page's conversation, which the host posts to in the push case. */
async function typeCase(t, f, name, { id = '', prof = null } = {}) {
  const { page, sleep } = t;
  const ready = await clearBox(t, f);
  if (name === 'long') {
    await page.keyboard.insertText(LONG);
    await sleep(800);
  }
  let pushed = null;
  if (name === 'push') {
    if (!id || !(await startPush(t, id).catch(() => false))) return { why: 'the host did not start posting', ready };
    await sleep(1500);
  }
  await f.evaluate(startLag);
  if (prof) await prof.start();
  const t0 = Date.now();
  await page.keyboard.type(TYPED, { delay: DELAY });
  const typedMs = Date.now() - t0;
  await sleep(600);
  const profile = prof ? await prof.stop().catch(() => null) : null;
  const rec = await f.evaluate(stopLag).catch(() => null);
  if (name === 'push') pushed = await stopPush(t);
  const box = await f.evaluate(boxState).catch(() => null);
  const figures = summarize(rec, { text: box ? box.text : '', typedMs });
  return { ...figures, ready, ...(pushed ? { pushed } : {}), ...(profile ? { profile } : {}) };
}

/* A trace of the browser for the grow case: { start(), stop() -> events }, or null where the browser has none. */
function tracerOf(page) {
  const browser = page.context().browser();
  if (!browser || typeof browser.startTracing !== 'function') return null;
  return {
    start: () => browser.startTracing(undefined, { categories: ['devtools.timeline'] }),
    stop: async () => {
      const buf = await browser.stopTracing();
      const data = JSON.parse(buf.toString('utf8'));
      return Array.isArray(data) ? data : (data.traceEvents || []);
    },
  };
}

/* Types the grow case once on page `f`, whose box markBox() marked: GROW times Shift+Enter and Backspace in the box
   after GROW_WORD, GROW_GAP ms apart. Resolves to summarize()'s figures for the keys after which the bar's height
   changed (grownKeys()), with `keys` (all the keys), `grew` (the keys that changed the height), `heights` (the bar's
   heights seen) and `text` (whether the box held GROW_WORD alone afterwards). With `tracer` (tracerOf()) it also gives
   `trace`, traceLayouts() of a trace taken meanwhile. */
async function growCase(t, f, { tracer = null } = {}) {
  const { page, sleep } = t;
  const ready = await clearBox(t, f);
  await page.keyboard.type(GROW_WORD, { delay: DELAY });
  await sleep(600);
  const start = await f.evaluate(() => { const b = document.getElementById('bottom'); const x = document.querySelector('[data-typing-box]'); return b ? b.offsetHeight : x ? x.offsetHeight : null; }).catch(() => null);
  await f.evaluate(startLag);
  let traced = null;
  if (tracer) traced = await tracer.start().then(() => true, (e) => String(e && e.message || e));
  for (let i = 0; i < GROW; i++) {
    await page.keyboard.press('Shift+Enter');
    await sleep(GROW_GAP);
    await page.keyboard.press('Backspace');
    await sleep(GROW_GAP);
  }
  await sleep(600);
  let trace = null;
  if (traced === true) trace = await tracer.stop().then((ev) => traceLayouts(ev) || { why: 'no Layout events' }, (e) => ({ why: String(e && e.message || e) }));
  else if (traced) trace = { why: traced };
  const rec = await f.evaluate(stopLag).catch(() => null);
  const box = await f.evaluate(boxState).catch(() => null);
  const all = (rec && rec.keys) || [];
  const grown = grownKeys(all, start);
  const figures = summarize({ ...rec, keys: grown }, { text: box ? box.text : '', typed: GROW_WORD });
  const heights = [...new Set(all.map((k) => (k.bar !== null && k.bar !== undefined ? k.bar : k.box)).filter((h) => h !== null && h !== undefined))].sort((a, b) => a - b);
  return { ...figures, keys: all.length, grew: grown.length, start, heights, text: !!box && box.text.trim() === GROW_WORD, ready, ...(trace ? { trace } : {}) };
}

/* Times and then profiles each case in `list` on page `f` of `who`; resolves to { <case>: figures, with `top`, the
   profile's topOf() }, the profiles written to <dir>/<who>-<case>.cpuprofile.gz. */
async function cases(t, f, who, list, { id = '', dir, grow = false }) {
  const out = {};
  const box = await f.evaluate(markBox).catch(() => null);
  if (!t.check(!!box, `${who}: the page has a message box to type into`)) return out;
  for (const name of list) {
    const r = await typeCase(t, f, name, { id });
    if (r.why) { t.check(false, `${who}, ${name}: ${r.why}`); continue; }
    const prof = await profilerOf(t.page, f);
    const p = prof ? await typeCase(t, f, name, { id, prof }) : null;
    if (prof) await prof.close();
    if (p && p.profile) {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${who.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase()}-${name}.cpuprofile.gz`), zlib.gzipSync(JSON.stringify(p.profile)));
      r.top = topOf(p.profile);
      r.profiledKeys = p.keys;
    }
    out[name] = r;
    console.log(`  note  typing-lag: ${line(who, name, r)}`);
    if (r.top) console.log(`  note  typing-lag: ${who} ${name}: profile ${r.top.busy} ms busy over ${r.profiledKeys} keys; most own time: ${r.top.self.slice(0, 6).map((x) => `${x.fn} ${x.ms}`).join('; ')}`);
  }
  if (grow) {
    const g = await growCase(t, f);
    const tracer = tracerOf(t.page);
    const traced = tracer ? await growCase(t, f, { tracer }) : null;
    if (traced && traced.trace) g.trace = traced.trace;
    out.grow = g;
    const d = g.drawn, p = g.parts;
    console.log(`  note  typing-lag: ${who} grow: ${g.grew} of ${g.keys} keys changed the bar's height (${g.heights.join(', ')} px); those keys drawn median ${d.median} p95 ${d.p95} max ${d.max} ms; parts (median) input ${p.input.median}, wait ${p.wait.median}, style and layout at the frame ${p.layout.median}, the rest ${p.rest.median}`);
    const tr = g.trace;
    if (tr && tr.layout) console.log(`  note  typing-lag: ${who} grow, traced: Layout ${tr.layout.n} events, median ${tr.layout.median} p95 ${tr.layout.p95} max ${tr.layout.max} ms, ${tr.layout.total} ms in all; UpdateLayoutTree median ${tr.style.median} max ${tr.style.max} ms, ${tr.style.total} ms in all`);
    else if (tr) console.log(`  note  typing-lag: ${who} grow: no trace (${tr.why})`);
  }
  await clearBox(t, f);
  /* What making room under the log costs on this page (relayoutCosts()). */
  const lay = await f.evaluate(relayoutCosts, 10).catch(() => null);
  if (lay) {
    out.relayout = lay;
    console.log(`  note  typing-lag: ${who}: room under the log made again (median of 10, ${lay.rows} rows in ${lay.children} children, ${lay.elements} elements, container-type ${lay.container}): log padding ${lay.padding} ms, a box after the last row by a property not inherited ${lay.after} ms, by an inherited one ${lay.inherited} ms, the box with the log a block ${lay.block} ms, the padding with the rows content-visibility: auto ${lay.hidden} ms`);
  }
  /* The same change of the room under the list of messages on any page, Claude Code's panel too (roomCosts()). */
  const room = await f.evaluate(roomCosts, 10).catch(() => null);
  if (room) {
    out.room = room;
    console.log(`  note  typing-lag: ${who}: room under the list of messages made again (median of 10, ${room.rows} children, ${room.elements} elements): ${room.room} ms`);
  }
  return out;
}

/* Closes the chat tab in front. */
const closeChat = (call) => call(`const tab = vscode.window.tabGroups.activeTabGroup.activeTab;
  if (tab && tab.input instanceof vscode.TabInputCustom && tab.input.viewType === "agentTower.chat.chat") await vscode.window.tabGroups.close(tab);
  return true;`).catch(() => false);

/* A new page of `agent`'s, in a tab: { f, id, close() }, or null after a failed check that says why. `codexEnv` is
   added to the Codex stand-in's environment (FAKE_CODEX_LOG names a file it writes each request to). */
async function open(t, agent, { codexEnv = {} } = {}) {
  const { page, call, check, until, sleep, frameWith } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const idOf = (f) => f.evaluate(() => document.body.dataset.conversation || '').catch(() => '');
  if (agent === 'Claude Code') {
    const c = await kit.conversation(t, 'typing-lag');
    return c ? { f: c.f, id: c.id, close: () => c.close() } : null;
  }
  const sel = `body[data-agent="${agent}"] #input`;
  const find = () => until(async () => {
    const f = await frameWith(page, sel, 30000);
    return f && (await f.evaluate(() => !!document.body.dataset.status).catch(() => false)) ? f : null;
  }, 30000);
  if (agent === 'OpenCode') {
    await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("agentTower.chat.newConversation"); return true;').catch(() => {});
    await sleep(1000);
    const f = await find();
    if (!check(!!f, 'typing-lag: a new OpenCode page opens')) return null;
    return { f, id: await idOf(f), close: () => closeChat(call) };
  }
  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.codex.channels").globalValue;').catch(() => undefined);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'typing-lag-'));
  const ctl = path.join(dir, 'turn.txt');
  fs.writeFileSync(ctl, '');
  await setting('agentTower.chat.codex.channels', [{ name: CHANNEL, program: process.execPath, args: [FAKE], env: { FAKE_CODEX_EXTRA: STEADY, FAKE_CODEX_STEADY: ctl, ...codexEnv } }]);
  await sleep(500);
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("agentTower.chat.newCodexConversation"); return true;').catch(() => {});
  const close = async () => {
    await closeChat(call);
    await setting('agentTower.chat.codex.channels', was === undefined ? null : was).catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  };
  let f = await find();
  if (!check(!!f, 'typing-lag: a Codex page opens through the stand-in channel')) { await close(); return null; }
  /* The first message of a new conversation starts its thread and loads the page again; its turn ends at once, the
     line that ends it written once the stand-in has started the turn (lib/steady-begun.js). */
  const before = SB.begun(ctl);
  await f.fill('#input', `${WORD}, first`);
  await f.press('#input', 'Enter');
  await until(async () => { const x = await find(); return x && (await x.evaluate(() => document.body.dataset.status !== 'idle').catch(() => false)) ? x : null; }, 30000);
  await SB.startedAfter(until, ctl, before);
  fs.appendFileSync(ctl, 'end\n');
  f = await until(async () => { const x = await find(); return x && (await x.evaluate(() => document.body.dataset.status === 'idle' && document.getElementById('log').textContent.includes('Hold steady, first')).catch(() => false)) ? x : null; }, 30000);
  if (!check(!!f, 'typing-lag: the first Codex turn runs to its end')) { await close(); return null; }
  return { f, id: await idOf(f), close };
}

/* Adds to `events`, a conversation's events from `engine`, a turn that waits on a request to run a command, as an
   engine's permission request (Claude Code, OpenCode) or approval (Codex) does: the request's card stands open over the
   message box. */
function withRequest(events, engine) {
  const last = events.reduce((m, e) => Math.max(m, typeof e.at === 'number' ? e.at : 0), 0);
  const at = (last || Date.now()) + 1000;
  return [...events,
    { type: 'turnStart', turnId: 'typing-lag-request', at },
    { type: 'userMessage', text: 'Run the tests once more.', at },
    { type: 'permission', requestId: 'typing-lag-request-1', at: at + 500,
      request: { kind: 'command', tool: engine === 'claude' ? 'Bash' : 'bash', summary: 'npm test', command: 'npm test' } }];
}

/* Runs in a page: whether a request's card stands open in the log, and whether its box for typing another answer is
   shown. */
function openCard() {
  const card = document.querySelector('#log > .permission:not(.settled)');
  const row = card && card.querySelector('.perm-deny-row');
  return { open: !!card, denyRow: !!row && row.getClientRects().length > 0 };
}

/* Sends page `o` of `agent` the rows of a long conversation, LOG_ROWS rows of lib/big-history-events.js, the way the
   host sends a page the view of a long conversation ('reset'), and waits until they are in its log. With `request`, the
   conversation ends in a turn waiting on a request (withRequest()). Resolves to whether the rows arrived. */
async function longLog(t, o, agent, { request = false } = {}) {
  const engine = { Codex: 'codex', 'Claude Code': 'claude', OpenCode: 'opencode' }[agent];
  const events = request ? withRequest(history(engine, { rows: LOG_ROWS }), engine) : history(engine, { rows: LOG_ROWS });
  const view = vm.toView(vm.reduceAll(events, vm.reduce(vm.initialState(), { type: 'ui.agent', engine }), Date.now()));
  const sent = await t.call(`${CHAT} return api.test.postTo(arg.id, { type: 'reset', items: arg.items });`, { id: o.id, items: view.items }).catch((e) => String(e));
  /* Waits until the log, which groups a turn's calls together, has more than a hundred rows and three reads in a row
     give the same count; a block's rows (chat.js P.logBlocks) are counted as rows. */
  let last = -1, same = 0;
  const rows = await t.until(async () => {
    const n = await o.f.evaluate(() => [...document.getElementById('log').children].reduce((k, e) => k + (e.classList.contains('log-block') ? e.childElementCount : 1), 0)).catch(() => 0);
    same = n === last ? same + 1 : 0;
    last = n;
    return n > 100 && same >= 2 ? n : null;
  }, 30000, 300);
  t.check(sent === true && !!rows, `typing-lag, ${agent}: the page draws the ${view.items.length}-item long conversation the host sends it${request ? ', ending in a request' : ''}`, { sent, rows: rows || last });
  if (rows) console.log(`  note  typing-lag: ${agent}: ${view.items.length} items drawn as ${rows} rows of the log`);
  await t.sleep(1500);
  return sent === true && !!rows;
}

/* Writes `data` to <out>/typing-lag/<name>.json. */
function keep(out, name, data) {
  const dir = path.join(out, 'typing-lag');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(data, null, 2));
}

/* Drops each case's raw profile, kept in its file, from what goes to the JSON. */
const lean = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v && typeof v === 'object' ? (({ profile, ...rest }) => rest)(v) : v]));


/* The ceilings in LONG_LIMITS[agent] that `r` goes over. `r` holds stats() of key down to drawn for letter, enter and
   backspace. */
function overLong(r, agent, limits = LONG_LIMITS) {
  const lim = limits[agent];
  if (!lim) return [`no ceilings for ${agent}`];
  const out = [];
  for (const [kind, said] of [['letter', 'a letter'], ['enter', 'Shift+Enter'], ['backspace', 'Backspace']]) {
    const g = r && r[kind];
    const [median, p95] = lim[kind];
    if (!g || g.median === null || !g.n) { out.push(`${said} has no figures`); continue; }
    if (g.median > median) out.push(`${said}'s median is ${g.median} ms, over ${median}`);
    if (g.p95 > p95) out.push(`${said}'s 95th percentile is ${g.p95} ms, over ${p95}`);
  }
  return out;
}

/* Gives page `o` of `agent` a made-up conversation of `rows` rows (lib/shaped-history-events.js) through the host's
   channel and waits until its log's count of rows has stayed the same for DRAWN_MS. Returns what was drawn
   ({ items, rows, children, blocks, elements, skipped, ms }: the rows those in the log's blocks too, chat.js
   P.logBlocks; `skipped` the log's children skipped while out of sight), or null if the page did not draw it. */
async function shapedLog(t, o, agent, rows) {
  const shaped = require('./shaped-history-events');
  const engine = { Codex: 'codex', 'Claude Code': 'claude', OpenCode: 'opencode' }[agent];
  const view = vm.toView(vm.reduceAll(shaped.history(engine, { rows }), vm.reduce(vm.initialState(), { type: 'ui.agent', engine }), Date.now()));
  const t0 = Date.now();
  const sent = await t.call(`${CHAT} return api.test.postTo(arg.id, { type: 'reset', items: arg.items });`, { id: o.id, items: view.items }).catch((e) => String(e));
  let last = -1, since = Date.now();
  const got = await t.until(async () => {
    const n = await o.f.evaluate(() => [...document.getElementById('log').children].reduce((k, e) => k + (e.classList.contains('log-block') ? e.childElementCount : 1), 0)).catch(() => 0);
    if (n !== last) { last = n; since = Date.now(); }
    return n >= Math.min(rows, 40) / 2 && Date.now() - since >= DRAWN_MS ? n : null;
  }, 300000, 500);
  const ok = t.check(sent === true && !!got, `typing-lag-long, ${agent}: the page draws the conversation of ${rows} rows (${view.items.length} items)`, { sent, rows: got || last });
  if (!ok) return null;
  const dom = await o.f.evaluate(() => {
    const l = document.getElementById('log');
    l.scrollTop = l.scrollHeight;
    const kids = [...l.children];
    const blocks = kids.filter((e) => e.classList.contains('log-block'));
    return { rows: kids.length - blocks.length + blocks.reduce((k, b) => k + b.childElementCount, 0), children: kids.length, blocks: blocks.length,
      elements: l.getElementsByTagName('*').length, skipped: kids.filter((e) => getComputedStyle(e).contentVisibility === 'auto').length };
  }).catch(() => null);
  await t.sleep(1000);
  return { items: view.items.length, ms: Date.now() - t0 - DRAWN_MS, ...(dom || {}) };
}

/* Empties the box of page `f`, types LONG_KEYS, then presses Shift+Enter and Backspace LONG_GROW times each, PACED ms
   between keys. `landed` is whether the box ends up holding the letters. */
async function pacedKeys(t, f) {
  const { page, sleep } = t;
  await clearBox(t, f);
  await f.evaluate(startLag);
  for (const ch of LONG_KEYS) { await page.keyboard.type(ch); await sleep(PACED); }
  for (let i = 0; i < LONG_GROW; i++) {
    await page.keyboard.press('Shift+Enter');
    await sleep(PACED);
    await page.keyboard.press('Backspace');
    await sleep(PACED);
  }
  await sleep(600);
  const rec = await f.evaluate(stopLag).catch(() => null);
  const box = await f.evaluate(boxState).catch(() => null);
  const keys = (rec && rec.keys) || [];
  const of = (want) => stats(keys.filter(want).map((k) => k.done - k.kd));
  return { letter: of((k) => k.key.length === 1), enter: of((k) => k.key === 'Enter'), backspace: of((k) => k.key === 'Backspace'),
    landed: !!box && box.text.trim() === LONG_KEYS };
}

/* Runs in a page. Appends a hidden row with 120px of content to the end of the log, scrolled to its top so the row is
   out of sight, then shows it. Returns whether the row was marked drawn while hidden and after it showed, whether it
   is skipped (content-visibility: auto), and its heights. The row is removed and the scroll position put back. */
async function hiddenRow() {
  const log = document.getElementById('log');
  const frames = (n) => new Promise((done) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : done()); f(); });
  const top = log.scrollTop;
  log.scrollTop = 0;
  const row = document.createElement('div');
  row.className = 'typing-lag-hidden-row';
  const words = document.createElement('div');
  words.style.height = '120px';
  row.append(words);
  row.hidden = true;
  log.append(row);
  await frames(4);
  const whileHidden = row.hasAttribute('data-drawn');
  row.hidden = false;
  await frames(4);
  const shown = row.hasAttribute('data-drawn');
  const skipped = getComputedStyle(row).contentVisibility === 'auto';
  const outOfSight = row.getBoundingClientRect().height;
  row.scrollIntoView({ block: 'center' });
  await frames(4);
  const inSight = row.getBoundingClientRect().height;
  row.remove();
  log.scrollTop = top;
  return { whileHidden, shown, skipped, outOfSight, inSight };
}

/* Step `step`, one of LONG_STEPS, on its page. t: { page, call, check, until, sleep, frameWith, out } */
async function runLong(t, step) {
  const { page, call, check, out } = t;
  const agent = LONG_STEPS[step];
  if (!agent) throw new Error(`typing-lag-long: no such step ${JSON.stringify(step)}: it takes ${Object.keys(LONG_STEPS).join(', ')}`);
  /* lib/jump-watch.js install() sets page.__jwUntil ahead of now while it is putting its watch into every page. */
  if (!check(!(page.__jwUntil > Date.now()), `${step}: lib/jump-watch.js is not putting a frame watch into the pages this step opens (it is when a step that adds one ran just before in this window; run the typing-lag-long steps on their own)`, { until: page.__jwUntil || null })) return;
  await call('await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  /* The steps of one run share the file: a step keeps the pages of those before it. */
  const file = path.join(out, 'typing-lag', 'typing-lag-long.json');
  let all = null;
  try { all = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { /* the first of them */ }
  if (!all || typeof all.pages !== 'object' || !all.pages) all = { pages: {} };
  all = { ...all, sizes: LONG_SIZES, judged: LONG_JUDGED, keys: LONG_KEYS.length, grow: LONG_GROW, paced: PACED, limits: LONG_LIMITS, platform: `${process.platform} ${process.arch}`, cpus: os.cpus().length,
    steps: { ...(all.steps || {}), [step]: agent } };
  const o = await open(t, agent);
  if (!o) { keep(out, 'typing-lag-long', all); return; }
  all.pages[agent] = {};
  try {
    for (const rows of LONG_SIZES) {
      const log = await shapedLog(t, o, agent, rows);
      if (!log) continue;
      await o.f.evaluate(markBox);
      const k = await pacedKeys(t, o.f);
      all.pages[agent][rows] = { log, ...k };
      console.log(`  note  typing-lag-long: ${agent}, ${rows} rows (${log.rows} rows of the log in ${log.children} children, ${log.blocks} of them blocks, ${log.elements} elements, ${log.skipped} children skipped while out of sight, drawn in ${log.ms} ms): a letter median ${k.letter.median} p95 ${k.letter.p95}; Shift+Enter median ${k.enter.median} p95 ${k.enter.p95}; Backspace median ${k.backspace.median} p95 ${k.backspace.p95} ms`);
      check(k.landed && k.letter.n === LONG_KEYS.length && k.enter.n === LONG_GROW && k.backspace.n === LONG_GROW, `typing-lag-long, ${agent}, ${rows} rows: every key went into the box, and the box holds the letters at the end`,
        { landed: k.landed, letters: k.letter.n, enter: k.enter.n, backspace: k.backspace.n });
      if (rows === LONG_SIZES[1]) {
        /* A row that comes hidden is skipped only once it has been drawn, at its own height (chat.js data-drawn). */
        const h = await o.f.evaluate(hiddenRow).catch((e) => ({ error: String(e) }));
        all.pages[agent].hiddenRow = h;
        check(!h.error && !h.whileHidden && h.shown && h.skipped && Math.abs(h.outOfSight - 120) < 1 && Math.abs(h.inSight - 120) < 1,
          `typing-lag-long, ${agent}: a row that comes hidden is marked drawn only once it shows; out of sight and skipped, it keeps its own height (120px) rather than that of a row never drawn`, h);
        await o.f.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; }).catch(() => {});
        await t.sleep(500);
      }
      if (rows === LONG_JUDGED) {
        const over = overLong(k, agent);
        const lim = LONG_LIMITS[agent];
        check(!over.length, `typing-lag-long, ${agent}: on a conversation of ${rows} rows each kind of key stays within its ceilings (median / 95th percentile: a letter ${lim.letter.join(' / ')} ms, Shift+Enter ${lim.enter.join(' / ')} ms, Backspace ${lim.backspace.join(' / ')} ms)`, over);
      }
    }
  } finally {
    await o.close();
    await t.sleep(500);
  }
  keep(out, 'typing-lag-long', all);
}

/* Step typing-lag. t: { page, call, check, shot, until, sleep, frameWith, folder, root, out } */
async function runOwn(t) {
  const { call, check, shot, sleep, out } = t;
  const dir = path.join(out, 'typing-lag');
  await call('await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  const all = { typed: TYPED.length, delay: DELAY, long: LONG.length, listed: LISTED, listEvery: LIST_EVERY, planEvery: PLAN_EVERY, limits: LIMITS, platform: `${process.platform} ${process.arch}`, cpus: os.cpus().length, pages: {} };
  for (const agent of ['Codex', 'Claude Code', 'OpenCode']) {
    const o = await open(t, agent);
    if (!o) continue;
    try {
      if (!(await longLog(t, o, agent))) continue;
      const r = await cases(t, o.f, agent, CASES, { id: o.id, dir, grow: true });
      check(!!r.grow && r.grow.grew === 2 * GROW && r.grow.text, `typing-lag, ${agent}: each Shift+Enter makes the bottom bar higher and each Backspace takes it back, and the box holds "${GROW_WORD}" after`,
        r.grow && { keys: r.grow.keys, grew: r.grow.grew, heights: r.grow.heights, text: r.grow.text });
      /* The grow case again with a request's card open over the message box, where the box stays. */
      if (agent !== 'Codex' && await longLog(t, o, agent, { request: true })) {
        const card = await t.until(async () => { const x = await o.f.evaluate(openCard).catch(() => null); return x && x.open ? x : null; }, 15000, 200);
        if (check(!!card, `typing-lag, ${agent}: the request's card stands open at the log's end`, card)) {
          const q = await cases(t, o.f, `${agent} with a request open`, [], { id: o.id, dir, grow: true });
          r.open = q.grow;
          r.openCard = card;
          if (q.room) r.openRoom = q.room;
          check(!!r.open && r.open.grew === 2 * GROW && r.open.text, `typing-lag, ${agent}: with the request open, each Shift+Enter makes the bottom bar higher and each Backspace takes it back`,
            r.open && { keys: r.open.keys, grew: r.open.grew, heights: r.open.heights, text: r.open.text });
        }
      }
      all.pages[agent] = lean(r);
      const landed = CASES.filter((c) => r[c] && r[c].keys >= TYPED.length && r[c].landed);
      check(landed.length === CASES.length, `typing-lag, ${agent}: in each case every key typed reaches the box, which ends up holding the words`,
        CASES.map((c) => ({ case: c, keys: r[c] && r[c].keys, landed: r[c] && r[c].landed })));
      const over = overLimits(r, LIMITS, agent);
      check(!over.length, `typing-lag, ${agent}: each key is drawn within the ceilings (short draft median ${LIMITS.shortMedian} ms, 95th percentile ${LIMITS.shortP95} ms; the page's input listeners ${LIMITS.inputMedian} ms a key; a long draft and the host's posts at most ${LIMITS.longTimes} times slower; a key that makes the box a line higher or lower ${LIMITS.growMedian[agent]} ms, median${agent === 'Codex' ? '' : ', with no request open and with one'})`, over);
      await o.f.evaluate((w) => { const b = document.getElementById('input'); if (b) { b.value = w; b.dispatchEvent(new Event('input')); } }, TYPED).catch(() => {});
      await sleep(400);
      if (agent === 'Codex') await shot('typing-lag-01-codex', { features: ['typing-lag'], part: EDITOR,
        expect: 'A Codex chat tab with the first message "Hold steady, first" and its reply; over the message box the plan bar with its bubbles and the supervisor label "Steward"; the box holds "the quick brown fox jumps over the lazy dog and then runs back home the quick brown fox ..." on one or two lines.' });
      else if (agent === 'Claude Code') await shot('typing-lag-02-claude', { features: ['typing-lag'], part: EDITOR,
        expect: 'A new Claude Code chat tab; over the message box the plan bar with its bubbles and the supervisor label "Steward"; the box holds "the quick brown fox jumps over the lazy dog and then runs back home the quick brown fox ..." on one or two lines.' });
      else await shot('typing-lag-03-opencode', { features: ['typing-lag'], part: EDITOR,
        expect: 'A new OpenCode chat tab; over the message box the plan bar with its bubbles and the supervisor label "Steward"; the box holds "the quick brown fox jumps over the lazy dog and then runs back home the quick brown fox ..." on one or two lines.' });
      await o.f.evaluate(() => { const b = document.getElementById('input'); if (b) { b.value = ''; b.dispatchEvent(new Event('input')); } }).catch(() => {});
    } finally {
      await stopPush(t);
      await o.close();
      await sleep(500);
    }
  }
  keep(out, 'typing-lag', all);
}

/* Step typing-lag-official, run on what lib/cc-compare.js prepared. t: { page, call, check, shot, out, prepared } */
async function runOfficial(t) {
  const cc = require('./cc-compare');
  const I = cc.internals;
  const { call, check, out, prepared: prep } = t;
  const { until, sleep } = require('./window');
  if (!prep) { console.log('  note  typing-lag-official is taken only when AGENT_TOWER_CHAT_UI_STEPS names it, since it installs Claude Code\'s extension'); return; }
  const tt = { ...t, until, sleep };
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const installed = await call('const e = vscode.extensions.getExtension("anthropic.claude-code"); return e ? e.packageJSON.version : "";').catch(() => '');
  if (!check(!!installed, 'typing-lag-official: Claude Code\'s own extension is installed beside Agent Tower', installed)) return;
  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;').catch(() => undefined);
  await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN],
    env: { CLAUDE_STAND_IN_LOG: prep.logs.tower, T7_BG_GATES: prep.gates.tower, CLAUDE_STAND_IN_PROFILE: 'claude-midturn' } }]);
  const dir = path.join(out, 'typing-lag');
  const all = { official: installed, typed: TYPED.length, delay: DELAY, long: LONG.length, platform: `${process.platform} ${process.arch}`, cpus: os.cpus().length, states: {} };
  const place = I.PLACES.mid;
  try {
    for (const state of OFFICIAL_STATES) {
      all.states[state] = {};
      for (const side of ['official', 'tower']) {
        await I.layout(tt, place);
        const o = await I.open(tt, prep, side, place, state);
        if (!check(!!o.frame && !o.why, `typing-lag-official: ${side === 'official' ? 'Claude Code\'s panel' : 'Agent Tower\'s page'} opens the ${state} conversation`, o.why || '')) continue;
        const width = await I.fit(tt, place, o.frame);
        const who = `${side === 'official' ? 'Claude Code panel' : 'Agent Tower Claude'} ${state}`;
        const id = side === 'tower' ? await o.frame.evaluate(() => document.body.dataset.conversation || '').catch(() => '') : '';
        const r = await cases(tt, o.frame, who, side === 'tower' ? CASES : ['short', 'long'], { id, dir, grow: state === 'long' });
        all.states[state][side] = { width, ...lean(r) };
        const names = Object.keys(r).filter((c) => CASES.includes(c));
        /* On Linux and macOS, Claude Code's panel, opened on the long conversation, sometimes drops the first key typed
           into its emptied box (the input event comes but the letter does not stay), so only the rest of the keys are
           timed. */
        const rest = (c) => side === 'official' && !r[c].landed && `${r[c].head || ''}`.startsWith(TYPED.slice(1, 40));
        for (const c of names.filter(rest)) console.log(`  note  typing-lag-official: ${who} ${c}: the box holds the words but their first letter, ${r[c].length} characters`);
        check(names.length && names.every((c) => r[c].keys >= TYPED.length && (r[c].landed || rest(c))), `typing-lag-official, ${who}: in each case every key typed reaches the box, which ends up holding the words${side === 'official' ? ' (on Claude Code\'s panel, every key but a first one the panel drops)' : ''}`,
          names.map((c) => ({ case: c, keys: r[c].keys, landed: r[c].landed, head: r[c].head })));
        await stopPush(tt);
      }
    }
  } finally {
    await stopPush(tt);
    await setting('agentTower.chat.claude.channels', was === undefined ? null : was).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  }
  keep(out, 'typing-lag-official', all);
  await t.shot('typing-lag-official-last', { features: ['typing-lag'], part: EDITOR,
    expect: 'The editor area after the last page closed: no editor open, and the rest of the window as the step found it.' });
}

/* run() takes step typing-lag, or typing-lag-official when `official` is set, or the typing-lag-long step that `long`
   names (LONG_STEPS); one run() so that lib/step-guard.js guards them all. */
const run = (t) => (t && t.official ? runOfficial(t) : t && t.long ? runLong(t, t.long) : runOwn(t));

/* startLag, stopLag, markBox, boxState, clearBox and longLog are also what the long run's typing probe uses
   (test/longhaul/probes.js). */
module.exports = { run, stats, summarize, topOf, overLimits, overLong, grownKeys, traceLayouts, roomCosts, withRequest, openPage: open, startLag, stopLag, markBox,
  boxState, clearBox, longLog, LIMITS, LONG_LIMITS, LONG_SIZES, LONG_STEPS, LONG_JUDGED, LONG_KEYS, LONG_GROW, PACED, TYPED, LONG, CASES, GROW };
