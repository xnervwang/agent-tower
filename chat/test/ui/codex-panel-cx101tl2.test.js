// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex page's timeline, drawn to match Codex's own page (media/codex-timeline.js, media/codex-timeline.css):
 *
 *   a hook's feedback     its words at most 70% of a column 10px wider than the reply's, less its bubble's 16px on
 *                         either side (calc(70% - 25px)), ending 6px before the reply's edge; the Hook feedback label
 *                         6px past that edge; the time above them in the page's text colour, 8.6px above; its Copy
 *                         message button Codex's two squares (COPY_SVG, Codex's 21px viewBox)
 *   the change card       on the input boxes' colour at 50%, as wide as the reply, with no margin at its sides; its
 *                         icon on a 40px square rounded 10px; Undo at 40% opacity while disabled; its counts cut with
 *                         an ellipsis
 *   the change's preview  the code coloured, an added line's number green and a removed one's red; the file's name in
 *                         the page's text colour at 13px, its counts at the right, no copy button; 64px narrower than
 *                         the card's box
 *   a review              its Worked line 30px under the prompt
 *   a declined call       Declined in a pill and a ring for its dot, as the other pages draw it; a command the user
 *                         declined named without its shell's wrapper
 *   a detached review     no row in the conversation it was asked from; the review's conversation still opens
 *   an MCP server's form  named by the server's name; its text in the page's text colour
 *   Codex's settings      12px words under the title, the title medium, a round 22px ×, the number box 112px by 28px
 *                         rounded 8px, the tick box 16px rounded 6px, the buttons 12px and medium, Cancel with a fill
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { drawing, digest } = require('../../../test/vscode/chat/lib/cx-icons.js');
const { fakeEl, fakeDocument } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const TL = read('media', 'codex-timeline.css');
const TLJS = read('media', 'codex-timeline.js');

const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* The declarations of every rule whose selector list is `sel`, one after the other, or null. */
function rule(css, sel) {
  const all = [...String(css || '').matchAll(new RegExp(`(?:^|\\n)[ \\t]*${quoted(sel)} \\{\\n([^}]*)\\}`, 'g'))].map((m) => m[1]);
  return all.length ? all.join('') : null;
}
/* The last value set for `prop` in `body`, or null. */
function value(body, prop) {
  const all = [...String(body || '').matchAll(new RegExp(`(?:^|[;\\s])${quoted(prop)}:\\s*([^;]+);`, 'g'))].map((m) => m[1].trim());
  return all.length ? all[all.length - 1] : null;
}
const has = (sel, prop, want) => assert.equal(value(rule(TL, sel), prop), want, `${sel} { ${prop} }`);

const textNode = (t) => { const n = fakeEl('#text'); n._text = String(t); return n; };
function mk(tag) {
  const e = fakeEl(tag);
  for (const k of ['append', 'prepend', 'replaceChildren']) {
    const f = e[k];
    e[k] = function (...kids) { return f.apply(this, kids.map((x) => (typeof x === 'string' ? textNode(x) : x))); };
  }
  Object.defineProperty(e, 'innerHTML', { set(v) { this._html = String(v); this.textContent = ''; }, get() { return this._html || ''; } });
  return e;
}
const el = (tag, cls, text) => { const e = mk(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = (n) => el('span', `codicon codicon-${n}`);
const doc = fakeDocument();
doc.createElement = (tag) => mk(tag);
global.document = doc;
global.window = { addEventListener() {} };
global.self = global;
const vm = require('../../src/ui/view-model.js');
const CT = require('../../media/codex-timeline.js');
const chatText = require('./page-text');

/* Codex's Copy message icon (its viewBox, the number of its paths and a digest of them, as
   test/vscode/chat/lib/cx-icons.js digests an icon). */
const COPY = Object.freeze({ viewBox: '0 0 21 21', paths: 1, digest: '917d302bded98e3d' });
const HOOK = 'body.cx-tl #log details.aside.cx-hook:not(.cx-notice) .cx-fold-line,\nbody.cx-tl #log details.aside.cx-hook:not(.cx-notice) .aside-text';

test('a hook\'s feedback keeps to Codex\'s bubble: 70% of its column less 25px, 6px in from the reply\'s edge', () => {
  has(HOOK, 'max-width', 'calc(70% - 25px)');
  has(HOOK, 'margin-right', '6px');
  has('.cx-hook-label', 'margin-right', '-6px');
  /* The bubble's column is 10px wider than the reply's and its words 16px in: on a page 541px wide (a 471px reply
     column) the words are at most 304.7px wide, as on Codex's page. */
  const words = 0.7 * (471 + 10) - 2 * 16;
  assert.ok(Math.abs(words - (0.7 * 471 - 25)) < 0.01 && Math.abs(words - 304.7) < 0.01);
});

test('the time above a hook\'s feedback is in the page\'s text colour, 8.6px above it', () => {
  has('.cx-hook-time', 'color', 'var(--vscode-foreground)');
  has('.cx-hook-time', 'margin-bottom', '8.6px');
});

test('Hook feedback\'s Copy message button is Codex\'s icon, 16px', () => {
  const m = /const COPY_SVG = '([^']*)'/.exec(TLJS);
  assert.ok(m, 'the icon is held');
  const d = drawing(m[1]);
  assert.deepEqual([d.viewBox, d.paths.length, digest(d.paths), d.width, d.height], [COPY.viewBox, COPY.paths, COPY.digest, '16', '16']);
  assert.match(TLJS, /copy\.innerHTML = COPY_SVG;\n\s+tip\(copy, 'Copy message'\);/);
  assert.match(TLJS, /setTimeout\(\(\) => \{ copy\.innerHTML = COPY_SVG; \}, 1500\);/);
  has('.cx-hook-copy svg', 'width', '16px');
});

