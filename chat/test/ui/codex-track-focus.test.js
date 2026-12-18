// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two parts of a Codex conversation's page that its own page has (media/codex-chrome.js, wired in media/chat.js):
 *   the scrollbar   the log's scrollbar ends over the bottom bar, as Codex's ends over its message box, though the log
 *                   runs down behind the bar: its track keeps clear of the bar's height, set in a sheet of the page's
 *                   own each time the bar is laid out
 *   an approval     one that comes in takes the focus on its first answer, Allow once, so that Enter allows it, from
 *                   anything that takes no typed text, once for each request; not from the message box, where the user
 *                   may be typing (Codex takes its box away when a request comes, this page keeps it), nor from
 *                   another field
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const OWN = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.js'), 'utf8');
const SHARED_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

/* ---- the scrollbar ---- */

test("the log's scrollbar track on a Codex page ends the bottom bar's height over the page's foot", () => {
  assert.equal(CH.trackFootRule(142), 'body[data-agent="Codex"] #log::-webkit-scrollbar-track { margin-bottom: 142px; }');
  assert.equal(CH.trackFootRule(141.6), 'body[data-agent="Codex"] #log::-webkit-scrollbar-track { margin-bottom: 142px; }', 'whole pixels');
  assert.equal(CH.trackFootRule(-3), 'body[data-agent="Codex"] #log::-webkit-scrollbar-track { margin-bottom: 0px; }');
  assert.equal(CH.trackFootRule(undefined), 'body[data-agent="Codex"] #log::-webkit-scrollbar-track { margin-bottom: 0px; }');
  /* The log runs down behind the bar on every page (chat.css), and its scrollbar is the styled one the track's margin
     applies to. */
  assert.match(SHARED_CSS, /#log \{\n\s*flex: 1 1 auto;[\s\S]*?padding: 12px 35px var\(--float-h, var\(--fade\)\) var\(--page-side\);/);
  assert.match(SHARED_CSS, /#log \{\n\s*scrollbar-color: auto;/, 'the page\'s scrollbar-color left off, which would turn the styled bar off');
  assert.match(SHARED_CSS, /#log::-webkit-scrollbar \{\n\s*width: 10px;/);
});

test('chat.js gives a Codex page the bar\'s height each time it lays the bar out, and the page keeps it in a sheet of its own', () => {
  assert.match(PAGE, /if \(log\.style\.paddingBottom !== h\) \{ log\.style\.paddingBottom = h; log\.style\.scrollPaddingBottom = h; \}\n\s*\/\*[^*]*\*\/\n\s*if \(CH\) CH\.trackFoot\(bottom\.offsetHeight\);/,
    'in floatH, beside the log\'s padding under its last row');
  assert.match(PAGE, /const CH = AGENT === 'Codex' && window\.CodexChrome \?/, 'only a Codex page has CH');
  /* trackFoot in a page of a document stand-in: one sheet adopted, its rule set again only when the height changes. */
  const sheets = [];
  class Sheet { constructor() { this.text = ''; this.sets = 0; sheets.push(this); } replaceSync(t) { this.text = t; this.sets++; } }
  const saved = { CSSStyleSheet: global.CSSStyleSheet, document: global.document };
  const i = OWN.indexOf('    let trackSheet = null;');
  const j = OWN.indexOf('    /* ---- the header ---- */', i);
  assert.ok(i > 0 && j > i, 'trackFoot is where it was');
  try {
    global.CSSStyleSheet = Sheet;
    global.document = { adoptedStyleSheets: [] };
    // eslint-disable-next-line no-new-func
    const trackFoot = new Function('trackFootRule', `${OWN.slice(i, j)}\nreturn trackFoot;`)(CH.trackFootRule);
    trackFoot(130);
    assert.equal(document.adoptedStyleSheets.length, 1);
    assert.equal(sheets[0].text, CH.trackFootRule(130));
    trackFoot(130);
    assert.equal(sheets[0].sets, 1, 'nothing set again for the same height');
    trackFoot(176);
    assert.equal(document.adoptedStyleSheets.length, 1, 'still one sheet');
    assert.equal(sheets[0].text, CH.trackFootRule(176));
  } finally { Object.assign(global, saved); }
});

/* ---- an approval that comes in ---- */

/* An element stand-in that matches TYPED_FIELD as the browser would: what it or an ancestor is. */
function node(kind, parent = null) {
  return { kind, parent, closest(sel) {
    assert.equal(sel, CH.TYPED_FIELD);
    for (let n = this; n; n = n.parent) {
      if (n.kind === 'input' || n.kind === 'textarea' || n.kind === 'editable') return n;
    }
    return null;
  } };
}

test('an approval takes the focus from what takes no typed text, not from the message box or another field', () => {
  const box = node('textarea');
  assert.equal(CH.askTakesFocus(box, box), false, 'the message box: not while the user is typing in it');
  assert.equal(CH.askTakesFocus(null, box), true, 'nothing focused');
  assert.equal(CH.askTakesFocus(node('body'), box), true);
  assert.equal(CH.askTakesFocus(node('button'), box), true, 'a button');
  assert.equal(CH.askTakesFocus(node('div'), box), true, 'the log');
  assert.equal(CH.askTakesFocus(node('input'), box), false, 'the Find bar\'s field, a rename\'s');
  assert.equal(CH.askTakesFocus(node('textarea'), box), false, 'another text box');
  assert.equal(CH.askTakesFocus(node('span', node('editable')), box), false, 'inside an editable part');
  assert.equal(CH.TYPED_FIELD, 'input, textarea, [contenteditable]:not([contenteditable="false" i])', 'the fields Codex\'s approval leaves the focus in');
});

test('chat.js puts the focus on the first answer of a Codex approval once, as soon as its card can take it', () => {
  assert.match(PAGE, /asksWaiting\+\+;\n\s*\}\n\s*if \(CH\) focusComingAsk\(0\);/, 'each time the page counts the requests waiting');
  const i = PAGE.indexOf('  function focusComingAsk(tries) {');
  assert.ok(i > 0);
  const body = PAGE.slice(i, PAGE.indexOf('\n  }\n', i));
  assert.match(body, /const entry = openPermission\(\);\n\s*if \(!entry\) \{ focusComingQuestion\(tries\); return; \}\n\s*if \(askFocused\.has\(entry\)\) return;/, 'the oldest approval waiting, once; with none, a question');
  assert.match(body, /b\.classList\.contains\('primary'\) && canFocus\(b\)/, 'its first answer, Allow once');
  assert.match(body, /requestAnimationFrame\(\(\) => focusComingAsk\(tries \+ 1\)\)/, 'looked for again until its card shows');
  assert.match(body, /askFocused\.add\(entry\);\n\s*if \(!document\.hasFocus\(\) \|\| \[\.\.\.document\.querySelectorAll\('\[aria-modal="true"\]'\)\]\.some\(canFocusIn\)\) return;/,
    'not while the page has not the focus or a dialog of its own is open');
  assert.match(body, /if \(window\.CodexChrome\.askTakesFocus\(document\.activeElement, input\)\) first\.focus\(\{ preventScroll: true \}\);/);
  /* Enter on the focused answer presses it: the page's own Enter answers only from the empty box or the card itself. */
  assert.match(PAGE, /if \(!card\.contains\(active\) \|\| inTextField\(active\)\) return false;\n\s*return active === card \|\| typeof active\.closest !== 'function' \|\| !active\.closest\(CARD_CONTROLS\);/);
});

/* chat.js's noteAsks and focusComingAsk, with openPermission, run on stand-ins for the page's document, its message box
   and its requests' cards: `focus` is where the keyboard starts. */
function askPage(focus) {
  const a = PAGE.indexOf('  function openPermission(at) {');
  const b = PAGE.indexOf("  /* Enter's answer to a request", a);
  const i = PAGE.indexOf('  let asksWaiting = 0;');
  const j = PAGE.indexOf("  /* Whether the page's Find in session bar is open. */", i);
  assert.ok(a > 0 && b > a && i > 0 && j > i, 'the functions are where they were');
  const doc = { activeElement: null, hasFocus: () => true, querySelectorAll: () => [] };
  const el = (kind, extra = {}) => ({ kind, closest(sel) { return kind === 'textarea' && sel === CH.TYPED_FIELD ? this : null; },
    focus() { doc.activeElement = this; }, ...extra });
  const box = el('textarea', { value: '' });
  const log = el('div');
  const nodes = new Map();
  const frames = [];
  const card = (id) => {
    const answer = (name, primary) => el('button', { name, disabled: false, classList: { contains: (c) => primary && c === 'primary' } });
    const entry = { item: { kind: 'permission' }, sent: false, el: { hidden: false, contains: () => false }, decide: [answer('Allow once', true), answer('Decline', false)] };
    nodes.set(id, entry);
    return entry;
  };
  const env = { CS: null, nodes, CH: {}, menu: null, bgEl: { open: false }, infoBox: { hidden: true }, document: doc, P: { inTextField: () => false },
    input: box, canFocus: (x) => !!x && !x.disabled && !x.unshown, canFocusIn: () => true, window: { CodexChrome: CH },
    requestAnimationFrame: (f) => frames.push(f), setTimeout: () => 0, clearTimeout: () => {} };
  // eslint-disable-next-line no-new-func
  const run = new Function(...Object.keys(env), `${PAGE.slice(a, b)}\n${PAGE.slice(i, j)}\nreturn noteAsks;`);
  const noteAsks = run(...Object.values(env));
  doc.activeElement = focus === 'box' ? box : focus === 'log' ? log : null;
  return { doc, box, log, card, noteAsks, frames };
}

test('a Codex approval that comes in while the user types in the message box leaves the focus and the words there', () => {
  const p = askPage('box');
  p.box.value = 'and then run the tests';
  const e = p.card('c1');
  p.noteAsks();
  assert.equal(p.doc.activeElement, p.box, 'the focus stays in the message box');
  assert.equal(p.box.value, 'and then run the tests');
  /* Its card drawn a frame later, with the user still in the box: still not moved. */
  const q = askPage('box');
  const late = q.card('c2');
  for (const b of late.decide) b.unshown = true;
  q.noteAsks();
  for (const b of late.decide) b.unshown = false;
  while (q.frames.length) q.frames.shift()();
  assert.equal(q.doc.activeElement, q.box);
  /* The request had its one chance: the focus going to the log after it leaves the focus there. */
  p.log.focus();
  p.noteAsks();
  assert.equal(p.doc.activeElement, p.log);
  assert.notEqual(p.doc.activeElement, e.decide[0]);
});

test('a Codex approval that comes in with the focus on the log, or on nothing, takes it on its Allow once', () => {
  for (const at of ['log', 'nothing']) {
    const p = askPage(at);
    const e = p.card('c1');
    p.noteAsks();
    assert.equal(p.doc.activeElement, e.decide[0], `from ${at}`);
  }
  /* Its card not drawn yet: Allow once takes the focus once it can. */
  const q = askPage('log');
  const late = q.card('c2');
  for (const b of late.decide) b.unshown = true;
  q.noteAsks();
  assert.equal(q.doc.activeElement, q.log);
  for (const b of late.decide) b.unshown = false;
  while (q.frames.length) q.frames.shift()();
  assert.equal(q.doc.activeElement, late.decide[0]);
});
