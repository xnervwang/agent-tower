// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rows of the log out of sight are skipped (media/chat.css, content-visibility: auto on #log's children once
 * chat.js has marked them drawn, a frame after each was first laid out at a height of its own and only while it still
 * has that height, so that each keeps the height it was last drawn at), so that
 * a key typed in the message box lays out and paints the rows in sight alone however long the conversation is: without
 * it, on a conversation of ten thousand rows each key that makes the bottom bar a line higher or lower lays every row
 * out again. Left out are what sticks to an edge of the log or stands over its end, which a skipped row could not keep
 * in place, your messages, whose buttons stand 10px over the message (chat.css .user-actions) and would be cut, the
 * row under the pointer or with the focus in it, and every row with a screen reader on, as in Claude Code's panel. A
 * skippable row clips what it holds to its own box and
 * stacks it under the rows after it, so the menus a row opens are put on the page's body, outside the row.
 * The window step typing-lag times the keys on a long conversation.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const CHAT_CSS = fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const CHAT_JS = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');

/* Each rule of `css` (no at-rules inside it) as { selector, decls: Map }. */
function rules(css) {
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(css))) {
    const decls = new Map();
    for (const d of m[2].split(';')) {
      const i = d.indexOf(':');
      if (i > 0) decls.set(d.slice(0, i).trim(), d.slice(i + 1).trim());
    }
    out.push({ selector: m[1].trim().replace(/\s+/g, ' '), decls });
  }
  return out;
}

const SKIP = 'body:not(.vscode-using-screen-reader) #log > [data-drawn]:not(';

