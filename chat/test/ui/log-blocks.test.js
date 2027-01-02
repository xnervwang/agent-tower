// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long conversation's rows go into blocks of about fifty (media/chat.js P.logBlocks, chat.css #log > .log-block), so
 * that a key typed in the message box lays out and paints the blocks in sight and not every row: the log keeps a few
 * hundred children however long the conversation is, and a block out of sight is skipped as a whole. The latest rows,
 * the working line and the queue, and the rows that stick to an edge of the log, stand over its end or are styled as
 * its own children stay the log's own children, so that what changes as a turn runs, and what the agents' own files
 * look for among the log's children, is where it was. A block starts only where no style rule joins a row to the row
 * before it. What walks the rows walks them through the blocks: in the log's order, the next and the previous row, the
 * row a node is in, how many there are.
 * The window steps typing-lag-long-codex, -claude and -opencode time the keys on a long conversation.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const { Doc } = require('./home-dom');
const { topLevel } = require('./css-rules');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const CHAT_JS = chatText.script();
const strip = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const CHAT_CSS = strip(chatText.style());
const SHEETS = fs.readdirSync(MEDIA).filter((f) => f.endsWith('.css')).sort()
  .map((f) => ({ file: f, css: strip(fs.readFileSync(path.join(MEDIA, f), 'utf8')) }));

/* Every selector of `css`, those inside @media, @container and @supports blocks too, with its declarations. */
function selectors(css) {
  const out = [];
  const walk = (text) => {
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf('{', i);
      if (open < 0) break;
      const head = text.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < text.length && depth) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
      const body = text.slice(open + 1, j - 1);
      if (/^@(media|container|supports|layer)/.test(head)) walk(body);
      else if (!head.startsWith('@')) for (const s of topLevel(head)) out.push({ selector: s.trim().replace(/\s+/g, ' '), body });
      i = j;
    }
  };
  walk(css);
  return out;
}

/* ---------- a log of stand-in rows ---------- */

/* The row each letter stands for: your message, a call, a reply, a thought, the line saying the model switched, a
   request that waits, one answered, a failed turn's notice, a compaction, the perch over a request, a note of the
   panel's own. */
const ROWS = {
  u: ['div', 'msg', 'user'], c: ['div', 'tool', 'tl'], r: ['div', 'msg', 'reply', 'tl'], t: ['details', 'reasoning', 'tl'],
  s: ['div', 'switch-line'], p: ['div', 'permission'], a: ['div', 'permission', 'settled', 'tl'],
  e: ['div', 'notice', 'turn-error', 'tl'], m: ['div', 'compaction'], h: ['div', 'cc-perch'], x: ['div', 'notice', 'level-local', 'panel-note'],
};
/* A turn of `calls` calls between a reply before them and one after, as a turn of an agent at work goes. */
const turn = (calls = 9) => `ur${'c'.repeat(calls)}r`;

function logOf(spec) {
  const doc = new Doc();
  const log = doc.createElement('main');
  log.setAttribute('id', 'log');
  doc.body.append(log);
  const make = (ch, i) => {
    const [tag, ...cls] = ROWS[ch];
    const e = doc.createElement(tag);
    e.classList.add(...cls);
    e.setAttribute('data-id', `i${i}`);
    e.dataset.id = `i${i}`;
    e.append(`row ${i} `);
    return e;
  };
  const rows = [...spec].map(make);
  const status = doc.createElement('div');
  status.setAttribute('id', 'status');
  const queued = doc.createElement('div');
  queued.setAttribute('id', 'queued');
  log.append(...rows, status, queued);
  const fixed = (n) => n === status || n === queued;
  return { doc, log, rows, status, queued, fixed, make, keeper: (more = {}) => P.logBlocks(log, { doc, fixed, ...more }) };
}
const blocksOf = (log) => [...log.children].filter((n) => n.classList.contains('log-block'));
const kindOf = (n) => (n.classList.contains('msg') && n.classList.contains('user') ? 'user'
  : n.classList.contains('msg') && n.classList.contains('reply') ? 'reply' : n.classList.contains('tool') ? 'call' : 'other');

/* ---------- where blocks are cut ---------- */