test('the change card has the input boxes\' colour, is as wide as the reply, with no margin at its sides, and puts its icon on a 40px block', () => {
  const box = 'body.cx-tl #log .changes-card .changes-box';
  assert.equal(value(rule(TL, box), 'background'), 'color-mix(in srgb, var(--vscode-input-background, var(--vscode-editor-background)) 50%, transparent)');
  const sides = ['margin', 'margin-left', 'margin-right', 'margin-inline', 'margin-inline-start', 'margin-inline-end'];
  assert.deepEqual(sides.map((p) => value(rule(TL, box), p)), sides.map(() => null),
    'a margin at a side would take the card past the reply, where the reply\'s row cuts it once drawn');
  assert.deepEqual(sides.map((p) => value(rule(chatText.style(), '.changes-box'), p)), sides.map(() => null));
  const ic = 'body.cx-tl #log .changes-card .changes-icon';
  assert.deepEqual(['width', 'height', 'border-radius'].map((p) => value(rule(TL, ic), p)), ['40px', '40px', '10px']);
  assert.equal(value(rule(TL, ic), 'background'), 'color-mix(in srgb, var(--vscode-sideBar-background, var(--vscode-editor-background)) 92%, transparent)');
  has('body.cx-tl #log .changes-card .changes-undo:disabled', 'opacity', '0.4');
});

test('a narrow change card cuts its counts with an ellipsis', () => {
  const c = 'body.cx-tl #log .changes-card .changes-counts';
  assert.deepEqual(['display', 'overflow', 'text-overflow'].map((p) => value(rule(TL, c), p)), ['block', 'hidden', 'ellipsis']);
  has('body.cx-tl #log .changes-card .changes-counts > :not(:first-child)', 'margin-left', '4px');
});

test('a change\'s preview colours its code and line numbers and shows a file header as Codex\'s page does', () => {
  has('.cx-diff-add .cx-diff-n', 'color', 'var(--vscode-gitDecoration-addedResourceForeground, #81b88b)');
  has('.cx-diff-del .cx-diff-n', 'color', 'var(--vscode-gitDecoration-deletedResourceForeground, #c74e39)');
  assert.ok(value(rule(TL, '.cx-diff-t .hljs-keyword, .cx-diff-t .hljs-selector-tag, .cx-diff-t .hljs-meta, .cx-diff-t .hljs-doctag'), 'color'), 'keywords are coloured');
  assert.ok(value(rule(TL, '.cx-diff-t .hljs-string, .cx-diff-t .hljs-regexp, .cx-diff-t .hljs-template-tag, .cx-diff-t .hljs-selector-attr'), 'color'), 'strings are coloured');
  has('.cx-diff-preview .cx-diff-head', 'font-size', '13px');
  has('.cx-diff-preview .cx-diff-name', 'color', 'var(--vscode-foreground)');
  has('.cx-diff-preview .cx-diff-counts', 'margin-left', 'auto');
  has('.cx-diff-preview .cx-diff-copy', 'display', 'none');
  assert.match(TLJS, /const box = typeof node\.querySelector === 'function' \? node\.querySelector\('\.changes-box'\) : null;\n\s+const at = node\.getBoundingClientRect\(\);\n\s+const wide = box && typeof box\.getBoundingClientRect === 'function' \? box\.getBoundingClientRect\(\) : at;\n\s+const width = Math\.max\(200, wide\.width - 64\);/,
    'the preview is 64px narrower than the card\'s box, which reaches past its row, and stands over the row');
});

