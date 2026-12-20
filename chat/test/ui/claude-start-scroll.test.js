// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page's empty page scrolling as the Claude Code panel's new look's column does once what it holds does
 * not fit (media/claude-start-scroll.css, media/claude-start-scroll.js): a lane of 8px at each side kept whether or not
 * it scrolls and 8px inside it, the column's bar (track 6px short of the ends, thumb 2px inside its lane, corners of 4px,
 * at least 24px, the text colour in forced colours), its ends fading while there is more past them, none in a high
 * contrast theme; data-overflows while its content is taller than its box, the pointer taken only then; the parts that
 * chat.css widened by the column's room themselves sized inside it, so that a page that fits is laid out as before. An
 * OpenCode or a Codex page is not touched.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const S = require('../../media/claude-start-scroll.js');
const { rulesOf, of, specificity, compare, topLevel } = require('./css-rules');
const { at } = require('./page-order');
const { FOLDERS } = require('../../src/ui/page-files');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (folder, file) => fs.readFileSync(path.join(ROOT, ...FOLDERS[folder], file), 'utf8');
const SCRIPT_FILE = path.join(ROOT, 'media', 'claude-start-scroll.js');
const SHEET = read('media', 'claude-start-scroll.css');
const RULES = rulesOf(SHEET);
const CHAT = rulesOf(chatText.style());

const PAGE = 'body[data-agent="Claude Code"]';
const BOX = `${PAGE} #welcome`;
const FORCED = '@media (forced-colors: active)';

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
/* The px taken off 100% in a width `min(Apx, calc(100% - Bpx))` or `min(Aem, 100%)`: [A with its unit, B]. */
function widthOf(v) {
  const m = /^min\(([\d.]+(?:px|em)), (?:calc\(100% - ([\d.]+)px\)|100%)\)$/.exec(v || '');
  assert.ok(m, `a width this check reads: ${v}`);
  return [m[1], Number(m[2] || 0)];
}

/* A box of a fake page: its sizes, its attributes and its parts. */
class Box {
  constructor(parts = []) { this.scrollHeight = 100; this.clientHeight = 100; this.attrs = new Set(); this.children = parts; }
  hasAttribute(k) { return this.attrs.has(k); }
  toggleAttribute(k, on) { if (on) this.attrs.add(k); else this.attrs.delete(k); this.toggles = (this.toggles || 0) + 1; return on; }
}
function observers() {
  const made = { resize: [], mutation: [] };
  class Resize {
    constructor(cb) { this.cb = cb; this.targets = []; made.resize.push(this); }
    observe(t) { this.targets.push(t); }
    disconnect() { this.targets = []; }
  }
  class Mutation {
    constructor(cb) { this.cb = cb; made.mutation.push(this); }
    observe(t, o) { this.target = t; this.options = o; }
  }
  return { made, Resize, Mutation };
}

test('data-overflows is on the empty page while what it holds is taller than its box, and only then', () => {
  const parts = [{ id: 'words' }, { id: 'learn' }];
  const box = new Box(parts);
  const o = observers();
  const f = S.follow(box, o.Resize, o.Mutation);
  assert.ok(f);
  assert.equal(box.hasAttribute(S.ATTR), false, 'not while it fits');
  assert.deepEqual(o.made.resize[0].targets, [box, ...parts], 'the box and each part are watched for their size');
  box.scrollHeight = 288; box.clientHeight = 204;
  o.made.resize[0].cb([]);
  assert.equal(box.hasAttribute(S.ATTR), true, 'set once it holds more than it shows');
  const toggles = box.toggles;
  o.made.resize[0].cb([]);
  assert.equal(box.toggles, toggles, 'left alone while it stays so');
  box.clientHeight = 288;
  o.made.resize[0].cb([]);
  assert.equal(box.hasAttribute(S.ATTR), false, 'gone once it fits again');
  assert.equal(S.ATTR, 'data-overflows');
});

test('a part that comes or goes is watched too, and the empty page looked at again', () => {
  const box = new Box([{ id: 'words' }]);
  const o = observers();
  S.follow(box, o.Resize, o.Mutation);
  assert.deepEqual(o.made.mutation[0].options, { childList: true });
  assert.equal(o.made.mutation[0].target, box);
  const offer = { id: 'offer' };
  box.children = [box.children[0], offer];
  box.scrollHeight = 300; box.clientHeight = 200;
  o.made.mutation[0].cb([]);
  assert.deepEqual(o.made.resize[0].targets.map((x) => x.id || 'box'), ['box', 'words', 'offer']);
  assert.equal(box.hasAttribute(S.ATTR), true);
});

test('without the empty page or a ResizeObserver it does nothing', () => {
  const o = observers();
  assert.equal(S.follow(null, o.Resize, o.Mutation), null);
  assert.equal(S.follow(new Box(), undefined, o.Mutation), null);
  assert.equal(o.made.resize.length, 0);
});

test('the page starts it on a Claude Code page only', () => {
  const code = fs.readFileSync(SCRIPT_FILE, 'utf8');
  for (const agent of ['Claude Code', 'OpenCode', 'Codex']) {
    const o = observers();
    const box = new Box();
    const win = { document: { body: { dataset: { agent } }, getElementById: (k) => (k === 'welcome' ? box : null) }, ResizeObserver: o.Resize, MutationObserver: o.Mutation };
    win.self = win;
    vm.runInNewContext(code, win);
    assert.equal(typeof win.ClaudeStartScroll.follow, 'function', agent);
    assert.equal(o.made.resize.length, agent === 'Claude Code' ? 1 : 0, agent);
  }
});