test('the sizes of the blocks and of the rows that stay out of them', () => {
  assert.equal(P.LOG_BLOCK.cls, 'log-block');
  assert.equal(P.LOG_BLOCK.rows, 50);
  assert.equal(P.LOG_BLOCK.most, 100);
  assert.equal(P.LOG_BLOCK.tail, 100, 'the latest hundred rows stay the log\'s own');
  assert.equal(P.LOG_BLOCK.from, 200, 'blocks are made once the log has more than two hundred rows of its own');
  assert.ok(Object.isFrozen(P.LOG_BLOCK));
});

const descs = (spec, free = () => true) => [...spec].map((ch, i) => ({ kind: { u: 'user', c: 'call', r: 'reply' }[ch] || 'other', free: free(i, ch) }));

test('blockCuts: a block starts only before a call or a reply, never next to your message or two rows before it', () => {
  const spec = turn().repeat(40);
  const cuts = P.blockCuts(descs(spec), { size: 50, most: 100 });
  assert.ok(cuts.length >= 5, 'a long run of turns is cut');
  let was = 0;
  for (const [s, e] of cuts) {
    assert.ok(s >= was && e > s && e - s <= 100, `[${s}, ${e}) in order, at most 100 rows`);
    for (const b of [s, e]) {
      if (b === 0 || b === spec.length) continue;
      assert.notEqual(spec[b - 1], 'u', `no block edge right after your message (at ${b})`);
      assert.ok('cr'.includes(spec[b]), `a block edge only before a call or a reply (at ${b}: ${spec[b]})`);
      assert.ok(spec[b + 1] !== 'u' && spec[b + 2] !== 'u', `nor within two rows before your message (at ${b})`);
    }
    was = e;
  }
  assert.ok(cuts.slice(0, -1).every(([s, e]) => e - s >= 50), 'each block but a run\'s last has fifty rows or more');
});

test('blockCuts: a block ends after a reply, before the calls that follow it, where it can', () => {
  const spec = turn().repeat(40);
  const cuts = P.blockCuts(descs(spec), { size: 50, most: 100 });
  for (const [, e] of cuts.slice(0, -1)) assert.ok(spec[e] === 'r' || (spec[e - 1] === 'r' && spec[e] === 'c'), `cut at ${e}: ${spec.slice(e - 2, e + 2)}`);
});

test('blockCuts: rows before a thought, a switch line or after your message are never a block\'s first', () => {
  const spec = 'urtrcs'.repeat(60);
  for (const [s] of P.blockCuts(descs(spec), { size: 50, most: 100 })) {
    if (s === 0) continue;
    assert.ok(!'ts'.includes(spec[s]) && spec[s - 1] !== 'u', `block at ${s} starts ${spec[s]} after ${spec[s - 1]}`);
  }
});

test('blockCuts: a conversation with no calls, where no block can start, keeps every row out of blocks', () => {
  assert.deepEqual(P.blockCuts(descs('ur'.repeat(300)), { size: 50, most: 100 }), []);
});

test('blockCuts: rows that are not free are in no block, and a block keeps clear of them', () => {
  const spec = turn().repeat(30);
  const held = new Set([37, 38, 150, 151, 152]);
  const cuts = P.blockCuts(descs(spec, (i) => !held.has(i)), { size: 50, most: 100 });
  for (const [s, e] of cuts) for (const i of held) assert.ok(i < s || i >= e, `${i} out of [${s}, ${e})`);
  assert.ok(cuts.length >= 3);
});

test('blockCuts: the rows from `tail` on stay out, and a short run that goes on into them waits for more rows', () => {
  const spec = turn().repeat(30);
  const cuts = P.blockCuts(descs(spec, (i) => i < 300), { size: 50, most: 100, tail: 300 });
  for (const [, e] of cuts) assert.ok(e <= 300);
  const last = cuts[cuts.length - 1];
  assert.ok(300 - last[1] < 100, 'what is left before the tail is less than a block\'s most');
  /* A run of thirty rows between two rows that stay is packed, one that ends at the tail is not. */
  const mid = P.blockCuts(descs(turn().repeat(3), (i) => i > 0 && i < 34), { size: 50, most: 100, least: 10, tail: 36 });
  assert.equal(mid.length, 1, 'a run of rows between rows that stay goes in a block of its own');
  assert.deepEqual(P.blockCuts(descs(turn().repeat(3), (i) => i > 0), { size: 50, most: 100, least: 10, tail: 36 }), [], 'a short run at the tail waits');
});

