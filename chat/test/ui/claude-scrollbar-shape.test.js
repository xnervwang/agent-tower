// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The shape of a Claude Code or OpenCode page's log bar and of its model popup's list's bar, as the Claude Code panel's
 * new look shapes the bar beside its conversation and the one of its list of models (media/claude-scrollbar-colors.css,
 * the model list's in media/claude-look.css):
 * the log's 10px lane (chat.css), its track 4px short of the log's top and bottom, its thumb drawn 6px wide against the
 * lane's left side, 2px clear of the track's ends and 4px of the lane's right, its corners 3px round, never shorter than
 * 32px, in forced colours the text colour on the page's; the model list's thumb drawn 4px wide, 2px from its 9px
 * lane's right. No rule of the page's sheets that wins over the thumb's draws its background under its clear border.
 * A Codex page keeps VS Code's bars.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare } = require('./css-rules');
const { at } = require('./page-order');
const { STYLES, FOLDERS } = require('../../src/ui/page-files');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (folder, file) => fs.readFileSync(path.join(ROOT, ...FOLDERS[folder], file), 'utf8');
const SHEET = read('media', 'claude-scrollbar-colors.css');
const CHAT_CSS = chatText.style();
const LOOK = read('media', 'claude-look.css');

const PAGE = 'body[data-look="panel"]';
const TRACK = `${PAGE} #log::-webkit-scrollbar-track`;
const THUMB = `${PAGE} #log::-webkit-scrollbar-thumb`;
const HELD = `${PAGE} #log::-webkit-scrollbar-thumb:active`;
const MODELS = `${PAGE} #modelMenu > .model-list`;
const FORCED = '@media (forced-colors: active)';

/* The bar beside the panel's conversation, read off its new look in a window of the same size: the thumb's visible
   part 6px wide, 4px from the lane's right, 6px from the top and the bottom of the scroller; the model list's thumb
   4px wide, 2px from its lane's right. */
const PANEL = Object.freeze({ log: { lane: 10, width: 6, right: 4, ends: 6, round: 3 }, models: { lane: 9, width: 4, right: 2 } });

/* The rules inside the at-rule block whose prelude is `prelude`, as rulesOf gives them. */
function rulesIn(css, prelude) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const start = text.indexOf(`${prelude} {`);
  if (start < 0) return [];
  const open = text.indexOf('{', start);
  let depth = 1, j = open + 1;
  while (j < text.length && depth) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
  return rulesOf(text.slice(open + 1, j - 1));
}
/* A length in px: `0`, `Npx`, or `calc(Apx + Bpx)`. */
function px(v) {
  const s = String(v || '').trim();
  if (s === '0') return 0;
  const c = s.match(/^calc\((-?[\d.]+)px \+ (-?[\d.]+)px\)$/);
  if (c) return Number(c[1]) + Number(c[2]);
  const m = s.match(/^(-?[\d.]+)px$/);
  if (m) return Number(m[1]);
  throw new Error(`not a length this check reads: ${v}`);
}
/* The four sides of a border-width value, top right bottom left. */
function sides(v) {
  const p = String(v).trim().split(/\s+(?![^(]*\))/).map(px);
  return [p[0], p[1] ?? p[0], p[2] ?? p[0], p[3] ?? p[1] ?? p[0]];
}
/* The horizontal radii of a border-radius value, top-left top-right bottom-right bottom-left, and the vertical ones. */
function radii(v) {
  const [h, w = h] = String(v).split('/').map((x) => x.trim());
  const four = (x) => { const p = x.split(/\s+(?![^(]*\))/).map(px); return [p[0], p[1] ?? p[0], p[2] ?? p[0], p[3] ?? p[1] ?? p[0]]; };
  return { h: four(h), v: four(w) };
}

const TOP = rulesOf(SHEET);
const thumb = of(TOP, THUMB);