test('the sheet loads after chat.css, whose rules for the empty page and its parts it replaces', () => {
  assert.ok(at('claude-start-scroll.css') > at('chat.css'));
  assert.ok(at('claude-start-scroll.js') >= 0 && at('claude-start-scroll.js') < at('chat.js'));
});

test('the empty page scrolls in the column\'s lanes: 8px at each side kept always, 8px inside them', () => {
  const d = of(RULES, BOX);
  assert.equal(d['overflow-y'], 'auto');
  assert.equal(d['scrollbar-gutter'], 'stable both-edges');
  assert.equal(d['padding-inline'], '8px');
  assert.equal(d['scroll-padding-block'], '20px 40px');
  /* VS Code's standard scrollbar-color on the page would draw the system's bar in place of the drawn one. */
  assert.equal(d['scrollbar-color'], 'auto');
  assert.deepEqual(of(RULES, `${BOX}::-webkit-scrollbar`), { width: '8px' });
  assert.deepEqual(of(RULES, `${BOX}::-webkit-scrollbar-track`), { 'margin-block': '6px' });
  assert.deepEqual(of(RULES, `${BOX}::-webkit-scrollbar-thumb`), { 'min-height': '24px', border: '2px solid transparent', 'border-radius': '4px', 'background-clip': 'padding-box' });
  assert.deepEqual(of(rulesIn(SHEET, FORCED), `${BOX}::-webkit-scrollbar-thumb`), { 'background-color': 'CanvasText' });
  /* It wins over chat.css's rule for the empty page, whose padding at the sides was 0. */
  const base = CHAT.find((r) => r.selector === '#welcome' && r.decl.padding);
  assert.equal(base.decl.padding, '8px 0');
  assert.ok(compare(specificity(BOX), specificity(base.selector)) > 0);
});

test('its ends fade as the column\'s do while there is more past them, and not in a high contrast theme', () => {
  const d = of(RULES, BOX);
  assert.equal(d['mask-image'], 'linear-gradient(var(--fade-clear), black var(--fade-top) calc(100% - var(--fade-bottom)), var(--fade-clear))');
  assert.equal(d['animation-name'], 'cc-start-fade-top, cc-start-fade-bottom');
  assert.equal(d['animation-timeline'], 'scroll(self), scroll(self)');
  assert.equal(d['animation-range'], '1px calc(100% + 1px), 0 calc(100% - 1px)');
  assert.match(SHEET, /@keyframes cc-start-fade-top \{\s*0%, to \{ --fade-top: 16px; --fade-clear: transparent; \}/);
  assert.match(SHEET, /@keyframes cc-start-fade-bottom \{\s*0%, to \{ --fade-bottom: 24px; --fade-clear: transparent; \}/);
  assert.deepEqual(of(RULES, `body.vscode-high-contrast${PAGE.slice(4)} #welcome`), { 'mask-image': 'none' });
});

test('it takes the pointer only while it holds more than it shows', () => {
  assert.deepEqual(of(RULES, `${BOX}[data-overflows]`), { 'pointer-events': 'auto' });
  assert.equal(of(RULES, BOX)['pointer-events'], undefined);
  assert.equal(of(CHAT, '#welcome')['pointer-events'], 'none');
});

test('the parts chat.css widened by the column\'s room are as wide as before inside it', () => {
  /* The empty page's content was the page's width W; it is now W less 32px (two lanes of 8px and 8px inside each). */
  const ROOM = 32;
  const recentWas = widthOf(of(CHAT, '#recent').width);
  const recentNow = widthOf(of(RULES, `${PAGE} #recent`).width);
  assert.equal(recentNow[0], recentWas[0]);
  assert.equal(recentNow[1] + ROOM, recentWas[1]);
  const lineWas = widthOf(of(CHAT, '#welcome p')['max-width']);
  const lineNow = widthOf(of(RULES, `${PAGE} #welcome p`)['max-width']);
  assert.equal(lineNow[0], lineWas[0]);
  assert.equal(lineNow[1] + ROOM, lineWas[1]);
  const learnWas = widthOf(of(CHAT, '#learn').width);
  const learnNow = widthOf(of(RULES, `${PAGE} #learn`).width);
  assert.equal(learnNow[0], learnWas[0]);
  assert.equal(learnNow[1] + ROOM, learnWas[1]);
  for (const sel of [`${PAGE} #recent`, `${PAGE} #welcome p`, `${PAGE} #learn`]) {
    const base = CHAT.find((r) => r.selector === sel.slice(PAGE.length + 1));
    assert.ok(compare(specificity(sel), specificity(base.selector)) > 0, sel);
  }
});

test('every rule is for a Claude Code page: an OpenCode or a Codex page is not touched', () => {
  const heads = [...SHEET.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).filter((h) => !h.startsWith('@') && !/^(\d+%|to|from)(,|\s|$)/.test(h));
  assert.ok(heads.length >= 8, heads.join('\n'));
  for (const h of heads) for (const sel of topLevel(h)) assert.match(sel.trim(), /^body(\.vscode-high-contrast)?\[data-agent="Claude Code"\] /, sel);
});