/* ---------- the blocks in a log ---------- */

test('a short conversation keeps every row the log\'s own child', () => {
  const l = logOf(turn().repeat(16));
  const k = l.keeper();
  assert.equal(k.pack(), 0);
  assert.equal(blocksOf(l.log).length, 0);
  assert.deepEqual([...l.log.children], [...l.rows, l.status, l.queued]);
});

test('a long conversation\'s rows go into blocks; the latest hundred, the working line and the queue stay the log\'s own', () => {
  const l = logOf(turn().repeat(50));
  const k = l.keeper();
  const made = k.pack();
  const blocks = blocksOf(l.log);
  assert.ok(made > 0 && made === blocks.length, `${made} blocks`);
  assert.deepEqual(k.kids(), [...l.rows, l.status, l.queued], 'every row in its order');
  assert.ok(blocks.every((b) => b.childElementCount <= 100 && b.childElementCount >= 10), 'no block over a hundred rows');
  assert.ok(l.rows.slice(-100).every((r) => r.parentNode === l.log), 'the latest hundred rows stay');
  assert.equal(l.status.parentNode, l.log);
  assert.equal(l.queued.parentNode, l.log);
  assert.deepEqual([...l.log.children].slice(-2), [l.status, l.queued]);
  assert.ok(l.log.childElementCount < 200, `the log has ${l.log.childElementCount} children`);
  for (const b of blocks) {
    const first = b.firstElementChild;
    assert.ok(['call', 'reply'].includes(kindOf(first)), 'a block starts with a call or a reply');
    const before = k.prev(first);
    assert.ok(!before || kindOf(before) !== 'user', 'after a row that is not your message');
    assert.notEqual(kindOf(b.lastElementChild), 'user', 'your message is never a block\'s last row');
  }
  assert.equal(k.count(), l.rows.length + 2, 'the rows, the working line and the queue');
});

test('what sticks to an edge of the log, stands over its end, or is styled as the log\'s own child stays out of blocks', () => {
  /* The first row, your message; a request that waits with the perch over it; a note of the panel's own; your message
     with a failed turn's notice, a compaction, under it; all deep in a long conversation. */
  const spec = `u${'rcccccccccr'}${turn().repeat(8)}uhp${turn().repeat(5)}x${turn().repeat(5)}ue${turn().repeat(5)}um${turn().repeat(30)}`;
  const l = logOf(spec);
  const k = l.keeper();
  k.pack();
  assert.ok(blocksOf(l.log).length > 3);
  const own = (ch) => l.rows.filter((r, i) => spec[i] === ch);
  assert.equal(l.rows[0].parentNode, l.log, 'the log\'s first row, your message, stays its first child');
  for (const ch of 'hpx') for (const r of own(ch)) assert.equal(r.parentNode, l.log, `${ch} stays`);
  for (const ch of 'em') for (const r of own(ch)) {
    assert.equal(r.parentNode, l.log, `${ch} stays`);
    assert.equal(r.previousElementSibling.classList.contains('user'), true, `with your message right before it, ${ch}`);
    assert.equal(r.previousElementSibling.parentNode, l.log);
  }
  const answered = own('a');
  assert.deepEqual(answered, [], 'no answered request in this log');
});

test('next, prev, first, last, rowOf and count read across the blocks', () => {
  const l = logOf(turn().repeat(50));
  const k = l.keeper();
  k.pack();
  const all = [...l.rows, l.status, l.queued];
  assert.equal(k.first(), all[0]);
  assert.equal(k.last(), l.queued);
  for (let i = 0; i < all.length; i++) {
    assert.equal(k.next(all[i]), all[i + 1] || null, `after ${i}`);
    assert.equal(k.prev(all[i]), all[i - 1] || null, `before ${i}`);
  }
  const deep = l.rows[123];
  assert.notEqual(deep.parentNode, l.log, 'a row in a block');
  assert.equal(k.rowOf(deep.firstChild), deep, 'the row a node is in');
  assert.equal(k.rowOf(deep), deep);
  assert.equal(k.blockOf(deep), deep.parentNode);
  assert.equal(k.blockOf(l.rows[l.rows.length - 1]), null, 'a row of the log\'s own is in no block');
  assert.equal(k.rowOf(l.log), null);
});

