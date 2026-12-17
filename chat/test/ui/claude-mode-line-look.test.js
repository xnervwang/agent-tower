// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for how the auto mode line at the top of a Claude Code page's message box is laid out and coloured, as Claude
 * Code's panel draws its notice lines in its new look (media/claude-permission-mode.js, claude-permission-mode.css):
 * the title apart from the rest of the words with a dot drawn between them, Learn more and the link after the words;
 * the sign in the panel's blue, Learn more a bordered button floated to the end of the words' last line, the × in the
 * quiet ink, and in a high contrast theme the line a box of its own laid over the message box's edge.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const PM = require('../../media/claude-permission-mode.js');

const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'claude-permission-mode.css'), 'utf8');

/* ---------- the line's parts ---------- */

/* Just enough of a document for create(). */
class Node {
  constructor(tag, text) { this.tagName = tag; this.kids = []; this.attrs = {}; this.listeners = {}; this.text = text || ''; this.dataset = {}; this.parent = null; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k]; }
  append(...cs) { for (const c of cs) { c.parent = this; this.kids.push(c); } }
  prepend(c) { c.parent = this; this.kids.unshift(c); }
  replaceChildren(...cs) { this.kids = []; this.append(...cs); }
  remove() { if (this.parent) this.parent.kids = this.parent.kids.filter((k) => k !== this); this.parent = null; }
  addEventListener(k, fn) { (this.listeners[k] = this.listeners[k] || []).push(fn); }
  fire(k) { for (const fn of this.listeners[k] || []) fn({ preventDefault() {} }); }
  get textContent() { return this.text + this.kids.map((k) => k.textContent).join(''); }
  set textContent(v) { this.kids = []; this.text = String(v); }
  all(pred, out = []) { for (const c of this.kids) { if (pred(c)) out.push(c); c.all(pred, out); } return out; }
}
const el = (tag, cls, text) => { const n = new Node(tag, text); n.className = cls || ''; return n; };
const icon = (name) => el('i', `codicon codicon-${name}`);
const one = (root, cls) => root.all((n) => (` ${n.className} `).includes(` ${cls} `))[0];
const classes = (n) => n.kids.map((k) => k.className);

/* A page whose conversation is empty and in auto mode, with the line for auto mode as the default. */
function line() {
  const form = el('form', 'composer');
  const pm = PM.create({ el, icon, form, store: null, mode: () => 'auto', empty: () => true, media: () => null, observe: () => {} });
  pm.onAuto({ auto: { nudge: '', noticeSeen: false, fromDefaultFallback: true, available: 'available' }, mode: 'auto' });
  return { pm, box: () => one(form, 'cl-mode-line') };
}

test('the words are the title, a drawn dot, a typed one for copying and the rest, and read as the line\'s text', () => {
  const p = line();
  const words = one(p.box(), 'cl-mode-line-words');
  assert.deepEqual(classes(words), ['cl-mode-line-head', 'cl-mode-line-dot', 'cl-mode-line-dot-typed', 'cl-mode-line-clause']);
  assert.deepEqual(words.kids.map((k) => k.textContent), ['Auto mode is now the default', ' ', '· ', PM.WORDS.line]);
  assert.equal(one(words, 'cl-mode-line-dot-typed').getAttribute('aria-hidden'), 'true', 'the typed dot is not read out');
  assert.equal(words.textContent, PM.textOf({ title: 'Auto mode is now the default' }, false));
  one(p.box(), 'cl-mode-line-more').fire('click');
  const more = one(p.box(), 'cl-mode-line-words');
  assert.equal(one(more, 'cl-mode-line-clause').textContent, PM.WORDS.more, 'Learn more puts the description after the dot');
  assert.equal(more.textContent, PM.textOf({ title: 'Auto mode is now the default' }, true));
});

test('Learn more goes after the words, and with the description the link goes after it in the same place', () => {
  const p = line();
  const text = one(p.box(), 'cl-mode-line-text');
  assert.deepEqual(classes(text), ['cl-mode-line-words', 'cl-mode-line-actions']);
  assert.deepEqual(classes(one(text, 'cl-mode-line-actions')), ['cl-mode-line-more']);
  one(p.box(), 'cl-mode-line-more').fire('click');
  const shown = one(p.box(), 'cl-mode-line-actions');
  assert.deepEqual(classes(shown), ['cl-mode-line-more', 'cl-mode-line-link']);
  assert.deepEqual(shown.kids.map((k) => k.textContent), ['Show less', 'Permission modes']);
  assert.deepEqual(classes(p.box()), ['codicon codicon-info', 'cl-mode-line-text', 'cl-mode-line-close'], 'the sign, the words and the ×');
});

/* ---------- the style sheet ---------- */

/* Each rule of `css` (no nested rules): selector text -> { property: value }, rules for the same selector merged. */
function rulesOf(css) {
  const out = new Map();
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].trim().replace(/\s+/g, ' ');
    const decl = out.get(sel) || {};
    for (const d of m[2].split(';')) {
      const i = d.indexOf(':');
      if (i > 0) decl[d.slice(0, i).trim()] = d.slice(i + 1).trim().replace(/\s+/g, ' ');
    }
    out.set(sel, decl);
  }
  return out;
}
const RULES = rulesOf(CSS);
const rule = (sel) => RULES.get(sel) || {};

