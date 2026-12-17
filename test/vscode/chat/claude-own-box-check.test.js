// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Checks the judgements the code-block-ink window step makes of your one-line message's box (lib/code-block-ink.js
   boxShape, boxFill, footerBreak) on readings laid out at level 0 and zoomed out to level -2, where a screen pixel is
   1.44 page pixels, and that they agree with chat/media/claude-own-message.css: the words start 12px in, past the 3px
   bar or the plain 1px edge, where the Claude Code panel's 1px edge and 11px start them. Also the compaction line's
   7px waves as a zoomed-out window reads them. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const INK = require('./lib/code-block-ink');
const SP = require('./lib/screen-px');

const ZOOMED = 1 / 0.6944443583488464;
/* A one-line message's box as a Dark 2026 page at level 0 reads it. */
const flat = () => ({ pads: [7, 11, 7, 9], edge: [1, 1, 1, 3], h: 35.5, line: 19.5, first: 19.5, stamped: 19.5,
  bg: 'color(srgb 0.174926 0.231467 0.294361)', want: 'color(srgb 0.174925 0.231467 0.294361)' });
/* The same box zoomed out to level -2: its edges on whole screen pixels, its line and box a little taller. */
const zoomed = () => ({ ...flat(), edge: [SP.edge(1, ZOOMED), SP.edge(1, ZOOMED), SP.edge(1, ZOOMED), SP.edge(3, ZOOMED)], h: 37, first: 20, stamped: 20 });

test('the box at level 0: 7px over and under, 11px after, its words 12px in past the 3px bar, its line and 16px high', () => {
  assert.ok(INK.boxShape(flat(), 1));
  assert.ok(!INK.boxShape({ ...flat(), pads: [7, 11, 7, 8] }, 1), 'words 11px in are not the panel\'s start');
  assert.ok(!INK.boxShape({ ...flat(), h: 33.5 }, 1), 'a box its line and 14px high has lost its edges');
  assert.ok(!INK.boxShape({ ...flat(), edge: [0, 0, 0, 3], h: 33.5 }, 1), 'a box with no top and bottom edge is not the panel\'s');
  assert.ok(!INK.boxShape({ ...flat(), stamped: 21 }, 1), 'its line is as tall as a line with the time\'s box');
  assert.ok(!INK.boxShape(null, 1));
});

test('the box zoomed out to level -2 is held to one screen pixel', () => {
  assert.ok(Math.abs(SP.edge(3, ZOOMED) - 2.88) < 0.01, `the 3px bar is two screen pixels: ${SP.edge(3, ZOOMED)}`);
  assert.ok(INK.boxShape(zoomed(), ZOOMED));
  assert.ok(!INK.boxShape(zoomed(), 1), 'at level 0 the same readings are off');
  assert.ok(!INK.boxShape({ ...zoomed(), h: 40 }, ZOOMED), 'two screen pixels too tall');
});

test('the fill is compared channel by channel to the sixth decimal place', () => {
  const b = flat();
  assert.ok(INK.boxFill(b), 'the page and the formula part in the sixth decimal place only');
  assert.ok(!INK.boxFill({ ...b, bg: 'color(srgb 0.141804 0.198667 0.261882)' }), 'the input background under the blue is not the panel\'s fill');
  assert.ok(!INK.boxFill({ ...b, bg: 'color(srgb 0.174906 0.231467 0.294361)' }), 'two in the fifth decimal place is a different colour');
  assert.ok(INK.sameColour('rgb(18, 19, 20)', 'color(srgb 0.0705882 0.0745098 0.0784314)'));
  assert.ok(!INK.sameColour('rgba(18, 19, 20, 0.5)', 'rgb(18, 19, 20)'), 'the alpha counts');
  assert.deepEqual(INK.channels('oklab(0.8 0 0)'), null);
  assert.ok(!INK.sameColour('', ''));
});

test('the narrow row\'s break before the buttons\' line is 4px, within one screen pixel when zoomed out', () => {
  assert.ok(INK.footerBreak('4px', 1));
  assert.ok(!INK.footerBreak('3.9825px', 1));
  assert.ok(INK.footerBreak('3.9825px', ZOOMED));
  assert.ok(!INK.footerBreak('', ZOOMED));
});

test('the compaction line\'s 7px waves as a window zoomed out to level -2 reads them', () => {
  assert.ok(SP.near(parseFloat('6.9975px'), 7, ZOOMED, 0) && SP.near(33.975, 34, ZOOMED));
  assert.ok(!SP.near(parseFloat('6.9975px'), 7, 1, 0), 'at level 0 a wave is exactly 7px');
  assert.ok(SP.near(parseFloat('7px'), 7, 1, 0));
});

/* The declarations of the rule whose selector is exactly `sel` in claude-own-message.css, as `name: value` pairs. */
function decls(sel) {
  const css = fs.readFileSync(path.join(ROOT, 'chat', 'media', 'claude-own-message.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const at = css.split('}').map((r) => r.split('{')).find(([s]) => s && s.trim() === sel);
  assert.ok(at, `a rule for ${sel}`);
  return Object.fromEntries(at[1].split(';').map((d) => d.trim()).filter(Boolean).map((d) => { const i = d.indexOf(':'); return [d.slice(0, i).trim(), d.slice(i + 1).trim()]; }));
}

test('the sheet starts the words 12px in past the bar, and past the plain edge with the edge setting off', () => {
  const P = 'body:not([data-agent="Codex"])';
  const pad = decls(`${P} .msg.user .user-box`).padding.split(/\s+/).map(parseFloat);
  const edge = decls('body:not(.vscode-high-contrast):not([data-agent="Codex"]) .msg.user .user-box')['border-width'].split(/\s+/).map(parseFloat);
  const box = { pads: pad, edge, line: 19.5, first: 19.5, stamped: 19.5, h: 19.5 + 14 + edge[0] + edge[2] };
  assert.ok(INK.boxShape(box, 1), JSON.stringify(box));
  const off = decls('body:not(.vscode-high-contrast)[data-off~="userMessageEdge"]:not([data-agent="Codex"]) .msg.user:not(.supervisor) .user-box');
  assert.equal(parseFloat(off['border-left-width']) + parseFloat(off['padding-left']), 12);
});