test('a row put next to a row in a block goes into that block in its place, and a row taken out leaves no empty block', () => {
  const l = logOf(turn().repeat(50));
  const k = l.keeper();
  k.pack();
  const at = l.rows[60];
  const block = at.parentNode;
  assert.ok(k.isBlock(block));
  const line = l.doc.createElement('div');
  line.classList.add('focus-line');
  at.before(line);
  const card = l.make('a', 999);
  at.after(card);
  const order = k.kids();
  assert.deepEqual(order.slice(order.indexOf(at) - 1, order.indexOf(at) + 2), [line, at, card], 'in their places');
  assert.equal(line.parentNode, block);
  for (const r of [...block.children]) r.remove();
  k.sweep();
  assert.ok(!block.parentNode, 'the empty block goes');
  assert.ok(blocksOf(l.log).every((b) => b.childElementCount > 0));
});

test('rows that came later are packed once there are enough of them, the blocks made before left as they are', () => {
  const l = logOf(turn().repeat(30));
  const k = l.keeper();
  k.pack();
  const before = blocksOf(l.log).map((b) => [b, [...b.children]]);
  assert.ok(before.length > 0);
  const more = [];
  let id = 10000;
  for (let t = 0; t < 30; t++) for (const ch of turn()) { const r = l.make(ch, id++); more.push(r); l.status.before(r); }
  assert.ok(k.pack() > 0, 'the rows that came are packed');
  for (const [b, rows] of before) assert.deepEqual([...b.children], rows, 'a block made before keeps its rows');
  assert.deepEqual(k.kids(), [...l.rows, ...more, l.status, l.queued]);
  assert.ok(more.slice(-100).every((r) => r.parentNode === l.log));
});

test('a reset: the log emptied and its rows put in again at its top, a slice at a time, is packed as they go in', () => {
  const l = logOf(turn().repeat(40));
  const k = l.keeper();
  k.pack();
  l.log.replaceChildren();
  l.log.append(l.status, l.queued);
  const rows = [...l.rows];
  /* As chat.js showStaged puts them in: the latest first, then the slices above them, each at the log's top. */
  while (rows.length) {
    const slice = rows.splice(Math.max(0, rows.length - 37), 37);
    if (l.log.firstElementChild) l.log.firstElementChild.before(...slice); else l.log.append(...slice);
    k.pack();
  }
  assert.deepEqual(k.kids(), [...l.rows, l.status, l.queued]);
  assert.ok(blocksOf(l.log).length > 3);
  assert.ok(l.rows.slice(-100).every((r) => r.parentNode === l.log), 'the latest rows stay');
  assert.ok(blocksOf(l.log).every((b) => b.childElementCount <= 100));
});

test('a reset\'s slices too short for a block wait at the top for the slice over them while rows are still to go in', () => {
  const l = logOf(turn().repeat(40));
  const k = l.keeper();
  l.log.replaceChildren(l.status, l.queued);
  const rows = [...l.rows];
  while (rows.length) {
    const slice = rows.splice(Math.max(0, rows.length - 23), 23);
    l.log.firstElementChild.before(...slice);
    /* As showStaged packs: a block's size the least while rows are still staged. */
    k.pack(rows.length ? { least: P.LOG_BLOCK.rows } : {});
  }
  assert.deepEqual(k.kids(), [...l.rows, l.status, l.queued]);
  const sizes = blocksOf(l.log).map((b) => b.childElementCount);
  assert.ok(sizes.length > 3);
  assert.ok(sizes.filter((n) => n < 50).length <= 1, `blocks of ${sizes.join(', ')} rows: none short of fifty but the first, made last`);
});

