// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window step cx-tl-cards (test/vscode/chat/lib/cx-timeline-rows.js) reads a change card's preview box, which
 * media/codex-timeline.js opens on an 800 ms timer once the pointer stays on the card's head or on a file's row. The
 * window's page can hold its timers to one wake-up a second, so the box can open up to about 1.8 s after the pointer
 * came: after each of those hovers the step waits for the box to open for that card or row rather than sleeping a
 * fixed time, and it checks the box opened no sooner than the 800 ms and was not open before the pointer came.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const STEP = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'test', 'vscode', 'chat', 'lib', 'cx-timeline-rows.js'), 'utf8');
const PREVIEW_MS = Number((/const PREVIEW_MS = (\d+);/.exec(fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'codex-timeline.js'), 'utf8')) || [])[1]);

/* The source of the step's function `name`, up to the next top-level function or section. */
function body(name) {
  const start = STEP.indexOf(`async function ${name}(`);
  assert.ok(start >= 0, `${name} is in the step`);
  const rest = STEP.slice(start + 1);
  const ends = [rest.search(/\n(?:async )?function /), rest.search(/\n\/\* -{5,}/), rest.search(/\nconst [A-Z_]+ = /)].filter((i) => i >= 0);
  return STEP.slice(start, start + 1 + Math.min(...ends));
}

/* Each hover in `src` that opens a preview box, with the source from it to the step's next read of the page. */
function previewHovers(src) {
  const out = [];
  const re = /await hoverOn\(chat, [^\n]*(?:\.cx-changes-hit|\.changes-file\[)[^\n]*\);/g;
  let m;
  while ((m = re.exec(src))) {
    const from = m.index + m[0].length;
    const read = src.indexOf('chat.evaluate(', from);
    out.push({ hover: m[0], gap: src.slice(from, read < 0 ? src.length : read) });
  }
  return out;
}

test('the preview box opens on an 800 ms timer, the delay the step checks it against', () => {
  assert.equal(PREVIEW_MS, 800);
});

for (const name of ['oneFileCard', 'deletedFilesCard']) {
  test(`${name}: after the pointer comes on the card or its row the box is waited for, not looked for after a fixed sleep`, () => {
    const hovers = previewHovers(body(name));
    assert.ok(hovers.length >= 1, `${name} hovers to open a preview box`);
    for (const h of hovers) {
      assert.doesNotMatch(h.gap, /\bsleep\(/, `no fixed sleep between ${h.hover} and the read`);
      assert.match(h.gap, /^\s*await until\(\(\) => $/, `the step waits until the box has opened after ${h.hover}`);
    }
  });

  test(`${name}: the box is watched opening for the card or row under the pointer, and checked not to open before 800 ms`, () => {
    const src = body(name);
    assert.match(src, /b\.cxFor === (?:c|row)\b/, 'the box counts as open only for the card or row hovered');
    assert.match(src, /new MutationObserver\(/, 'the time the box opens is taken as it opens');
    assert.match(src, /addEventListener\('mouseenter'/, 'the time the pointer came is taken on the card or row');
    assert.match(src, /\.before === false && [\w.]+\.after !== null && [\w.]+\.after >= 790/, 'checked: not open before, opened no sooner than 800 ms');
  });
}
