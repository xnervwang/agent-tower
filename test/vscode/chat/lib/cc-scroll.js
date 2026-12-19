// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a Claude Code conversation's log is scrolled to, on Claude Code's own panel and on Agent Tower's Claude Code
 * page, for the comparisons of lib/cc-compare.js and lib/cc-probe.js. The log is moved by its own scroll position
 * alone: scrollIntoView() would scroll every box the words sit in as well, such as a folded message's box on Agent
 * Tower's page; the box then shows the middle of the message with its first line cut off, a state the user's own
 * scrolling never leaves.
 *
 *   toText(t, frame, words, { start })  scrolls the log until its own text holds `words` (wheeled up and then down,
 *                                       for a page that draws only some of its rows), then puts that text in the
 *                                       middle of the log by the log's scroll position, again until it is in view
 *                                       (a page that draws older rows as the log nears its top pushes the text down); with
 *                                       `start`, puts the log at its start once the text is drawn. Resolves to whether
 *                                       the text was found.
 *   toRest(frame, at)                   scrolls the log to its end ('end') or its start ('start'), again until it
 *                                       stays there (a page can draw more rows once it is there). Resolves to where()
 *                                       of it.
 *   where(frame, { at, words })         where the log is: its scroll position (`top`, `max`, `from` the start and
 *                                       `left` to the end, in pixels), and with `words` whether the words are in
 *                                       view and how far the boxes between their element and the log are scrolled
 *                                       inside (`inner`); `ok` when it is where `at` says: at its end, at its start, or
 *                                       ('mark') with the words in view and no box between scrolled; when it is
 *                                       not, `why`: each box from the words' element up to the log (its tag, class,
 *                                       position, overflow, box and scroll) and the log's box.
 *   lastPlaced()                        what the last toText() call did when it placed the text: each time, where it
 *                                       meant to put the log and where the log was right after.
 *
 * The log is Agent Tower's #log, or on Claude Code's panel its tallest scroller. The words are looked for in the log's
 * own text: not in Agent Tower's copy of a pinned message (#pinned), its list of your messages (#outline) or its column
 * of jump buttons (#rail). The words' position is that of their own characters (a range of the text, not the whole
 * element they are in). On Claude Code's panel a message sticks to the top of its turn (position: sticky), so the words
 * of a stuck message are where the message would be unstuck (its sticky boxes taken as relative for that read, so that
 * the boxes positioned inside them stay where they are): that is where the log is scrolled to. Words a box around them
 * cuts off (the part of a folded message under its Show more) are not drawn: the box that cuts them off is what is put
 * in the middle and looked for in view.
 */
const cx = require('./cx-compare');
const { until } = require('./window');

/* How many pixels from the end or the start the log may be and still count as there. */
const NEAR = 3;

