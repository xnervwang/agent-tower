// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code page follows the Claude Code panel's notice layout: chat.js provides a dock just above and outside
 * the message box, media/claude-permission-mode.js places the auto mode line in that dock, and
 * media/claude-mode-line-dock.css styles the line and message box as one box and hides the line while a menu is open
 * over the message box.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const PM = require('../../media/claude-permission-mode.js');
const { at } = require('./page-order');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const PAGE = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(MEDIA, 'claude-mode-line-dock.css'), 'utf8');

/* The declarations of the rule whose selector is exactly `sel`, as a map of property to value. */
function rule(sel) {
  const flat = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  const got = flat.split('}').map((b) => b.split('{')).find((p) => p.length === 2 && p[0].trim() === sel);
  assert.ok(got, `a rule for ${sel}`);
  return Object.fromEntries(got[1].split(';').map((d) => d.split(':')).filter((d) => d.length >= 2).map(([k, ...v]) => [k.trim(), v.join(':').trim()]));
}

/* Just enough of a document for create(): a dock with the box in it. */
class Node {
  constructor(tag) { this.tagName = tag; this.kids = []; this.attrs = {}; this.listeners = {}; this.dataset = {}; this.parent = null; this.text = ''; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k]; }
  append(...cs) { for (const c of cs) { c.parent = this; this.kids.push(c); } }
  prepend(c) { c.parent = this; this.kids.unshift(c); }
  before(c) { c.parent = this.parent; this.parent.kids.splice(this.parent.kids.indexOf(this), 0, c); }
  replaceChildren(...cs) { this.kids = []; this.append(...cs); }
  remove() { if (this.parent) this.parent.kids = this.parent.kids.filter((k) => k !== this); this.parent = null; }
  addEventListener(k, fn) { (this.listeners[k] = this.listeners[k] || []).push(fn); }
}
const el = (tag, cls, text) => { const n = new Node(tag); n.className = cls || ''; n.text = text || ''; return n; };

test('the page docks the line just before the message box, and the line goes where the page puts it', () => {
  assert.match(PAGE, /window\.ClaudePermissionMode\.create\(\{ el, icon, form,\n[^\n]*\n    place: \(line\) => form\.before\(line\),/, 'chat.js gives the line its place before the box');
  const dock = el('div', 'dock');
  const form = el('form', 'composer');
  dock.append(form);
  const p = PM.create({ el, icon: (n) => el('i', `codicon codicon-${n}`), form, place: (line) => form.before(line), mode: () => 'auto', empty: () => true, store: null });
  p.onAuto({ auto: { nudge: '', noticeSeen: false, fromDefaultFallback: false, available: 'available' }, mode: 'auto' });
  assert.deepEqual(dock.kids.map((k) => k.className), ['cl-mode-line', 'composer'], 'the line in the dock, before the box');
  assert.equal(form.kids.length, 0, 'nothing of it in the box');
  p.onAuto({ auto: { nudge: '', noticeSeen: true, fromDefaultFallback: false, available: 'available' }, mode: 'auto' });
  assert.deepEqual(dock.kids.map((k) => k.className), ['composer'], 'and taken out of the dock when it is removed');
});

test('the sheet comes after the rules for the line inside the box', () => {
  for (const before of ['claude-permission-mode.css', 'claude-footer-marks.css', 'chat.css']) assert.ok(at(before) < at('claude-mode-line-dock.css'), before);
});

test("the line takes the box's edge and corners at its top and sides, and the box under it square corners and a hairline", () => {
  const line = rule('body[data-agent="Claude Code"] #dock > .cl-mode-line');
  assert.deepEqual([line.margin, line.border, line['border-bottom'], line['border-radius'], line.background],
    ['0', '1px solid var(--cl-mode-at-rest, var(--at-hairline-strong))', 'none', '12px 12px 0 0', 'var(--at-raised)']);
  /* The box's edge at rest, as chat.css works it out for #composer (--box-at-rest) and for the trust line over it
     (--cc-trust-at-rest): the page's mark mixed 30% into the raised surface, or the strong hairline in high contrast. */
  assert.equal(rule('body[data-agent="Claude Code"]:not(.vscode-high-contrast) #dock > .cl-mode-line')['--cl-mode-at-rest'],
    'color-mix(in srgb, var(--at-page-mark) 30%, var(--at-raised))', "at rest the line's edge matches the box's edge, outside high contrast");
  const chat = fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8');
  assert.match(chat, /--box-at-rest: color-mix\(in srgb, var\(--at-page-mark, var\(--at-fg\)\) 30%, var\(--box-raised\)\);/, "the box's own edge at rest is the same mix");
  assert.match(chat, /--cc-trust-at-rest: color-mix\(in srgb, var\(--at-page-mark\) 30%, var\(--at-raised\)\);/, 'and so is the trust line\'s');
  assert.equal(line.position, undefined, "not positioned, so the box's focus ring is drawn over the line's bottom row");
  assert.equal(rule('body[data-agent="Claude Code"]:not(.vscode-high-contrast) #dock:has(> #composer:focus-within) > .cl-mode-line')['border-color'], 'var(--cc-edge)',
    "the box's colour while the focus is in it");
  assert.equal(rule('body[data-agent="Claude Code"]:not(.vscode-high-contrast) #dock:has(> #composer:focus-within button:focus-visible) > .cl-mode-line')['border-color'],
    'var(--cl-mode-at-rest, var(--at-hairline-strong))', 'its edge at rest while a button in the box has the keyboard focus');
  const box = rule('body[data-agent="Claude Code"] #dock:has(> .cl-mode-line):not(:has(> :is(#menu, #modelMenu, .mode-menu):not([hidden]))) > #composer');
  assert.deepEqual([box['border-top-color'], box['border-top-left-radius'], box['border-top-right-radius']], ['var(--at-hairline-strong)', '0', '0']);
});

test('while a menu over the box is open the line is hidden but keeps its space, and the box keeps its own corners and edge', () => {
  assert.equal(rule('body[data-agent="Claude Code"] #dock:has(> :is(#menu, #modelMenu, .mode-menu):not([hidden])) > .cl-mode-line').visibility, 'hidden');
  assert.doesNotMatch(CSS.replace(/\/\*[\s\S]*?\*\//g, ''), /display:\s*none/, 'hidden, not taken out of the layout');
});