test('the log\'s rows out of sight are skipped once drawn, keeping the height they were last drawn at', () => {
  const all = rules(CHAT_CSS);
  const found = all.filter((r) => r.selector.startsWith(SKIP));
  assert.equal(found.length, 1, 'one rule skips the log\'s rows');
  assert.equal(found[0].decls.get('content-visibility'), 'auto');
  /* The height is recorded on every row, drawn or not, so that a row marked drawn has one when it is first skipped. */
  const sized = all.filter((r) => r.selector === '#log > *' && r.decls.has('contain-intrinsic-block-size'));
  assert.equal(sized.length, 1, 'every row of the log records its height');
  assert.match(sized[0].decls.get('contain-intrinsic-block-size'), /^auto \d+px$/);
  assert.ok(!all.some((r) => /#log/.test(r.selector) && r.decls.has('contain-intrinsic-size')), 'only the block size is held: a row\'s width stays the log\'s');
});

/* The part of chat.js that marks the log's rows drawn, run with stand-ins of the observers and of the frames: `rows`
   are { h } (the height the row is laid out at); `frame()` runs the frame callbacks waiting; `size(row)` reports the
   row's height to the size observer as the browser does after a layout. */
function marker(rows) {
  const at = CHAT_JS.indexOf('  /* Each row of the log is marked data-drawn');
  const end = CHAT_JS.indexOf('    take(log.children);\n  }\n', at);
  assert.ok(at > 0 && end > at, 'the marking in chat.js');
  const body = CHAT_JS.slice(at, end + '    take(log.children);\n  }\n'.length);
  const el = (h) => ({ nodeType: 1, h, isConnected: true, attrs: {}, hasAttribute(k) { return k in this.attrs; }, setAttribute(k, v) { this.attrs[k] = v; },
    getBoundingClientRect() { return { height: this.h }; } });
  const log = { children: rows.map((r) => el(r.h)) };
  let frames = [], mo = null, ro = null;
  const watched = new Set();
  class MO { constructor(fn) { this.fn = fn; mo = this; } observe() {} }
  class RO { constructor(fn) { this.fn = fn; ro = this; } observe(e) { watched.add(e); } unobserve(e) { watched.delete(e); } }
  // eslint-disable-next-line no-new-func
  new Function('log', 'MutationObserver', 'ResizeObserver', 'requestAnimationFrame', body)(log, MO, RO, (fn) => { frames.push(fn); return frames.length; });
  return {
    log, watched, el,
    size: (...es) => ro.fn(es.map((e) => ({ target: e, borderBoxSize: [{ blockSize: e.h }], contentRect: { height: e.h } }))),
    add: (e) => { log.children.push(e); mo.fn([{ addedNodes: [e], removedNodes: [] }]); },
    remove: (e) => { e.isConnected = false; mo.fn([{ addedNodes: [], removedNodes: [e] }]); },
    frame: () => { const f = frames; frames = []; for (const fn of f) fn(); },
  };
}

test('chat.js marks a row drawn a frame after it is first laid out at a height of its own, and a hidden row only once it shows', () => {
  const m = marker([{ h: 40 }, { h: 0 }]);
  const [shown, hidden] = m.log.children;
  assert.ok(m.watched.has(shown) && m.watched.has(hidden), 'every row is watched for its size');
  m.size(shown, hidden);
  assert.ok(!('data-drawn' in shown.attrs), 'not in the frame it is laid out in');
  m.frame();
  assert.ok('data-drawn' in shown.attrs, 'the frame after');
  assert.ok(!m.watched.has(shown), 'and no longer watched');
  assert.ok(!('data-drawn' in hidden.attrs) && m.watched.has(hidden), 'a row with no height is not marked and still watched');
  hidden.h = 120;
  m.size(hidden);
  m.frame();
  assert.ok('data-drawn' in hidden.attrs, 'marked once it shows');
  const late = m.el(0);
  m.add(late);
  assert.ok(m.watched.has(late), 'a row that comes later is watched');
  m.remove(late);
  assert.ok(!m.watched.has(late), 'and no longer once it is gone');
  const back = m.el(30);
  back.attrs['data-drawn'] = '';
  m.add(back);
  assert.ok(!m.watched.has(back), 'a row put back that was drawn before keeps its mark');
});

/* The frame a row is marked in lays it out at the height the browser last recorded for it until the browser finds it in
   sight, later in that frame: a row marked after it grew would be laid out short in that frame, and a log following its
   end would be scrolled to an end short of it, as when a running command's box shows sixteen lines in its card before
   the frame that marks the card. */
test('a row that grows after its height was reported and before the frame that would mark it is marked only once its new height is', () => {
  const m = marker([{ h: 66 }]);
  const [row] = m.log.children;
  m.size(row);
  row.h = 282;
  m.frame();
  assert.ok(!('data-drawn' in row.attrs), 'not marked at the height reported before it grew');
  assert.ok(m.watched.has(row), 'and still watched');
  m.size(row);
  m.frame();
  assert.ok('data-drawn' in row.attrs, 'marked the frame after its new height is reported');
  assert.ok(!m.watched.has(row), 'and no longer watched');
  const late = m.el(40);
  m.add(late);
  m.size(late);
  late.h = 0;
  m.frame();
  assert.ok(!('data-drawn' in late.attrs) && m.watched.has(late), 'a row hidden since its height was reported waits until it shows again');
  m.size(late);
  late.h = 50;
  m.size(late);
  m.frame();
  assert.ok('data-drawn' in late.attrs, 'and is marked a frame after it does');
});

/* What the rule that skips the log's rows leaves out: the selectors of every :not() on the row, as a list. */
function leftOut() {
  const r = rules(CHAT_CSS).find((x) => x.selector.startsWith(SKIP));
  assert.ok(r, 'the rule that skips the log\'s rows');
  const rest = r.selector.slice(SKIP.length - ':not('.length);
  const out = [];
  let at = 0;
  while (rest.startsWith(':not(', at)) {
    let depth = 0, end = at + ':not'.length;
    for (; end < rest.length; end++) {
      if (rest[end] === '(') depth++;
      else if (rest[end] === ')' && --depth === 0) break;
    }
    assert.ok(end < rest.length, `${r.selector} closes each :not()`);
    out.push(...rest.slice(at + ':not('.length, end).split(/,\s*(?![^()]*\))/).map((s) => s.trim()));
    at = end + 1;
  }
  assert.equal(at, rest.length, `${r.selector} has nothing after the row but :not()`);
  return out;
}

test('your messages, whose buttons stand over their top edge, and what sticks to an edge of the log or stands over its end are not skipped', () => {
  const left = leftOut();
  for (const s of ['.msg.user', '#status', '#queued', '.cc-perch', '.next-notice', '.permission:not(.settled)', '.question:not(.settled)']) {
    assert.ok(left.includes(s), `${s} is left out`);
  }
});

/* A tip over a row, a button's hover fill or a focus ring at a row's edge, all shown only while the pointer is on the
   row or the focus is in it, reach past the row's box, which a skipped row clips them to, whatever the agent's page.
   The row under the pointer and the row with the focus are in sight anyway, or are laid out for the focus. */
test('the row under the pointer and the row with the focus are not skipped, so what they show past their box is not clipped', () => {
  const left = leftOut();
  assert.ok(left.includes(':hover'), 'the row under the pointer is left out');
  assert.ok(left.includes(':focus-within'), 'the row with the focus in it is left out');
});

test('no rule turns content-visibility on for the log or anything over it', () => {
  for (const r of rules(CHAT_CSS)) {
    if (!r.decls.has('content-visibility') || r.selector.startsWith(SKIP)) continue;
    assert.doesNotMatch(r.selector, /(^|[\s>,])(#log|#middle|body|html)(?=$|[\s,:.[])(?!\s*>)/, `${r.selector} sets content-visibility`);
  }
});

test('the buttons over your message stand over its top edge, which is why your messages are not skipped', () => {
  const r = rules(CHAT_CSS).find((x) => x.selector === '.user-actions');
  assert.ok(r && /^-/.test(r.decls.get('top') || ''), '.user-actions stands over the message');
});

test('the menus a row opens are put on the page\'s body, outside the row', () => {
  for (const v of ['copyMenu', 'msgMenu', 'queueMenu']) {
    assert.match(CHAT_JS, new RegExp(`document\\.body\\.append\\(${v}\\)`), `${v} goes on the body`);
  }
});