/* In the page: `arg.op` of the log ('find', 'place', 'rest' or 'where'). */
function inPage(arg) {
  const SKIP = '#pinned, #outline, #rail, [data-cc-skip]';
  const overflows = (e) => /(auto|scroll|overlay)/.test(getComputedStyle(e).overflowY) && e.clientHeight >= 120 && e.clientWidth >= 150;
  const logOf = () => {
    const own = document.querySelector('body[data-agent] #log');
    if (own) return own;
    const all = [...document.querySelectorAll('div, main, section, ol, ul')].filter(overflows);
    const scrolling = all.filter((e) => e.scrollHeight > e.clientHeight + 4);
    const pick = (list) => list.sort((a, b) => (b.clientHeight - a.clientHeight) || (b.scrollHeight - a.scrollHeight))[0] || null;
    return pick(scrolling) || pick(all);
  };
  const log = logOf();
  if (!log) return { log: false, ok: arg.op === 'where' && !arg.words };
  const pos = () => {
    const max = Math.max(0, log.scrollHeight - log.clientHeight);
    const reverse = /reverse/.test(getComputedStyle(log).flexDirection);
    const from = reverse ? log.scrollTop + max : log.scrollTop;
    return { top: Math.round(log.scrollTop), height: log.scrollHeight, view: log.clientHeight, max: Math.round(max), from: Math.round(from), left: Math.round(max - from), reverse };
  };
  /* The text of the log that shows the words, { el, node, at, stuck }: preferably one that is not stuck in place. */
  const hitOf = (want) => {
    let stuck = null;
    const w = document.createTreeWalker(log, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const at = n.nodeValue.indexOf(want);
      if (at < 0) continue;
      const el = n.parentElement;
      if (!el || !el.getClientRects().length || el.closest(SKIP)) continue;
      let sticks = false;
      for (let e = el; e && e !== log; e = e.parentElement) { const p = getComputedStyle(e).position; if (p === 'sticky' || p === 'fixed') { sticks = true; break; } }
      if (!sticks) return { el, node: n, at, stuck: false };
      if (!stuck) stuck = { el, node: n, at, stuck: true };
    }
    return stuck;
  };
  /* The box around the characters of the words themselves. */
  const wordsRect = (h) => {
    const r = document.createRange();
    r.setStart(h.node, h.at);
    r.setEnd(h.node, Math.min(h.node.length, h.at + arg.words.length));
    const rs = [...r.getClientRects()].filter((x) => x.width > 0 || x.height > 0);
    if (!rs.length) return r.getBoundingClientRect();
    const top = Math.min(...rs.map((x) => x.top)), bottom = Math.max(...rs.map((x) => x.bottom));
    const left = Math.min(...rs.map((x) => x.left)), right = Math.max(...rs.map((x) => x.right));
    return { top, bottom, left, right, height: bottom - top, width: right - left };
  };
  /* What `fn` reads with every sticky box around `el` unstuck: taken as relative with no offset, which leaves it where
     it would be and keeps the boxes positioned inside it where they are; read and put back in the same task, so that
     the page never draws it unstuck. */
  const unstuck = (el, fn) => {
    const undo = [];
    for (let e = el; e && e !== log; e = e.parentElement) {
      if (getComputedStyle(e).position !== 'sticky') continue;
      undo.push([e, ['position', 'top', 'bottom'].map((k) => [k, e.style.getPropertyValue(k), e.style.getPropertyPriority(k)])]);
      e.style.setProperty('position', 'relative', 'important');
      e.style.setProperty('top', 'auto', 'important');
      e.style.setProperty('bottom', 'auto', 'important');
    }
    try { return fn(); } finally {
      for (const [e, kept] of undo.reverse()) for (const [k, v, p] of kept) { if (v) e.style.setProperty(k, v, p); else e.style.removeProperty(k); }
    }
  };
  /* What is put in view for the words: their own characters, or, when a box around them hides them completely (a box
     that clips what overflows it, such as a folded message's), the nearest such box, measured by its own rectangle.
     { rect(), cut } */
  const anchorOf = (h) => {
    const r = wordsRect(h);
    for (let e = h.el; e && e !== log; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.overflowY === 'visible' && cs.overflowX === 'visible') continue;
      const b = e.getBoundingClientRect();
      if (r.top >= b.bottom - 2 || r.bottom <= b.top + 2) return { rect: () => e.getBoundingClientRect(), cut: true };
    }
    return { rect: () => wordsRect(h), cut: false };
  };
  /* How far the boxes between an element and the log are scrolled inside. */
  const innerOf = (el) => { let n = 0; for (let e = el.parentElement; e && e !== log; e = e.parentElement) n = Math.max(n, e.scrollTop); return Math.round(n); };
  const to = (top) => log.scrollTo({ top, behavior: 'instant' });
  const startTop = () => (pos().reverse ? -log.scrollHeight : 0);
  const endTop = () => (pos().reverse ? 0 : log.scrollHeight);
  if (arg.op === 'rest') { to(arg.at === 'start' ? startTop() : endTop()); return { log: true, ...pos() }; }
  const hit = arg.words ? hitOf(arg.words) : null;
  if (arg.op === 'find') {
    for (const e of document.querySelectorAll('[data-cc-log]')) if (e !== log) e.removeAttribute('data-cc-log');
    log.setAttribute('data-cc-log', '');
    return { log: true, hit: !!hit, stuck: !!hit && hit.stuck, height: log.scrollHeight, top: log.scrollTop };
  }
  if (arg.op === 'place') {
    if (!hit) return { log: true, hit: false };
    if (arg.start) to(startTop());
    else {
      const anchor = anchorOf(hit);
      const r = unstuck(hit.el, anchor.rect), lr = log.getBoundingClientRect();
      const off = r.height >= log.clientHeight - 16 ? r.top - lr.top - 8 : r.top - lr.top - (log.clientHeight - r.height) / 2;
      const target = Math.round(log.scrollTop + off);
      to(log.scrollTop + off);
      return { log: true, hit: true, target, rect: [Math.round(r.top - lr.top), Math.round(r.height)], ...pos() };
    }
    return { log: true, hit: true, ...pos() };
  }
  /* where */
  const p = pos();
  const out = { log: true, at: arg.at || '', ...p };
  if (arg.words) {
    out.found = !!hit;
    if (hit) {
      const anchor = anchorOf(hit);
      const r = anchor.rect(), lr = log.getBoundingClientRect();
      out.cut = anchor.cut;
      out.seen = r.height >= lr.height - 2 ? r.bottom > lr.top + 4 && r.top < lr.bottom - 4 : r.top >= lr.top - 1 && r.bottom <= lr.bottom + 1;
      out.stuck = hit.stuck;
      out.inner = innerOf(hit.el);
    }
  }
  const near = arg.near;
  out.ok = arg.at === 'end' ? p.left <= near : arg.at === 'start' ? p.from <= near && (!arg.words || (!!out.seen && out.inner === 0))
    : arg.at === 'mark' ? !!out.seen && out.inner === 0 : true;
  if (!out.ok && hit) {
    const lr = log.getBoundingClientRect();
    const chain = [];
    for (let e = hit.el; e && e !== log && chain.length < 14; e = e.parentElement) {
      const cs = getComputedStyle(e), b = e.getBoundingClientRect();
      chain.push([e.tagName.toLowerCase(), String(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className || '').slice(0, 40), cs.position, `${cs.overflowX}/${cs.overflowY}`,
        Math.round(b.top - lr.top), Math.round(b.height), Math.round(e.scrollTop), e.scrollHeight]);
    }
    out.why = { log: [String(log.className || log.id).slice(0, 40), Math.round(lr.top), Math.round(lr.height)], chain };
  }
  return out;
}

