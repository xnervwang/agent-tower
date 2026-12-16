// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The contrast of the colours of code on a Claude Code or OpenCode page (media/claude-card-diff.js followThemeColors,
 * with fitted and groundOf), as the Claude Code panel's new look weighs them before it sets them: each colour of a
 * kind, the theme's or the page's own, and the text of code's, against the page's background under its well. One that
 * stands out 4.5 times or more is set as it is, one from 1.5 up to that is taken towards black or white a twentieth of
 * the way at a time until it does, and one under 1.5 gives way to the colour of the text around it. The cards, the
 * call rows and the code blocks all take these colours.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CD = require('../../media/claude-card-diff.js');
const { fakeEl } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-card-diff.css'), 'utf8');
const LOOK = fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8');
const CHAT_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

/* The custom properties the block of `css` for selector `sel` declares. */
function declared(css, sel) {
  const i = css.indexOf(`\n${sel} {`);
  assert.ok(i >= 0, `the block for ${sel}`);
  const block = css.slice(css.indexOf('{', i) + 1, css.indexOf('}', i));
  return new Map([...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}
const DARK = declared(CSS, 'body');
const LIGHT = new Map([...DARK, ...declared(CSS, 'body.vscode-light, body.vscode-high-contrast-light')]);
/* A ground from the page's background and well, as groundOf reads them. */
const groundFrom = (bg, well) => CD.groundOf({ getComputedStyle: () => ({ getPropertyValue: (k) => ({ '--at-bg': bg, '--cc-code-well': well })[k] || '' }) }, {});
const LIGHT_TAB = groundFrom('#ffffff', '#00000008');
const DARK_TAB = groundFrom('#1f1f1f', '#ffffff0b');
const rgb = (g) => g.map((v) => Math.round(v * 255));

/*
 * A page whose body has the custom properties `sheet` gives it, under its inline style, read the way a browser reads
 * them (a var() of another property put in); its window has a canvas that reads a colour's name as hex unless
 * `canvas` is false. answer(colors) gives the extension's answer to the page's last ask; change() is a change of theme.
 */
function page(sheet, { canvas = true } = {}) {
  const body = fakeEl('body');
  body.dataset.vscodeThemeId = 'Some Theme';
  const inline = new Map();
  body.style = { setProperty: (k, v) => { inline.set(k, String(v)); }, removeProperty: (k) => { inline.delete(k); } };
  const value = (k, seen = []) => {
    const raw = inline.has(k) ? inline.get(k) : sheet.get(k);
    if (raw === undefined || seen.includes(k)) return '';
    return raw.replace(/var\((--[\w-]+)\)/g, (_, name) => value(name, [...seen, k]));
  };
  const NAMES = { green: '#008000', maroon: '#800000' };
  class OffscreenCanvas {
    getContext() {
      let fill = '#000000';
      return { get fillStyle() { return fill; }, set fillStyle(v) { const s = String(v).toLowerCase(); if (/^#[0-9a-f]{6}$/.test(s)) fill = s; else if (NAMES[s]) fill = NAMES[s]; } };
    }
  }
  const view = { getComputedStyle: (e) => ({ getPropertyValue: (k) => (e === body ? ` ${value(k)}` : '') }) };
  if (canvas) view.OffscreenCanvas = OffscreenCanvas;
  const sent = [];
  let hear = null;
  let changed = null;
  class Observer { constructor(fn) { changed = fn; } observe() {} disconnect() {} }
  CD.followThemeColors({ doc: { body, defaultView: view }, post: (m) => sent.push(m), listen: (fn) => { hear = fn; }, Observer });
  return {
    inline, value, sent,
    answer: (colors) => hear({ type: 'codeColors', ask: sent[sent.length - 1].ask, colors, boldKeywords: false }),
    change: () => changed(),
    set: () => Object.fromEntries([...inline].filter(([k]) => k.startsWith('--cc-code-'))),
  };
}
const withGround = (sheet, bg, well, fg) => new Map([...sheet, ['--at-bg', bg], ['--cc-code-well', well], ['--vscode-editor-foreground', fg]]);
const ALL = (over) => Object.fromEntries(CD.KINDS.filter((k) => k !== 'foreground').map((k) => [k, Object.prototype.hasOwnProperty.call(over, k) ? over[k] : '#000000']));

test('a colour that stands out 4.5 times from the ground is itself, one from 1.5 up is taken towards black or white, one under is the text\'s', () => {
  assert.equal(CD.READABLE, 4.5);
  assert.equal(CD.VISIBLE, 1.5);
  assert.deepEqual(rgb(LIGHT_TAB), [247, 247, 247], 'a light page in a tab: white under 3% black');
  assert.deepEqual(rgb(DARK_TAB), [41, 41, 41], 'a dark page in a tab: its background under 4.3% white');
  assert.equal(CD.fitted(LIGHT_TAB, '#098658'), 'rgb(9, 127, 84)', "Light+'s number, taken towards black a twentieth of the way, as the panel draws it");
  assert.equal(CD.fitted(LIGHT_TAB, '#267f99'), 'rgb(36, 121, 145)');
  assert.equal(CD.fitted(LIGHT_TAB, '#a31515'), '#a31515', 'a colour that stands out enough is itself, written as it was');
  assert.equal(CD.fitted(LIGHT_TAB, '#AF00DB'), '#AF00DB');
  assert.equal(CD.fitted(LIGHT_TAB, '#f0f0f0'), null, 'one that hardly stands out gives way to the text');
  assert.equal(CD.fitted(LIGHT_TAB, '#cccccc'), null, 'just under 1.5');
  assert.equal(CD.fitted(DARK_TAB, '#6a9955'), 'rgb(113, 158, 94)', "Dark+'s comment, taken towards white on a dark ground");
  assert.equal(CD.fitted(DARK_TAB, '#d16969'), 'rgb(214, 120, 120)');
  assert.equal(CD.fitted(DARK_TAB, '#444444'), 'rgb(143, 143, 143)', 'many twentieths of the way');
  assert.equal(CD.fitted(DARK_TAB, '#569cd6'), '#569cd6');
  assert.equal(CD.fitted(DARK_TAB, '#ffffff80'), '#ffffff80', 'a colour that lets the ground through is weighed laid over it');
  assert.equal(CD.fitted(DARK_TAB, '#ffffff30'), 'rgb(151, 151, 151)', 'and taken from what it looks like there');
  for (const [g, c] of [[LIGHT_TAB, '#098658'], [LIGHT_TAB, '#267f99'], [DARK_TAB, '#6a9955'], [DARK_TAB, '#444444'], [DARK_TAB, '#ffffff30']]) {
    const out = CD.fitted(g, c);
    assert.ok(CD.contrastOf(g, CD.channelsOf(out)) >= 4.5, `${c} taken to ${out} stands out enough`);
  }
});

test("the ground is the page's background under its well; none when that cannot be read", () => {
  assert.deepEqual(rgb(groundFrom('#000000', 'transparent')), [0, 0, 0], 'a high contrast page has no well');
  assert.deepEqual(rgb(groundFrom('#181818', '#00000042')), [18, 18, 18], "a dark page in the side bar: its background under the dark well");
  assert.deepEqual(rgb(groundFrom('rgb(31, 31, 31)', 'rgba(255, 255, 255, 0.5)')), [143, 143, 143], 'rgb() and rgba() are read too');
  assert.deepEqual(rgb(groundFrom('#1f1f1f80', '#ffffff')), [255, 255, 255], 'a well that covers the page is the ground');
  assert.equal(groundFrom('#1f1f1f80', '#ffffff0b'), null, 'a page and a well that both let through are no ground');
  assert.equal(groundFrom('', '#ffffff0b'), null, 'nor a background the page does not have');
  assert.equal(groundFrom('oklab(0.2 0 0)', '#ffffff0b'), null, 'nor one in a form not read');
  assert.deepEqual(rgb(groundFrom('#1f1f1f', '')), [31, 31, 31], 'no well is none');
  const side = groundFrom('#fafafd', '#ffffff');
  assert.deepEqual(rgb(side), [255, 255, 255], "a light page in the side bar: the editor's background is its well");
  assert.equal(CD.fitted(side, '#098658'), '#098658', "and there Light+'s number stands out enough as it is, as the panel draws it there");
  assert.equal(CD.fitted(side, '#267f99'), '#267f99');
  assert.equal(CD.groundOf(null, {}), null, 'and no window to read the page in is no ground');
  assert.equal(CD.groundOf({ getComputedStyle: () => { throw new Error('gone'); } }, {}), null);
  assert.deepEqual(CD.channelsOf('#abcd').map((v) => Math.round(v * 255)), [170, 187, 204, 221]);
  assert.deepEqual(CD.channelsOf('rgb(10 20 30 / 50%)').map((v) => Math.round(v * 255)), [10, 20, 30, 128]);
  assert.equal(CD.channelsOf('currentColor'), null);
  assert.equal(CD.channelsOf('rgb(1, 2)'), null);
});

test("the theme's colours are set as they stand out from the page's ground", () => {
  const p = page(withGround(LIGHT, '#ffffff', '#00000008', '#3b3b3b'));
  p.answer(ALL({ number: '#098658', string: '#a31515', comment: '#f0f0f0', keyword: null, type: 'teal' }));
  const set = p.set();
  assert.equal(set['--cc-code-number'], 'rgb(9, 127, 84)', 'a colour that does not stand out enough is taken to one that does');
  assert.equal(set['--cc-code-string'], '#a31515', 'one that does is set as it is');
  assert.equal(set['--cc-code-comment'], 'currentColor', 'one that hardly stands out is the colour of the text');
  assert.equal(set['--cc-code-keyword'], 'currentColor', 'as is a kind the theme leaves uncoloured');
  assert.equal(set['--cc-code-type'], 'currentColor', 'and one not in hex');
  assert.equal(set['--cc-code-control'], '#000000');
  assert.equal(Object.keys(set).length, 26, "the theme's 26 kinds and no other: the text of code keeps the editor's colour, which stands out enough");
  assert.equal(p.value('--cc-code-number'), 'rgb(9, 127, 84)');
});

test("a kind the answer leaves out keeps the page's own colour, weighed the same way, and so does the text of code", () => {
  const p = page(withGround(LIGHT, '#ffffff', '#00000008', '#888888'));
  p.answer({ string: '#a31515' });
  assert.deepEqual(p.set(), {
    '--cc-code-string': '#a31515',
    '--cc-code-primitive': 'rgb(36, 121, 145)',
    '--cc-code-type': 'rgb(36, 121, 145)',
    '--cc-code-number': 'rgb(9, 127, 84)',
    '--cc-code-inserted': 'rgb(9, 127, 84)',
    '--cc-code-foreground': 'rgb(109, 109, 109)',
  }, "Light+'s type and number, and the kinds that take their colours, are taken towards black; the editor's grey text too; the rest of Light+ stands out as it is");
  assert.equal(p.value('--cc-code-comment'), 'green', 'a named colour that stands out enough is left as it is');

  const dim = page(withGround(LIGHT, '#dddddd', 'transparent', '#3b3b3b'));
  dim.answer({});
  assert.equal(dim.set()['--cc-code-comment'], 'rgb(0, 109, 0)', 'a colour named by a word is read as hex and weighed');
  const blind = page(withGround(LIGHT, '#dddddd', 'transparent', '#3b3b3b'), { canvas: false });
  blind.answer({});
  assert.equal(blind.set()['--cc-code-comment'], undefined, 'without a canvas to read it, it is left as it is');
  assert.equal(blind.set()['--cc-code-operator'], undefined, 'and the text colour a kind follows is never weighed');

  const dark = page(withGround(DARK, '#1f1f1f', '#ffffff0b', '#cccccc'));
  dark.answer({});
  assert.deepEqual(dark.set(), { '--cc-code-regexp': 'rgb(214, 120, 120)', '--cc-code-comment': 'rgb(113, 158, 94)' }, "Dark+'s regexp and comment on a dark page in a tab");
  const faint = page(withGround(DARK, '#1f1f1f', '#ffffff0b', '#303030'));
  faint.answer({ ...ALL({}), comment: '#6a9955' });
  assert.equal(faint.set()['--cc-code-foreground'], undefined, "the editor's text colour is kept even where it hardly stands out");
});

test('a change of theme takes back every colour the page set, those worked out from the ground too', () => {
  const p = page(withGround(LIGHT, '#ffffff', '#00000008', '#888888'));
  p.answer({});
  assert.ok(Object.keys(p.set()).length > 0);
  p.change();
  assert.deepEqual(p.set(), {}, "the page's own colours are back until the answer comes");
  assert.equal(p.value('--cc-code-number'), '#098658');
  assert.equal(p.sent.length, 2, 'and the page asks again');
  p.answer({ number: '#098658' });
  assert.equal(p.set()['--cc-code-number'], 'rgb(9, 127, 84)');
  assert.equal(p.set()['--cc-code-type'], 'rgb(36, 121, 145)');
});

test("without the page's style to read, the theme's colours are set as it gives them", () => {
  const body = fakeEl('body');
  const props = {};
  body.style = { setProperty: (k, v) => { props[k] = v; }, removeProperty: (k) => { delete props[k]; } };
  let hear = null;
  const sent = [];
  CD.followThemeColors({ doc: { body }, post: (m) => sent.push(m), listen: (fn) => { hear = fn; } });
  hear({ type: 'codeColors', ask: 1, colors: { number: '#098658', comment: '#f0f0f0' } });
  assert.deepEqual(props, { '--cc-code-number': '#098658', '--cc-code-comment': '#f0f0f0' });
});

test('the page weighs the colours against its own background and well, the cards, the call rows and the code blocks alike', () => {
  assert.match(PAGE, /CD\.followThemeColors\(\{ doc: document, /, "the page's document, whose window reads its style");
  assert.match(CHAT_CSS, /:root \{\n {2}--at-fg: var\(--vscode-foreground\);\n {2}--at-bg: var\(--page-bg\);/, "the page's background");
  for (const sel of ['body:not([data-agent="Codex"])', ':root[data-place="tab"] body.vscode-dark:not([data-agent="Codex"])',
    'body.vscode-light:not([data-agent="Codex"])', 'body.vscode-high-contrast:not([data-agent="Codex"])']) {
    assert.ok(declared(LOOK, sel).has('--cc-well'), `the page's well, ${sel}`);
  }
  assert.equal(DARK.get('--cc-code-well'), 'var(--cc-well, transparent)', "the colours are weighed against the page's well");
  assert.equal(declared(CSS, ':root:not([data-place="tab"]) body.vscode-light').get('--cc-code-well'), 'var(--vscode-editor-background, transparent)',
    "but in a light theme's side bar against the editor's background, the panel's well there");
  for (const k of CD.KINDS) {
    assert.match(CSS, new RegExp(`:is\\(\\.perm-diff\\.cc-card, \\.tool-diff\\.cc-row, \\.md pre code\\) \\.cc-code-${k} \\{ color: var\\(--cc-code-${k}\\); \\}`),
      `the cards, the rows and the code blocks take the colour set for ${k}`);
  }
});