test('a packing reads a block by the rows at its edges, so a long log of blocks is packed as quickly as a short one', () => {
  const l = logOf(turn().repeat(400));
  const k = l.keeper();
  k.pack();
  let reads = 0;
  for (const b of blocksOf(l.log)) {
    for (const r of [...b.children].slice(3, -1)) {
      const own = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(r), 'classList') || Object.getOwnPropertyDescriptor(r, 'classList');
      Object.defineProperty(r, 'classList', { get() { reads++; return own.get ? own.get.call(r) : own.value; }, configurable: true });
    }
  }
  let id = 90000;
  for (let t = 0; t < 20; t++) for (const ch of turn()) l.status.before(l.make(ch, id++));
  assert.ok(k.pack() > 0);
  assert.equal(reads, 0, 'no row inside a block, away from its edges, is looked at');
});

test('a row that live() holds, as one with the focus in it, is not moved', () => {
  const l = logOf(turn().repeat(50));
  const held = l.rows[80];
  const button = l.doc.createElement('button');
  held.append(button);
  button.focus();
  const k = l.keeper({ live: (n) => n.contains(l.doc.activeElement) });
  k.pack({ sight: true });
  assert.equal(held.parentNode, l.log, 'the row with the focus stays where it is');
  assert.equal(l.doc.activeElement, button, 'and the focus with it');
  assert.ok(blocksOf(l.log).length > 0, 'the other rows are packed');
  assert.deepEqual(k.kids(), [...l.rows, l.status, l.queued]);
});

test('find reads every row\'s words in the log\'s order', () => {
  const l = logOf(turn().repeat(50));
  const words = l.rows.map((r) => r.textContent).join('');
  const k = l.keeper();
  k.pack();
  assert.equal(k.kids().filter((n) => n !== l.status && n !== l.queued).map((r) => r.textContent).join(''), words);
});

test('a row\'s own children are never moved: a fold opened in a packed row stays open, in its row', () => {
  const l = logOf(turn().repeat(50));
  const r = l.rows[40];
  const fold = l.doc.createElement('details');
  fold.setAttribute('open', '');
  r.append(fold);
  l.keeper().pack();
  assert.notEqual(r.parentNode, l.log);
  assert.equal(fold.parentNode, r);
  assert.ok(fold.hasAttribute('open'));
});

test('fresh() has every block laid out again: its drawn mark goes, and `again` is told of it', () => {
  const l = logOf(turn().repeat(50));
  const k = l.keeper();
  k.pack();
  const blocks = blocksOf(l.log);
  for (const b of blocks) b.setAttribute('data-drawn', '');
  const told = [];
  k.fresh((b) => told.push(b));
  assert.ok(blocks.every((b) => !b.hasAttribute('data-drawn')));
  assert.deepEqual(told, blocks);
});

/* ---------- the style of the blocks ---------- */

test('a block lays its rows out as the log does, and is skipped as a whole out of sight once it has been drawn', () => {
  const all = selectors(CHAT_CSS);
  const decl = (sel) => {
    const out = {};
    for (const r of all.filter((x) => x.selector === sel)) for (const d of r.body.split(';')) { const c = d.indexOf(':'); if (c > 0) out[d.slice(0, c).trim()] = d.slice(c + 1).trim(); }
    return out;
  };
  const block = decl('#log > .log-block');
  assert.equal(block.display, 'flex');
  assert.equal(block['flex-direction'], 'column');
  assert.match(block['contain-intrinsic-block-size'] || '', /^auto \d+px$/, 'it keeps the height it was last drawn at');
  const row = decl('#log > .log-block > *');
  assert.equal(row.flex, 'none', 'its rows are laid out as the log\'s own are');
  assert.equal(row['min-width'], '0');
  const skip = all.find((r) => r.selector.startsWith('body:not(.vscode-using-screen-reader) #log > [data-drawn]:not('));
  assert.ok(skip, 'the rule that skips a drawn child of the log');
  assert.doesNotMatch(skip.selector, /log-block/, 'which a block is not left out of');
  assert.ok(!all.some((r) => /\.log-block\s*>/.test(r.selector) && /content-visibility/.test(r.body)), 'a block\'s rows are not skipped one by one');
});