test('a review\'s Worked line stands 30px under its prompt', () => {
  has('body.cx-tl #log .cx-worked.cx-review-worked', 'margin-top', '30px');
});

test('a declined call looks as on the other pages: Declined in a pill and a ring for its dot', () => {
  const pill = rule(TL, 'body.cx-tl #log .tool:not(.state-done) > .tool-head > .tool-state.declined:not(:empty)');
  assert.ok(pill, 'the pill');
  assert.equal(value(pill, 'border-radius'), '1em');
  assert.equal(value(pill, 'font-weight'), '500');
  const dot = rule(TL, 'body.cx-tl #log .tool.tl:not(.state-done):has(> .tool-head > .tool-state.declined:not(:empty))::before');
  assert.equal(value(dot, 'background'), 'transparent');
  assert.equal(value(dot, 'border'), '1.5px solid var(--at-ink-quiet, var(--muted))');
});

test('a command the user declined is named without its shell\'s wrapper; a command declined by an automatic review keeps it', () => {
  assert.match(TLJS, /const line = declinedCommand\(item\) && item\.outcome !== 'declined' \? rawCommand\(inputOf\(item\.input\)\) : shellCommand\(item\.input\);/);
});

/* The row runReview leaves once a review has started in a conversation of its own. */
const STARTED = { type: 'other', kind: 'review', id: 'review:1', title: 'Code review started in a new chat', status: 'done', detail: { sessionId: 'th-review', cwd: '/w' } };
function otherItems(events, at) {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
  for (const ev of events) s = vm.reduce(s, { ...ev, at }, at);
  return vm.toView(s).items.filter((it) => it.kind === 'other');
}

test('a review started in a conversation of its own leaves no row in the conversation it was asked from', () => {
  const [item] = otherItems([STARTED], 1000);
  assert.equal(CT.unshown(item), true);
  const posted = [];
  const api = { postMessage: (m) => posted.push(m), getState: () => ({}), setState() {} };
  const r = { item, el: el('div', 'tool other tl'), head: el('div', 'tool-head'), name: el('span', 'tool-name'), summary: el('span', 'tool-summary') };
  r.head.append(r.name, r.summary);
  r.el.append(r.head);
  const ct = CT.create({ el, icon, api, entries: () => [r], head: () => null, now: () => 1500 });
  ct.paintOther(r, item);
  assert.ok(r.el.classList.contains('cx-unshown'), 'its row is not drawn');
  assert.deepEqual(posted.filter((m) => m.type === 'openSibling'), [{ type: 'openSibling', sessionId: 'th-review' }], 'the review\'s conversation still opens');
  const [failed] = otherItems([{ type: 'other', kind: 'review', id: 'review:2', title: 'Failed to start code review: no repository', status: 'done' }], 1000);
  assert.equal(CT.unshown(failed), false, 'a review that did not start keeps its row');
});

test('an MCP server\'s form is named by the server\'s name, its text in the page\'s text colour', () => {
  assert.match(TLJS, /`MCP server \\u201c\$\{form\.server\}\\u201d asks for your input`/);
  assert.doesNotMatch(TLJS, /MCP server \\u201c\$\{form\.name\}/);
  has('.question.cx-form .cx-form-message', 'color', 'var(--vscode-foreground)');
  assert.deepEqual(CT.mcpForm({ kind: 'question', server: 'ledger', serverTitle: 'Ledger Books', message: 'ledger: Which currency?' }).server, 'ledger');
});

test('Codex\'s settings suggestion uses the sizes of Codex\'s own page', () => {
  has('.cx-settings-title', 'font-weight', '500');
  has('.cx-settings-sub', 'font-size', '12px');
  const x = rule(TL, '.cx-settings-head > .cx-q-close');
  assert.deepEqual(['width', 'height', 'border-radius'].map((p) => value(x, p)), ['22px', '22px', '50%']);
  const box = rule(TL, '.cx-settings-limit');
  assert.deepEqual(['width', 'height', 'border-radius', 'background'].map((p) => value(box, p)), ['112px', '28px', '8px', 'var(--vscode-input-background)']);
  const tick = rule(TL, '.cx-settings-save');
  assert.deepEqual(['appearance', 'width', 'height', 'border-radius'].map((p) => value(tick, p)), ['none', '16px', '16px', '6px']);
  assert.ok(value(rule(TL, '.cx-settings-save:checked'), 'background-image'), 'a tick once ticked');
  const b = rule(TL, '.cx-settings-buttons > button');
  assert.deepEqual(['font-size', 'font-weight'].map((p) => value(b, p)), ['12px', '500']);
  assert.ok(value(rule(TL, '.cx-settings-cancel'), 'background'), 'Cancel with a fill');
});
