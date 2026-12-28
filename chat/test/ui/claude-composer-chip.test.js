// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The pill for the editor's selection or file under the message box of a Claude Code or OpenCode page
 * (media/claude-composer-footer.css), drawn as the Claude Code panel's new look draws its selection chip: a fill 20px
 * high with corners of 6px on the row's 26px, the lines or file mark of the panel's own drawn in lines 7px in and 4px
 * before the words, and a 24px × holding the panel's cross. The rules win over chat.css's pill, and none reaches a
 * Codex page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const css = require('./css-rules');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CSS = read('media', 'claude-composer-footer.css');
const CHAT_CSS = chatText.style();
const RULES = css.rulesOf(CSS);
const CHAT_RULES = css.rulesOf(CHAT_CSS);
const of = (selector) => css.of(RULES, selector);
const P = 'body[data-look="panel"]';
const PILL = `${P} #ctxPill`;
/* The panel's marks, as its webview draws them in a 16 by 16 box: Lines, File and X. */
const LINES = 'M3 3.25h10M3 12.75h6M3.5 6.25h9a1 1 0 0 1 1 1v1.5a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-1.5a1 1 0 0 1 1-1z';
const CROSS = 'M3.625 3.62L12.375 12.38M12.375 3.62L3.625 12.38';
const FILE_START = 'M8.631 2.62L6.025 2.62C5.185';
/* The paths in a mark's data URL, and its strokes. */
const mark = (value) => {
  const svg = decodeURIComponent(/url\("data:image\/svg\+xml,(.*)"\)/.exec(value)[1]);
  return { paths: [...svg.matchAll(/d='([^']+)'/g)].map((m) => m[1]), svg };
};

test('the pill is a fill 20px high with corners of 6px on the row\'s 26px, the control\'s fill, edged only in high contrast; one whose item does not go has the edge alone', () => {
  const p = of(PILL);
  assert.deepEqual([p.height, p.padding, p.gap, p['border-radius'], p.background, p.position, p.isolation], ['26px', '0', '0', '0', 'none', 'relative', 'isolate']);
  /* 4px after the model's name, as the panel's chip with the divider before it, and the row's 2px gap after it. */
  assert.equal(p.margin, '0 0 0 2px');
  assert.deepEqual(of(`${PILL}::before`), { content: '""', position: 'absolute', 'z-index': '-1', inset: '3px 0', border: '1px solid transparent', 'border-radius': '6px',
    background: 'var(--at-fill-control)', 'pointer-events': 'none' });
  assert.deepEqual(of('body.vscode-high-contrast[data-look="panel"] #ctxPill::before'), { 'border-color': 'var(--vscode-contrastBorder)' });
  assert.deepEqual(of(`${PILL}:not(.on)::before`), { 'border-color': 'var(--at-hairline-strong)', background: 'none' });
  /* chat.css's round pill and its lit fill give way to these. */
  assert.equal(css.of(CHAT_RULES, '.pill')['border-radius'], '9999px');
  for (const theirs of ['.pill', '.ctx-pill', '.ctx-pill.on', 'button.pill:hover']) assert.ok(css.compare(css.specificity(PILL), css.specificity(theirs)) > 0, theirs);
});

test("the mark is the panel's lines mark for a selection and its file mark for a file, a mark's small size in the chip's quiet ink, 7px in and 4px before the words", () => {
  const m = mark(of(PILL)['--chip-mark']);
  assert.deepEqual(m.paths, [LINES]);
  assert.match(m.svg, /viewBox='0 0 16 16' fill='none' stroke='#000' stroke-width='1\.67' stroke-linecap='round' stroke-linejoin='round'/);
  const f = mark(of(`${PILL}.ctx-file`)['--chip-mark']);
  assert.equal(f.paths.length, 2);
  assert.ok(f.paths[0].startsWith(FILE_START));
  assert.equal(of(PILL)['--chip-icon'], 'clamp(10px, round(down, var(--vscode-chat-font-size, 13px) - 1px, 2px), 16px)');
  assert.equal(of(PILL)['--chip-quiet'], 'color-mix(in srgb, var(--cc-quiet) 70%, var(--cc-primary))');
  const b = of(`${PILL} #addSelection::before`);
  assert.deepEqual([b.content, b.width, b.height, b.margin, b.background, b.mask], ['""', 'var(--chip-icon)', 'var(--chip-icon)', '0 4px 0 7px', 'var(--chip-quiet)', 'var(--chip-mark) center / contain no-repeat']);
  /* Over chat.css's codicon ≡ and file glyph. */
  for (const theirs of ['#addSelection::before', '.ctx-pill.ctx-file #addSelection::before']) assert.ok(css.compare(css.specificity(`${PILL} #addSelection::before`), css.specificity(theirs)) > 0, theirs);
  assert.deepEqual(of(`${PILL} #addSelection`), { height: '26px', padding: '0', 'line-height': '26px', color: 'inherit' });
  assert.deepEqual(of(`${PILL}:has(> .ctx-drop[hidden]) #addSelection`), { 'padding-right': '8px' }, 'room after the words where there is no ×');
});

test("the × is a 24px button with corners of 7px by 8px holding the panel's cross in the quiet ink, lit inside its padding under the pointer", () => {
  const x = of(`${PILL} .ctx-drop`);
  assert.deepEqual([x.width, x.height, x.padding, x['margin-right'], x['border-radius'], x['background-clip'], x.color, x['font-size']],
    ['24px', '24px', '4px 3px', '-1px', '7px / 8px', 'content-box', 'var(--chip-quiet)', '0']);
  const c = of(`${PILL} .ctx-drop::before`);
  assert.deepEqual(mark(c.mask.replace(/ center \/ contain no-repeat$/, '')).paths, [CROSS]);
  assert.deepEqual([c.width, c.height, c.background], ['var(--chip-icon)', 'var(--chip-icon)', 'currentColor']);
  assert.deepEqual(of(`${PILL} .ctx-drop:hover`), { 'background-color': 'var(--at-fill-hover)', color: 'var(--cc-primary)' });
  assert.deepEqual(of('body.vscode-high-contrast[data-look="panel"] #ctxPill .ctx-drop:hover:not(:focus-visible)'), { outline: '1px dashed var(--at-accent)', 'outline-offset': '-4px' });
  assert.ok(css.compare(css.specificity(`${PILL} .ctx-drop`), css.specificity('.ctx-drop')) > 0);
  assert.match(CHAT_CSS, /\[hidden\] \{\n\s*display: none !important;/, 'a hidden × stays hidden though the rule makes the button a flex box');
});