/* The rules that style a child of the log by its place among the log's children (`#log > X`): each names the working
   line or the queue (or what is in them), the rule that skips a drawn child, a row the blocks leave out (P.logBlocks), a
   block, or the latest row, which stays out with the latest rows. A rule that names another row would no longer reach
   that row once it is in a block. */
const FIXED = (rest) => /^#(status|queued)(?![\w-])/.test(rest) || rest.startsWith('[data-drawn]:not(');
const LOG_CHILDREN = new Set([
  '*', '.log-block', '.log-block > *', '.cc-perch', '.next-notice',
  '.permission:not(.settled)', '.permission[data-card-state="opened"]:not(.settled)', '.question:not(.settled)',
  '.permission[data-cc-card-next]:not(.settled)', '.question[data-cc-card-next]:not(.settled)',
  '.permission[data-cc-card-next][data-card-state]:not(.settled)', '.permission[data-cc-card-after]:not(.settled)', '.question[data-cc-card-after]:not(.settled)',
  '.permission:not(.settled):not(.folded)[data-view-under~="300"]:has(> .perm-reason:not([hidden]):not(:empty), > .perm-what.mono:not([hidden]))',
  '.cc-perch + :is(.permission, .question):not(.settled)', '.cc-perch[data-off]', '.cc-perch:has(+ :is(.permission, .question)[data-cc-card-after]:not(.settled))',
  '.notice.level-local.panel-note', '.notice.level-local.panel-note::before',
  '.msg.user + .notice.turn-error.tl', '.msg.user + .compaction', '.msg.user + .notice.prompt-blocked', '.msg.user:first-child',
  '.msg.user + #status[data-retry-note]', '.msg.user + .msg.reply[hidden] + #status[data-retry-note]',
  '.msg.reply:not(.remark):not([hidden]) + #status:not([data-retry-note]):not([data-compacting])', '.msg.reply:not(.remark):not([hidden]) + #status[data-retry-note]:not([data-compacting])',
  '.msg.reply:not(.remark):not([hidden]) + #status[data-compacting]',
  '.msg.reply:not(.remark):not([hidden]) + .msg.reply[hidden] + #status:not([data-retry-note]):not([data-compacting])',
  '.msg.reply:not(.remark):not([hidden]) + .msg.reply[hidden] + #status[data-retry-note]:not([data-compacting])',
  '.msg.reply:not(.remark):not([hidden]) + .msg.reply[hidden] + #status[data-compacting]',
  '[data-log-end]:not(#status)', '.msg.reply[data-log-end]:not(.remark)',
]);
/* A rule that gives a row room beside it to show what stands out of its box only (overflow-clip-margin), which matters
   while the row clips what it holds: a row of the log does (content-visibility), a row in a block does not, as the
   block clips its rows instead; the same rule gives the block that room. */
const CLIPS_ONLY = (body) => body.split(';').map((d) => d.trim()).filter(Boolean).every((d) => /^overflow-clip-margin\s*:/.test(d));
test('every rule that styles a row as the log\'s own child names one that stays out of blocks', () => {
  const found = [];
  for (const { file, css } of SHEETS) {
    const rules = selectors(css);
    for (const { selector, body } of rules) {
      const m = /#log\s*>\s*(.+)$/.exec(selector);
      if (!m) continue;
      const rest = m[1].trim();
      if (!FIXED(rest) && !LOG_CHILDREN.has(rest) && CLIPS_ONLY(body)) {
        const prefix = selector.slice(0, m.index);
        assert.ok(rules.some((r) => r.body === body && r.selector === `${prefix}#log > .log-block`), `${file}: #log > ${rest} gives its room to a block too`);
        continue;
      }
      found.push([file, rest]);
    }
  }
  assert.ok(found.length > 20);
  for (const [file, rest] of found) assert.ok(FIXED(rest) || LOG_CHILDREN.has(rest), `${file}: #log > ${rest} styles a row as the log's own child`);
});

/* The rules that join one row of the log to the row or rows before it (a sibling combinator between rows), each with
   what keeps the rows it joins in one block or both out of blocks: P.blockCuts starts a block only before a call or a
   reply, never right after your message and never within two rows before one, and the latest rows, with the working
   line and the queue after them, stay out of blocks. */
