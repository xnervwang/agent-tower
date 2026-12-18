// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code reply's time line under its words where the column is too narrow for it (media/claude-time-line.css):
 * it wraps between its parts as a call's line does, each part whole, rather than end in an ellipsis, its lines 1.5 of
 * the stamp's type apart. One line high it keeps the height chat.css and claude-reply-room.css give it, the stamp in
 * its middle; wrapped, its first line stays where the one line was and its last on the line's foot, where Copy and
 * Bookmark are drawn. The settings that hide a figure still hide it, and the other pages keep chat.css's line.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ORDER, at } = require('./page-order');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const read = (name) => fs.readFileSync(path.join(MEDIA, name), 'utf8');
const LINE = read('claude-time-line.css');
const CC = 'body[data-agent="Claude Code"]';
const REPLY = `${CC} .msg.reply.tl:not(.remark) > .meta`;

/* The rules of a sheet outside its @-blocks' heads, as [selector list on one line, declarations]. */
function rules(css) {
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let m;
  while ((m = re.exec(text))) out.push([m[1].trim().replace(/\s*\n\s*/g, ' '), m[2]]);
  return out;
}
function decls(css, sel) {
  const r = rules(css).find(([s]) => s === sel);
  assert.ok(r, `a rule for ${sel}`);
  return Object.fromEntries(r[1].split(';').map((d) => d.trim()).filter(Boolean).map((d) => { const i = d.indexOf(':'); return [d.slice(0, i).trim(), d.slice(i + 1).trim()]; }));
}

/* A selector's specificity as [ids, classes, types]: :where() counts nothing, :is() and :not() their most specific
   argument, a pseudo-element as a type. */