test('the log keeps chat.css\'s 10px lane without arrows, the room the log\'s scrollbar takes, and no other sheet changes it', () => {
  const chat = rulesOf(CHAT_CSS);
  assert.equal(of(chat, '#log::-webkit-scrollbar').width, `${PANEL.log.lane}px`);
  assert.equal(of(chat, '#log::-webkit-scrollbar-button').display, 'none');
  assert.equal(of(chat, '#log')['scrollbar-gutter'], 'stable');
  for (const [folder, file] of STYLES.filter(([f]) => f === 'media' || f === 'rows')) {
    if (file === 'chat.css') continue;
    const set = rulesOf(chatText.sheet(file) ?? read(folder, file)).filter((r) => /#log::-webkit-scrollbar$/.test(r.selector) && ('width' in r.decl || 'height' in r.decl));
    assert.deepEqual(set.map((r) => r.selector), [], `${file} sets the log's lane`);
  }
});

test('the log\'s track stops 4px short of its ends and its thumb\'s clear border is 2px at the ends and 4px at the right', () => {
  assert.deepEqual(of(TOP, TRACK), { 'margin-block': '4px' });
  assert.equal(thumb.border, '2px solid transparent');
  assert.deepEqual(sides(thumb['border-width']), [2, 4, 2, 0]);
  assert.equal(thumb['background-clip'], 'padding-box');
  assert.equal(thumb['min-height'], '32px');
});

test('so the log\'s thumb is drawn 6px wide, 4px from the lane\'s right and 6px from the log\'s top and bottom, its corners 3px round, as the panel\'s', () => {
  const [top, right, bottom, left] = sides(thumb['border-width']);
  const track = px(of(TOP, TRACK)['margin-block']);
  assert.equal(PANEL.log.lane - left - right, PANEL.log.width);
  assert.equal(right, PANEL.log.right);
  assert.equal(track + top, PANEL.log.ends);
  assert.equal(track + bottom, PANEL.log.ends);
  /* The corners of what is drawn: each outer radius less the border beside it. */
  const r = radii(thumb['border-radius']);
  assert.deepEqual([r.h[0] - left, r.h[1] - right, r.h[2] - right, r.h[3] - left], Array(4).fill(PANEL.log.round));
  assert.deepEqual([r.v[0] - top, r.v[1] - top, r.v[2] - bottom, r.v[3] - bottom], Array(4).fill(PANEL.log.round));
});

test('in forced colours the log\'s thumb is the text colour and its border the page\'s', () => {
  assert.deepEqual(of(rulesIn(SHEET, FORCED), THUMB), { 'background-color': 'CanvasText', 'border-color': 'Canvas' });
});

test('no rule of the page\'s sheets that wins over the log\'s thumb draws its background under the clear border', () => {
  assert.ok(at('claude-scrollbar-colors.css') > at('chat.css'), 'the sheet after chat.css');
  const mine = specificity(THUMB);
  for (const [folder, file] of STYLES.filter(([f]) => f === 'media' || f === 'rows')) {
    for (const r of rulesOf(read(folder, file))) {
      if (!/#log::-webkit-scrollbar-thumb(:\w+)?$/.test(r.selector) || r.selector === THUMB) continue;
      const wins = compare(specificity(r.selector), mine) > 0 || (compare(specificity(r.selector), mine) === 0 && at(file) > at('claude-scrollbar-colors.css'));
      if (!wins) continue;
      assert.ok(!('background' in r.decl) && !('background-clip' in r.decl), `${file}: ${r.selector} sets ${Object.keys(r.decl).join(', ')}`);
    }
  }
  /* chat.css's rules for the thumb, which use the shorthand, are less specific. */
  for (const sel of ['#log::-webkit-scrollbar-thumb', '#log::-webkit-scrollbar-thumb:hover']) {
    assert.ok(of(rulesOf(CHAT_CSS), sel).background, `chat.css colours ${sel}`);
    assert.ok(compare(specificity(sel), mine) < 0, `${sel} under ${THUMB}`);
  }
  assert.deepEqual(Object.keys(of(TOP, HELD)), ['background-color']);
});

test('the model popup\'s list\'s thumb is drawn 4px wide, 2px from its 9px lane\'s right, as the panel\'s list of models', () => {
  const look = rulesOf(LOOK);
  const lane = px(of(look, `${MODELS}::-webkit-scrollbar`).width);
  const mine = of(look, `${MODELS}::-webkit-scrollbar-thumb`);
  assert.equal(mine.border, '2px solid transparent');
  assert.equal(mine['background-clip'], 'padding-box');
  /* One rule: the border shorthand first, its left side after it. */
  const keys = Object.keys(mine);
  assert.ok(keys.indexOf('border') < keys.indexOf('border-left-width'), keys.join(', '));
  const left = px(mine['border-left-width']), right = 2;
  assert.equal(lane, PANEL.models.lane);
  assert.equal(lane - left - right, PANEL.models.width);
  assert.equal(right, PANEL.models.right);
  /* Its corners stay 2px round on both sides once the borders are taken off. */
  const r = radii(mine['border-radius']);
  assert.deepEqual([r.h[0] - left, r.h[1] - right, r.h[2] - right, r.h[3] - left], [2, 2, 2, 2]);
});

test('the shapes are for a Claude Code or OpenCode page only', () => {
  const text = SHEET.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const sel of [TRACK, THUMB]) assert.ok(text.includes(`${sel} {`), sel);
  for (const r of [...TOP, ...rulesIn(SHEET, FORCED)]) assert.ok(r.selector.startsWith(PAGE) || /^body[.:]/.test(r.selector), r.selector);
  assert.ok(LOOK.replace(/\/\*[\s\S]*?\*\//g, '').includes(`${MODELS}::-webkit-scrollbar-thumb {`), 'claude-look.css shapes the model list\'s thumb');
});

test('the model list\'s thumb is shaped in one rule of claude-look.css, which no later sheet changes', () => {
  const sel = `${MODELS}::-webkit-scrollbar-thumb`;
  assert.equal(rulesOf(LOOK).filter((r) => r.selector === sel).length, 1);
  for (const [folder, file] of STYLES.filter(([f]) => f === 'media' || f === 'rows')) {
    if (file === 'claude-look.css') continue;
    const set = rulesOf(read(folder, file)).filter((r) => r.selector === sel);
    assert.deepEqual(set.map((r) => Object.keys(r.decl).join(', ')), [], `${file} changes the model list's thumb`);
  }
});