const JOINED = new Map([
  ['.msg.user + details.reasoning.tl', 'a block never starts after your message'],
  ['.msg.reply:not(.remark) + details.reasoning.tl', 'nor before a thought'],
  ['.tool.tl.open + .msg.user', 'nor before your message'],
  ['.tool.tl.open + [hidden] + .msg.user', 'nor two rows before it'],
  ['.tool.tl.open + [hidden] + [hidden] + .msg.user', 'nor three'],
  ['.msg.reply.tl[data-acts-room="turn-end"] + .msg.user', 'nor before your message'],
  ['.msg.reply.tl[data-acts-room="turn-end"] + .msg.user:has(> .day-line:first-child)', 'nor before your message'],
  ['.msg.user + .msg.reply.tl', 'nor after your message'],
  ['.msg.user + .msg.reply.tl.narration', 'nor after your message'],
  ['.msg.user + .msg.reply.tl.remark-step', 'nor after your message'],
  ['.msg.user.line-msg[data-steps="through"] + .tl', 'nor after your message'],
  ['.msg.reply + .switch-line', 'nor before a switch line'],
]);
const ROW_CLASS = /\.(msg|user|reply|tool|notice|reasoning|permission|question|compaction|switch-line|cc-perch|next-notice|figures-row|interrupted-row|focus-line|focus-sub|focus-bg|turn-broken|said-note|log-block)(?![\w-])|#(status|queued|loadBar)(?![\w-])|\[hidden\]/;
test('every rule that joins a row of the log to the row before it keeps to rows that stay in one block', () => {
  for (const { file, css } of SHEETS) {
    for (const { selector } of selectors(css)) {
      if (/#log\s*>/.test(selector)) continue;
      /* The compounds at the top level and the combinators between them, the arguments of :is(), :not() and :has()
         left whole. */
      const parts = [];
      let depth = 0, cur = '';
      for (const ch of selector) {
        if (ch === '(' || ch === '[') depth++;
        if (ch === ')' || ch === ']') depth--;
        if (depth === 0 && /[\s>+~]/.test(ch)) { if (cur) parts.push(cur); cur = ''; if (ch !== ' ') parts.push(ch); } else cur += ch;
      }
      if (cur) parts.push(cur);
      for (let i = 1; i < parts.length - 1; i++) {
        if (parts[i] !== '+' && parts[i] !== '~') continue;
        const left = parts[i - 1], right = parts[i + 1];
        if (parts[i - 2] === '>' && !/^body\b|^\*$/.test(parts[i - 3] || 'body')) continue;
        if (!ROW_CLASS.test(left.replace(/:(not|has|is|where)\([^)]*\)/g, '')) || !ROW_CLASS.test(right.replace(/:(not|has|is|where)\([^)]*\)/g, ''))) continue;
        const key = selector.replace(/^body(\[[^\]]*\]|:not\([^)]*\)|\.[\w-]+)*\s+/, '');
        assert.ok(JOINED.has(key), `${file}: ${selector} joins a row to the row before it`);
      }
    }
  }
});

/* ---------- the page ---------- */

/* The body of function `name` in chat.js's page part. */
function body(name) {
  const at = CHAT_JS.indexOf(`\n  function ${name}(`, CHAT_JS.indexOf('\n(function () {\n'));
  assert.ok(at > 0, `function ${name}`);
  let depth = 0, i = CHAT_JS.indexOf('{', at);
  const start = i;
  for (; i < CHAT_JS.length; i++) { if (CHAT_JS[i] === '{') depth++; else if (CHAT_JS[i] === '}' && --depth === 0) break; }
  return CHAT_JS.slice(start, i + 1);
}