function specificity(sel) {
  const add = (a, b) => a.map((v, i) => v + b[i]);
  const most = (list) => list.map(specificity).reduce((a, b) => (a[0] - b[0] || a[1] - b[1] || a[2] - b[2]) >= 0 ? a : b, [0, 0, 0]);
  const args = (s, from) => {
    let depth = 0, i = from;
    for (; i < s.length; i++) { if (s[i] === '(') depth++; else if (s[i] === ')' && --depth === 0) break; }
    const inner = s.slice(from + 1, i), parts = [];
    let d = 0, start = 0;
    for (let j = 0; j < inner.length; j++) {
      if (inner[j] === '(') d++; else if (inner[j] === ')') d--; else if (inner[j] === ',' && d === 0) { parts.push(inner.slice(start, j)); start = j + 1; }
    }
    parts.push(inner.slice(start));
    return { parts: parts.map((p) => p.trim()), end: i + 1 };
  };
  let n = [0, 0, 0];
  let s = sel.trim();
  for (let i = 0; i < s.length;) {
    const rest = s.slice(i);
    let m;
    if ((m = /^:(where|is|not|has)\(/.exec(rest))) {
      const a = args(s, i + m[0].length - 1);
      if (m[1] !== 'where') n = add(n, most(a.parts));
      i = a.end;
    } else if ((m = /^::[\w-]+/.exec(rest))) { n = add(n, [0, 0, 1]); i += m[0].length; }
    else if ((m = /^:[\w-]+/.exec(rest))) { n = add(n, [0, 1, 0]); i += m[0].length; }
    else if ((m = /^\[[^\]]*\]/.exec(rest))) { n = add(n, [0, 1, 0]); i += m[0].length; }
    else if ((m = /^\.[\w-]+/.exec(rest))) { n = add(n, [0, 1, 0]); i += m[0].length; }
    else if ((m = /^#[\w-]+/.exec(rest))) { n = add(n, [1, 0, 0]); i += m[0].length; }
    else if ((m = /^[a-zA-Z][\w-]*/.exec(rest))) { n = add(n, [0, 0, 1]); i += m[0].length; }
    else i += 1;
  }
  return n;
}
const below = (a, b) => (a[0] - b[0] || a[1] - b[1] || a[2] - b[2]) < 0;

test('the specificity reader counts as the browser does', () => {
  assert.deepEqual(specificity('body .msg.reply.tl:not(.remark) > .meta'), [0, 5, 1]);
  assert.deepEqual(specificity(`${CC} :where(.a .b) > .c`), [0, 2, 1]);
  assert.deepEqual(specificity('body[data-off~="replyDuration"] .figures .dur'), [0, 3, 1]);
  assert.deepEqual(specificity('.a::before'), [0, 1, 1]);
});

test('the reply\'s time line on a Claude Code page wraps after the sheets that give it its height', () => {
  for (const before of ['chat.css', 'claude-reply-room.css', 'claude-reply-tail.css']) assert.ok(at('claude-time-line.css') > at(before), `after ${before}`);
  /* No sheet after it gives the line a height or a line again. */
  for (const f of ORDER.slice(at('claude-time-line.css') + 1).filter((x) => x.endsWith('.css'))) {
    for (const [sel, body] of rules(read(f))) {
      if (!/\.msg\.reply[^,]*> \.meta(?![\w-])(?!\s*>)/.test(sel)) continue;
      assert.doesNotMatch(body, /(^|;)\s*(height|min-height|padding(-block|-top|-bottom)?|white-space|text-overflow)\s*:/, `${f}: ${sel}`);
    }
  }
});

test('one line high it keeps the line\'s height, the stamp in its middle; it grows a stamp\'s line for each line more', () => {
  const m = decls(LINE, REPLY);
  assert.equal(m.height, 'auto', 'not the fixed height that cuts it off');
  assert.equal(m['min-height'], '1lh', 'the height of its line: 20px, or the row of Copy and Bookmark');
  assert.equal(m['padding-block'], 'calc((1lh - var(--at-stamp-size) * 1.5) / 2)',
    'the stamp\'s first line where the one line was, its last as far over the line\'s foot, where Copy and Bookmark are drawn');
  assert.ok(!('padding-left' in m) && !('padding' in m) && !('margin' in m) && !('line-height' in m),
    'its place, its start after Copy and Bookmark and its line stay claude-reply-room.css\'s');
  const s = decls(LINE, `${REPLY} > .stamp`);
  assert.equal(s.display, 'block', 'a box of its own lines, so that the line\'s own line adds nothing');
  assert.equal(s['line-height'], '1.5', 'its lines 1.5 of its type apart, as a call\'s');
  assert.equal(s['white-space'], 'normal');
  assert.equal(s['overflow-wrap'], 'anywhere', 'a part longer than a line still breaks');
});

test('its figures break as a call\'s: each part whole, only after a "·" and before the turn\'s figures', () => {
  const box = `${REPLY} > .stamp > :is(.call-figures, .figures)`;
  const b = decls(LINE, box);
  assert.equal(b['white-space'], 'nowrap', 'not at the spaces round a "·"');
  assert.equal(decls(LINE, `${box}::before, ${box} > :is(.fig, .dur)`)['white-space'], 'normal', 'after the space before the turn\'s figures, inside a part longer than a line');
  const sep = decls(LINE, `${box} > :is(.fig-sep, .dur-sep)::after`);
  assert.equal(sep.content, "'\\200b'", 'a break that shows nothing after each "·"');
  assert.equal(sep['white-space'], 'normal');
});

test('each part keeps its own box, and the settings that hide a part still outrank it', () => {
  const sel = `${CC} :where(.msg.reply.tl:not(.remark) > .meta > .stamp > :is(.call-figures, .figures)) > :is(.fig, .dur)`;
  const d = decls(LINE, sel);
  assert.equal(d.display, 'inline-block');
  assert.equal(d['max-width'], '100%');
  const hides = rules(read('chat.css')).find(([s, body]) => s.includes('body[data-off~="replyDuration"] .figures .dur') && /display:\s*none/.test(body));
  assert.ok(hides, 'chat.css hides the turn\'s duration by its setting');
  assert.ok(below(specificity(sel), specificity('body[data-off~="replyDuration"] .figures .dur')), 'the duration it hides stays hidden');
});

test('only a Claude Code page\'s replies: the other pages keep chat.css\'s line, a remark and a call their own', () => {
  for (const [sel] of rules(LINE)) for (const one of sel.split(/, (?=body)/)) assert.ok(one.trim().startsWith(CC), one);
  const reply = rules(LINE).filter(([s]) => s.includes('.msg.reply.tl:not(.remark)'));
  assert.ok(reply.length >= 5);
  for (const [sel] of reply) assert.ok(!/\.remark\)?\.tl > \.meta|\.tool\.tl/.test(sel.replace(/:not\(\.remark\)/g, '')), sel);
});
