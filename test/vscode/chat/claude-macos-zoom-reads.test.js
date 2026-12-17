// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Checks two reads of the window steps in a window zoomed out to level -2, where a screen pixel is 1.44 page pixels
   and parts on one line can have middles a fraction of a pixel apart: the order in which claude-footer-marks.js reads
   the parts of a narrow message box's row is the order the page's Tab goes by (chat/media/claude-footer-tab.js
   seenOrder), and the part of the window's picture claude-scrollbar-shape.js cuts out for a box in page pixels is the
   screen pixels that box covers. */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..', '..');
const TAB = require(path.join(ROOT, 'chat', 'media', 'claude-footer-tab.js'));
const { narrowRow } = require('./lib/claude-footer-marks');
const { cutOut } = require('./lib/claude-scrollbar-shape');

/* A page whose message box's row has `parts` ({ id, top, height, left, width }), the box `width` wide. */
function rowPage(parts, width) {
  const el = (p) => ({ id: p.id, className: '', disabled: false, tabIndex: 0, type: 'button', hidden: false, closest: () => null,
    getClientRects: () => [p], getBoundingClientRect: () => ({ top: p.top, height: p.height, left: p.left, width: p.width, bottom: p.top + p.height }) });
  const els = parts.map(el);
  const byId = new Map(els.map((e) => [e.id, e]));
  const style = { width: '', removeProperty() { this.width = ''; } };
  byId.set('composer', { style, getBoundingClientRect: () => ({ width }) });
  byId.set('tools', { querySelectorAll: () => els });
  return { getElementById: (id) => byId.get(id) || null };
}

test('a narrow row is read in the order the page tabs through it, where a part on the buttons\' line sits a fraction higher', async () => {
  const parts = [
    { id: 'model', top: 4, height: 24, left: 8, width: 120 },
    /* The buttons' line: the mode's pick laid 0.4px higher than the add button, as a zoomed-out window can lay it. */
    { id: 'attach', top: 34, height: 24, left: 8, width: 24 },
    { id: 'slashBtn', top: 34, height: 24, left: 36, width: 24 },
    { id: 'mode', top: 33.6, height: 24, left: 220, width: 80 },
    { id: 'send', top: 34, height: 24, left: 304, width: 24 },
  ];
  let frames = 0;
  const context = { document: rowPage(parts, 340), requestAnimationFrame: (f) => { frames++; setImmediate(f); } };
  const row = await vm.runInNewContext(`(${narrowRow.toString()})(340)`, context);
  assert.deepEqual([...row.seen], ['model', 'attach', 'slashBtn', 'mode', 'send']);
  assert.equal(row.over, true, "the model's name is over the add button");
  assert.ok(frames >= 3, `read once the page has had three frames to fit the row: ${frames}`);
  const order = TAB.seenOrder(parts.map((p, key) => ({ key, top: p.top, height: p.height, left: p.left }))).map((k) => parts[k].id);
  assert.deepEqual([...row.seen], order, 'the order the page\'s Tab goes by');
});

test('the part of a zoomed-out window\'s picture cut out for a box in page pixels is the screen pixels it covers', () => {
  const PX = 1.44;
  /* A picture 10 screen pixels square, each pixel's red its column and green its row. */
  const size = 10;
  const data = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) data.set([x, y, 0, 255], (y * size + x) * 4);
  const part = cutOut({ width: size, height: size, data }, { x: 2.9, y: 4.4, width: 4.32, height: 2.88 }, PX);
  /* From page pixel 2.9 (screen pixel 2) to 7.22 (into screen pixel 5), and from 4.4 (screen pixel 3) to 7.28 (into 5). */
  assert.equal(part.width, 4);
  assert.equal(part.height, 3);
  assert.deepEqual([...part.data.subarray(0, 4)], [2, 3, 0, 255]);
  const last = (part.height * part.width - 1) * 4;
  assert.deepEqual([...part.data.subarray(last, last + 4)], [5, 5, 0, 255]);
  const whole = cutOut({ width: size, height: size, data }, { x: 2, y: 3, width: 4, height: 2 }, 1);
  assert.equal(whole.width, 4);
  assert.equal(whole.height, 2);
  assert.deepEqual([...whole.data.subarray(0, 4)], [2, 3, 0, 255]);
});