test('the page walks the log\'s rows through its blocks', () => {
  assert.match(CHAT_JS, /const LB = P\.logBlocks\(log, \{/, 'the page keeps its log\'s blocks');
  for (const name of ['remarkRows', 'markLines', 'readingAt']) {
    assert.doesNotMatch(body(name), /log\.firstElementChild|log\.children|\.nextElementSibling\b(?!\s*!?==)/, `${name} walks the rows, not the log's children`);
    assert.match(body(name), /\bLB\.(first|next|kids)\(/, `${name} through LB`);
  }
  assert.match(body('updatePin'), /LB\.next\(users\[k\]\.el\)/, 'a turn ends at the last row shown before the next message, blocks between them or not');
  assert.match(body('stepTo'), /LB\.blockOf\(/, 'a step to another message measures the blocks before their rows');
  assert.match(CHAT_JS, /rows: \(\) => LB\.count\(\)/, 'a slow key is told with the log\'s rows, not its children');
  assert.match(CHAT_JS, /ClaudeFind\.create\(\{ log, rows: \(\) => LB\.kids\(\), rowOf: \(n\) => LB\.rowOf\(n\)/, 'Find in session is given the rows');
});

test('the rows are packed as a reset\'s go in, and a while after a row comes, not with a screen reader on', () => {
  assert.match(body('showStaged'), /packRows\(false, staged\.lastChild \? P\.LOG_BLOCK\.rows : 0\);\n\s*markLines\(\);/, 'the rows put in at the top are packed before the lines are drawn');
  assert.match(body('upsert'), /if \(!resetting\) \{ keepQueuedLast\(\); packSoon\(\); \}/, 'a row that comes asks for a packing later');
  const pack = body('packRows');
  assert.match(pack, /vscode-using-screen-reader/, 'with a screen reader on no row moves: a moved row would be read out again');
  assert.match(pack, /LB\.pack\(\{ sight, least \}\)/);
  assert.match(body('packLater'), /staged\.lastChild \|\| makingRows/, 'not while a reset\'s rows still go in');
  assert.match(body('rowBusy'), /document\.activeElement/);
  assert.match(body('rowBusy'), /containsNode/, 'nor a row the selection is in');
});

test('Focus view and the subagent filter, which hide rows in blocks out of sight, have the blocks laid out again', () => {
  assert.match(body('paintFocus'), /freshBlocks\(\)/);
  assert.match(body('paintSubFilter'), /freshBlocks\(\)/);
  assert.match(body('freshBlocks'), /LB\.fresh\(/);
});

/* readingAt run on a log of stand-ins, the rows measured as their `rect` says: blocks wholly above the log's top are
   passed over without measuring their rows. */
function readingAtOn(l, rects) {
  const src = body('readingAt');
  const k = l.keeper();
  const nodes = new Map(l.rows.map((r) => [r.dataset.id, {}]));
  const measured = new Set();
  for (const r of [l.log, ...l.rows, ...blocksOf(l.log)]) {
    const own = r.getBoundingClientRect.bind(r);
    r.getBoundingClientRect = () => { measured.add(r); return own(); };
  }
  for (const [e, rect] of rects) e.rect = rect;
  // eslint-disable-next-line no-new-func
  const fn = new Function('log', 'nodes', 'P', 'LB', `return function readingAt() ${src};`)(l.log, nodes, P, k);
  return { got: fn(), measured };
}
test('the row being read is the same in a log of blocks, found without measuring the rows of blocks above the top', () => {
  const spec = turn().repeat(50);
  const lay = (l) => {
    const rects = [[l.log, { top: 0, height: 600 }]];
    l.rows.forEach((r, i) => rects.push([r, { top: (i - 400) * 20, height: 20 }]));
    for (const b of blocksOf(l.log)) {
      const first = l.rows.indexOf(b.firstElementChild), last = l.rows.indexOf(b.lastElementChild);
      rects.push([b, { top: (first - 400) * 20, height: (last - first + 1) * 20 }]);
    }
    return rects;
  };
  const flat = logOf(spec);
  const a = readingAtOn(flat, lay(flat));
  const packed = logOf(spec);
  packed.keeper().pack();
  const b = readingAtOn(packed, lay(packed));
  assert.deepEqual(a.got, { id: 'i400', offset: 0 });
  assert.deepEqual(b.got, a.got, 'the same row');
  const above = blocksOf(packed.log).filter((x) => packed.rows.indexOf(x.lastElementChild) < 390);
  assert.ok(above.length > 2);
  assert.ok(above.every((x) => [...x.children].every((r) => !b.measured.has(r))), 'no row of a block above the top is measured');
});