test('the line sits 8px under its top and 11px in, in the panel\'s notice size on lines 1.65 high, its sign 16px in the panel\'s blue', () => {
  const r = rule('.cl-mode-line');
  assert.equal(r.padding, '8px 6px 8px 11px');
  assert.equal(r['line-height'], '1.65');
  assert.equal(r['font-size'], 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)', 'the panel\'s secondary size: 12px at the chat\'s 13px');
  assert.equal(r['--cl-info-mark'], 'oklab(from #4a63af .72 a b)', 'the banner tint at a lightness of .72 in a dark theme');
  assert.deepEqual([r['max-height'], r['overflow-y']], ['calc((100vh - 60px) * .45)', 'auto'], 'at most 45% of the room over the message box, then it scrolls');
  assert.equal(rule('body.vscode-light .cl-mode-line, body.vscode-high-contrast-light .cl-mode-line')['--cl-info-mark'], '#4a63af', 'the tint itself in a light one');
  const sign = rule('.cl-mode-line > .codicon-info');
  assert.deepEqual([sign['font-size'], sign.color, sign['margin-top']], ['16px', 'var(--cl-info-mark)', '2px']);
  assert.equal(rule('.cl-mode-line-head')['font-weight'], '500');
  assert.match(rule('.cl-mode-line-head').color, /^var\(--cc-ink-strong\b/);
});

test('Learn more is a bordered button floated to the right end of the words\' last line, under the ×\'s room', () => {
  const b = rule('.cl-mode-line-more');
  assert.equal(b.float, 'inline-end');
  assert.equal(b.margin, '1px 4px calc(1lh - 23px) 10px', '4px from the words\' end, 10px after the words, on the line\'s height');
  assert.equal(b.padding, 'max(0px, 10px - .5lh) 8px');
  assert.deepEqual([b['font-weight'], b['line-height'], b['border-radius']], ['500', '1.45', '4px']);
  assert.match(b.border, /^1px solid var\(--at-hairline-strong\b/);
  assert.match(b.background, /^var\(--at-fill-control\b/);
  assert.match(b.color, /^var\(--cc-ink-strong\b/);
  assert.equal(rule('body.vscode-light .cl-mode-line-more').background, 'var(--at-raised)', 'on the raised surface in a light theme');
  assert.match(rule('body.vscode-high-contrast .cl-mode-line-more:hover')['border-color'], /focusBorder/);
  const text = rule('.cl-mode-line-text');
  assert.equal(text['margin-inline-end'], '-30px', 'the words run under the × after their first line');
  const room = rule('.cl-mode-line-text::before');
  assert.deepEqual([room.float, room.width, room.height], ['inline-end', '24px', '1lh'], 'and keep its room on that line');
  assert.equal(rule('.cl-mode-line-actions').display, 'inline');
  assert.equal(rule('.cl-mode-line-actions:has(> .cl-mode-line-link)').display, 'block', 'with the link, Learn more and the link go under the words');
  const link = rule('.cl-mode-line-link');
  assert.equal(link.color, 'var(--cl-quiet-on-fill)');
  assert.match(link['text-decoration'], /^underline /);
});

test('the × is in the quiet ink, centred on the first line, and stays while the words scroll', () => {
  const x = rule('.cl-mode-line-close');
  assert.match(x.color, /^var\(--cc-quiet\b/);
  assert.equal(x['margin-block'], 'calc(.5lh - 10px)');
  assert.equal(x.padding, '2px 4px');
  assert.deepEqual([x.position, x.top], ['sticky', '-4px'], 'and stays in sight while long words scroll');
});

test('in a high contrast theme the line is a box of its own over the message box\'s edge, the box\'s own edge under it', () => {
  const r = rule('body.vscode-high-contrast .cl-mode-line');
  assert.equal(r.margin, '-1px -1px 1px', 'laid over the message box\'s edge, the box\'s top edge under it');
  assert.match(r.border, /^1px solid var\(--at-hairline-strong\b/, 'the contrast border over it and at its sides');
  assert.equal(r['border-bottom'], 'none', 'no edge of its own under it: the message box\'s edge, drawn from the line\'s bottom edge (::before)');
  assert.equal(rule('body.vscode-high-contrast #composer:has(> .cl-mode-line)::before')['border-color'], 'inherit', 'the focus colour while the focus is in the box');
  assert.equal(r['border-radius'], 'var(--at-radius, 8px) var(--at-radius, 8px) 0 0');
});

/* ---------- the panel's blue ---------- */

/* sRGB 0..255 -> OKLab, and back. */
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const gam = (c) => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
function toOklab([r, g, b]) {
  const [R, G, B] = [r, g, b].map(lin);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
}
function fromOklab([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s]
    .map((c) => Math.round(Math.min(255, Math.max(0, gam(c)))));
}

test('the sign\'s colour in a dark theme works out to the panel\'s blue, 132,161,242', () => {
  const [, a, b] = toOklab([0x4a, 0x63, 0xaf]);
  const got = fromOklab([0.72, a, b]);
  assert.ok(got.every((v, i) => Math.abs(v - [132, 161, 242][i]) <= 1), `oklab(from #4a63af .72 a b) is ${got}`);
});