const run = (frame, arg) => frame.evaluate(inPage, { near: NEAR, ...arg }).catch((e) => ({ log: false, error: e.message }));

/* Reads where the log is (inPage() 'where'). */
const where = (frame, { at = '', words = '' } = {}) => run(frame, { op: 'where', at, words });

/* Scrolls the log to its end or its start until it stays there; resolves to where() of the log. */
async function toRest(frame, at) {
  let now = null;
  for (let i = 0; i < 8; i++) {
    await run(frame, { op: 'rest', at });
    await cx.settled(frame, 4000);
    now = await where(frame, { at });
    if (!now.log || now.ok) return now;
  }
  return now;
}

/* What the last toText() call did when it placed the text, to explain a picture taken in the wrong place. */
let placed = [];
const lastPlaced = () => placed;

/* Scrolls the log until its own text holds `words`, then puts that text in its middle (or, with `start`, puts the log
   at its start), by the log's scroll position alone. Resolves to whether the text was found. */
async function toText(t, frame, words, { start = false } = {}) {
  placed = [];
  const find = () => run(frame, { op: 'find', words });
  let at = await find();
  if (!at.log) return false;
  if (!at.hit) {
    /* Scroll with the mouse wheel over the log, as a user would; the log's box is in window pixels. */
    const b = await frame.$('[data-cc-log]').then((h) => h && h.boundingBox()).catch(() => null);
    if (!b) return false;
    await t.page.mouse.move(b.x + b.width / 2, b.y + Math.min(b.height / 2, 200));
    const step = Math.max(200, Math.round(b.height * 0.7));
    /* Up, until the text is drawn or the log stops moving and growing. */
    for (let i = 0; !at.hit && i < 200; i++) {
      const before = at;
      await t.page.mouse.wheel(0, -step * 3);
      at = await until(async () => { const now = await find(); return now.hit || now.height !== before.height || now.top !== before.top ? now : null; }, 2000, 150) || await find();
      if (!at.hit && at.height === before.height && at.top === before.top) break;
    }
    /* Down, from the top. */
    for (let i = 0; !at.hit && i < 400; i++) {
      const before = at;
      await t.page.mouse.wheel(0, step);
      at = await until(async () => { const now = await find(); return now.hit || now.top !== before.top ? now : null; }, 2000, 150) || await find();
      if (!at.hit && at.top === before.top) break;
    }
    if (!at.hit) return false;
  }
  /* Puts the text in place, and again until the page, after drawing what the move brought into view, still shows it. */
  for (let i = 0; i < 10; i++) {
    const p = await run(frame, { op: 'place', words, start });
    if (!p.hit) return false;
    placed.push({ target: p.target, rect: p.rect, top: p.top, max: p.max });
    await cx.settled(frame, i ? 3000 : 5000);
    const w = await where(frame, { at: start ? 'start' : 'mark', words });
    placed[placed.length - 1].settled = w.top;
    if (w.ok) break;
  }
  return true;
}

module.exports = { toText, toRest, where, lastPlaced, inPage, NEAR };
