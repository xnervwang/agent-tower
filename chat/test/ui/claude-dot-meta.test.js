// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On a Claude Code or OpenCode page, in a call row or an answered question, the dot lines up with the row's name below
 * the time line. On pages without anchor-scope support, chat.css adds the time line's height to the dot's fallback
 * offset. media/claude-dot-meta.js watches the time line only where the fallback needs its height. It uses the sizes
 * reported by the observers and writes the height on the row only when it changes. It skips the write while the time
 * line is empty.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const DM = require('../../media/claude-dot-meta.js');
const { at } = require('./page-order');

const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');

/* A window with `agent`'s page, CSS with or without anchor-scope support, and observers that record what they are
   given. */
function windowOf({ agent = 'Claude Code', scope = false, observers = true, log = null } = {}) {
  const made = { sizes: [], adds: [] };
  class RO { constructor(cb) { this.cb = cb; this.seen = []; made.sizes.push(this); } observe(e) { this.seen.push(e); } disconnect() { this.off = true; } }
  class MO { constructor(cb) { this.cb = cb; made.adds.push(this); } observe(target, opts) { this.target = target; this.opts = opts; } disconnect() { this.off = true; } }
  const win = {
    document: { body: { dataset: { agent, look: agent === 'Codex' ? 'codex' : 'panel' } }, getElementById: (id) => (id === 'log' ? log : null) },
    CSS: { supports: (q) => scope && q === 'anchor-scope: all' },
  };
  if (observers) { win.ResizeObserver = RO; win.MutationObserver = MO; }
  return { win, made };
}

/* A log row with a time line, built as the page builds it, so it matches the rows the dot is placed for. */
function rowOf(kind = 'tool') {
  const style = { values: {}, getPropertyValue(k) { return this.values[k] || ''; }, setProperty(k, v) { this.values[k] = v; this.sets = (this.sets || 0) + 1; }, removeProperty(k) { delete this.values[k]; this.removes = (this.removes || 0) + 1; } };
  const row = { nodeType: 1, kind, style, classList: { contains: () => false }, matches: (sel) => sel === DM.ROWS, closest: () => null, querySelectorAll: () => [] };
  const meta = { nodeType: 1, parentElement: row, classList: { contains: (c) => c === 'meta' }, matches: () => false, closest: () => null };
  row.querySelector = (sel) => (sel === ':scope > .meta' ? meta : null);
  return { row, meta };
}

test('the heights are watched only where anchor-scope is not supported, on a Claude Code or OpenCode page', () => {
  assert.equal(DM.needed(windowOf().win), true, 'older VS Code: a Claude Code page');
  assert.equal(DM.needed(windowOf({ agent: 'OpenCode' }).win), true, 'and an OpenCode page');
  assert.equal(DM.needed(windowOf({ scope: true }).win), false, 'anchors kept to their rows: the dot goes by the name');
  assert.equal(DM.needed(windowOf({ agent: 'Codex' }).win), false, 'a Codex page places no dot by the name');
  assert.equal(DM.needed(windowOf({ observers: false }).win), false, 'without the observers nothing is watched');
  assert.equal(DM.start(windowOf({ scope: true }).win), null, 'and nothing starts there');
});

test('a row carries its time line\'s height, written only when it changes and removed while the line is empty', () => {
  const { row, meta } = rowOf();
  const log = { querySelectorAll: (sel) => (sel === DM.ROWS ? [row] : []) };
  const { win, made } = windowOf({ log });
  const stop = DM.watch(win, log);
  const [sizes] = made.sizes;
  assert.deepEqual(sizes.seen, [meta], 'the time line of a row already in the log is watched');
  assert.deepEqual(made.adds[0].opts, { childList: true, subtree: true }, 'and the log, for rows it gets later');
  sizes.cb([{ target: meta, borderBoxSize: [{ blockSize: 16 }] }]);
  assert.equal(row.style.getPropertyValue(DM.VAR), '16px');
  sizes.cb([{ target: meta, borderBoxSize: [{ blockSize: 16 }] }]);
  assert.equal(row.style.sets, 1, 'the same height is not written again');
  sizes.cb([{ target: meta, borderBoxSize: [{ blockSize: 32 }] }]);
  assert.equal(row.style.getPropertyValue(DM.VAR), '32px', 'a time line on two lines');
  sizes.cb([{ target: meta, borderBoxSize: [{ blockSize: 0 }] }]);
  assert.equal(row.style.getPropertyValue(DM.VAR), '', 'nothing shown: the fallback\'s own place');
  stop();
  assert.ok(sizes.off && made.adds[0].off, 'stopping lets both observers go');
});

test('a row added to the log later is watched once, and the inside of a reply\'s text is not searched', () => {
  const log = { querySelectorAll: () => [] };
  const { win, made } = windowOf({ log });
  DM.watch(win, log);
  const [sizes] = made.sizes;
  const { row, meta } = rowOf();
  made.adds[0].cb([{ addedNodes: [row] }, { addedNodes: [meta] }]);
  assert.deepEqual(sizes.seen, [meta], 'a row and its time line are watched once');
  let looked = false;
  const words = { nodeType: 1, classList: { contains: () => false }, matches: () => false, closest: (sel) => (sel.includes('.md') ? words : null), querySelectorAll: () => { looked = true; return []; } };
  made.adds[0].cb([{ addedNodes: [words, { nodeType: 3 }] }]);
  assert.equal(looked, false, 'the contents of a reply\'s text are not searched for rows');
});

test('the heights ResizeObserver gives', () => {
  assert.equal(DM.heightOf({ borderBoxSize: [{ blockSize: 16.004 }] }), 16);
  assert.equal(DM.heightOf({ borderBoxSize: { blockSize: 15.5 } }), 15.5, 'one size, as some releases give it');
  assert.equal(DM.heightOf({ contentRect: { height: 12.25 } }), 12.25, 'or only the content rectangle');
  assert.equal(DM.valueOf(0), '');
  assert.equal(DM.valueOf(16), '16px');
});

test('chat.css adds the height to the dot\'s fallback offset, and the page loads the script for it', () => {
  const fallbacks = CSS.match(/anchor\(--cc-row-name center, [^;]*\)/g) || [];
  assert.equal(fallbacks.length, 4, 'the dot, the line from the first step, the line down to the others and the time line\'s part');
  for (const f of fallbacks) assert.match(f, /var\(--cc-meta-h, 0px\)/, f);
  assert.ok(CSS.includes('calc(100% - var(--cc-meta-h, 0px) - 14.5px)'), 'measured from the row\'s bottom for the line down to a dot');
  assert.ok(at('claude-dot-meta.js') >= 0, 'the page loads claude-dot-meta.js');
  assert.equal(DM.VAR, '--cc-meta-h');
  assert.ok(DM.ROWS.includes('.tool.tl:not(.subagent)') && DM.ROWS.includes('.question.settled.tl'), 'for the rows whose dot chat.css places by their name');
});
