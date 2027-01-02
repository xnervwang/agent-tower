// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Parts of a Codex conversation's page that work as on Codex's own page (media/codex-chrome.js, wired in
 * media/chat.js):
 *   the scrollbar   the log's scrollbar ends over the bottom bar, as Codex's ends over its message box, though the log
 *                   runs down behind the bar: its track keeps clear of the bar's height, set again when the bar is laid
 *                   out at another height
 *   an approval     one that comes in takes the focus on its first answer, Allow once, so that Enter allows it, from
 *                   anything that takes no typed text and from the message box whatever it holds, once for each
 *                   request, not from another field; while it waits with its card open it takes the message box's
 *                   place, the box hidden with its text kept, until it is answered or folded; answered
 *                   here, the box has the keyboard back at once and the card is put away, before the host says the
 *                   request is over
 *   a question      one that comes in takes the focus only from what takes no typed text, or from the empty message box
 *                   the page put the focus back in, nothing typed since
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const OWN = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.js'), 'utf8');
const SHARED_CSS = chatText.style();
const OWN_CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.css'), 'utf8');
const FIT = fs.readFileSync(path.join(ROOT, 'media', 'composer-fit.js'), 'utf8');

/* ---- the scrollbar ---- */

test("on a Codex page the log's scrollbar track stops above the bottom bar", () => {
  assert.equal(CH.trackFootRule(142), 'body[data-look=\"codex\"] #log[data-cx-foot="142"]::-webkit-scrollbar-track { margin-bottom: 142px; }');
  assert.equal(CH.trackFootRule(141.6), 'body[data-look=\"codex\"] #log[data-cx-foot="142"]::-webkit-scrollbar-track { margin-bottom: 142px; }', 'whole pixels');
  assert.equal(CH.trackFootRule(-3), 'body[data-look=\"codex\"] #log[data-cx-foot="0"]::-webkit-scrollbar-track { margin-bottom: 0px; }');
  assert.equal(CH.trackFootRule(undefined), 'body[data-look=\"codex\"] #log[data-cx-foot="0"]::-webkit-scrollbar-track { margin-bottom: 0px; }');
  assert.equal(CH.trackFootRule(5000), 'body[data-look=\"codex\"] #log[data-cx-foot="2000"]::-webkit-scrollbar-track { margin-bottom: 2000px; }', 'at most 2000px');
  /* chat.css, shared by every page, lets the log run behind the bar and styles its scrollbar, which the track's margin
     needs. */
  assert.match(SHARED_CSS, /#log \{\n\s*flex: 1 1 auto;[\s\S]*?padding: 12px 35px var\(--float-h, var\(--fade\)\) var\(--page-side\);/);
  assert.match(SHARED_CSS, /#log \{\n\s*scrollbar-color: auto;/, 'the page\'s scrollbar-color left off, which would turn the styled bar off');
  assert.match(SHARED_CSS, /#log::-webkit-scrollbar \{\n\s*width: 10px;/);
});

test('chat.js passes the bar\'s height to a Codex page each time it lays the bar out, and the page names its rule in one adopted style sheet written once', () => {
  assert.match(PAGE, /if \(log\.style\.paddingBottom !== h\) \{ log\.style\.paddingBottom = h; log\.style\.scrollPaddingBottom = h; \}\n\s*\/\*[^*]*\*\/\n\s*if \(CH\) CH\.trackFoot\(bottom\.offsetHeight\);/,
    'in floatH, beside the log\'s padding under its last row');
  assert.match(PAGE, /const CH = LOOK === 'codex' && window\.CodexChrome \?/, 'only a Codex page has CH');
  /* trackFoot run on a stand-in document. */
  const sheets = [];
  class Sheet { constructor() { this.text = ''; this.sets = 0; sheets.push(this); } replaceSync(t) { this.text = t; this.sets++; } }
  const saved = { CSSStyleSheet: global.CSSStyleSheet, document: global.document };
  const i = OWN.indexOf('    let trackSheet = null;');
  const j = OWN.indexOf('    /* ---- the header ---- */', i);
  assert.ok(i > 0 && j > i, 'trackFoot between its two markers in codex-chrome.js');
  try {
    global.CSSStyleSheet = Sheet;
    const log = { attrs: {}, setAttribute(k, v) { this.attrs[k] = v; this.writes = (this.writes || 0) + 1; } };
    global.document = { adoptedStyleSheets: [], getElementById: (id) => (id === 'log' ? log : null) };
    // eslint-disable-next-line no-new-func
    const trackFoot = new Function('trackFootRule', 'trackFootRules', 'trackPx', `${OWN.slice(i, j)}\nreturn trackFoot;`)(CH.trackFootRule, CH.trackFootRules, CH.trackPx);
    trackFoot(130);
    assert.equal(document.adoptedStyleSheets.length, 1);
    assert.equal(sheets[0].sets, 1, 'the sheet is written once');
    assert.ok(sheets[0].text.includes(CH.trackFootRule(130)) && sheets[0].text.includes(CH.trackFootRule(176)) && sheets[0].text.includes(CH.trackFootRule(0)), 'with the rule for each height');
    assert.equal(log.attrs['data-cx-foot'], '130');
    trackFoot(130);
    assert.equal(log.writes, 1, 'the same height writes nothing');
    trackFoot(176);
    assert.equal(document.adoptedStyleSheets.length, 1, 'still one sheet');
    assert.equal(sheets[0].sets, 1, 'not written again');
    assert.equal(log.attrs['data-cx-foot'], '176');
  } finally { Object.assign(global, saved); }
});

/* ---- an approval that comes in ---- */

/* An element stand-in that matches TYPED_FIELD as the browser would, by its own kind or an ancestor's. */
function node(kind, parent = null) {
  return { kind, parent, closest(sel) {
    assert.equal(sel, CH.TYPED_FIELD);
    for (let n = this; n; n = n.parent) {
      if (n.kind === 'input' || n.kind === 'textarea' || n.kind === 'editable') return n;
    }
    return null;
  } };
}

test('a question takes the focus from what takes no typed text, not from another field', () => {
  const box = Object.assign(node('textarea'), { value: '' });
  assert.equal(CH.askTakesFocus(box, box), false, 'the message box: not while the user is typing in it');
  assert.equal(CH.askTakesFocus(box, box, false), false, 'the message box the user put the focus in, or typed in since');
  assert.equal(CH.askTakesFocus(box, box, true), true, 'the empty box, when the page put the focus back and nothing was typed since');
  box.value = 'a draft';
  assert.equal(CH.askTakesFocus(box, box, true), false, 'not with words in it, though the page put the focus there');
  assert.equal(CH.askTakesFocus(node('input'), box, true), false, 'another field, whatever the box');
  assert.equal(CH.askTakesFocus(null, box), true, 'nothing focused');
  assert.equal(CH.askTakesFocus(node('body'), box), true);
  assert.equal(CH.askTakesFocus(node('button'), box), true, 'a button');
  assert.equal(CH.askTakesFocus(node('div'), box), true, 'the log');
  assert.equal(CH.askTakesFocus(node('input'), box), false, 'the Find bar\'s field, a rename\'s');
  assert.equal(CH.askTakesFocus(node('textarea'), box), false, 'another text box');
  assert.equal(CH.askTakesFocus(node('span', node('editable')), box), false, 'inside an editable part');
  assert.equal(CH.TYPED_FIELD, 'input, textarea, [contenteditable]:not([contenteditable="false" i])', 'the fields other than the message box that a request leaves the focus in');
});

test('an approval takes the focus from the message box whatever it holds, as Codex\'s own page has it, and from what takes no typed text, not from another field', () => {
  const box = Object.assign(node('textarea'), { value: '' });
  assert.equal(CH.approvalTakesFocus(box, box), true, 'the empty message box');
  box.value = 'and then tell me what it printed';
  assert.equal(CH.approvalTakesFocus(box, box), true, 'the message box the user types in');
  assert.equal(box.value, 'and then tell me what it printed', 'its words are left as they are');
  assert.equal(CH.approvalTakesFocus(null, box), true, 'nothing focused');
  assert.equal(CH.approvalTakesFocus(node('body'), box), true);
  assert.equal(CH.approvalTakesFocus(node('button'), box), true, 'a button');
  assert.equal(CH.approvalTakesFocus(node('div'), box), true, 'the log');
  assert.equal(CH.approvalTakesFocus(node('input'), box), false, 'the Find bar\'s field, a rename\'s');
  assert.equal(CH.approvalTakesFocus(node('textarea'), box), false, 'another text box');
  assert.equal(CH.approvalTakesFocus(node('span', node('editable')), box), false, 'inside an editable part');
});

test('chat.js puts the focus on the first answer of a Codex approval once, as soon as its card can take it', () => {
  assert.match(PAGE, /asksWaiting\+\+;\n\s*\}\n\s*if \(CH\) \{ coverBox\(\); focusComingAsk\(0\); \}/, 'called after the page counts the waiting requests and covers the box');
  const i = PAGE.indexOf('  function focusComingAsk(tries) {');
  assert.ok(i > 0);
  const body = PAGE.slice(i, PAGE.indexOf('\n  }\n', i));
  assert.match(body, /const entry = openPermission\(\);\n\s*if \(!entry\) \{ focusComingQuestion\(tries\); return; \}\n\s*if \(askFocused\.has\(entry\)\) return;/, 'the oldest waiting approval gets the focus once; with no approval, the coming question does');
  assert.match(body, /b\.classList\.contains\('primary'\) && canFocus\(b\)/, 'its first answer, Allow once');
  assert.match(body, /requestAnimationFrame\(\(\) => focusComingAsk\(tries \+ 1\)\)/, 'looked for again until its card shows');
  assert.match(body, /askFocused\.add\(entry\);\n\s*if \(!document\.hasFocus\(\) \|\| \[\.\.\.document\.querySelectorAll\('\[aria-modal="true"\]'\)\]\.some\(canFocusIn\)\) return;/,
    'not while the page has not the focus or a dialog of its own is open');
  assert.match(body, /if \(window\.CodexChrome\.approvalTakesFocus\(document\.activeElement, input\)\) first\.focus\(\{ preventScroll: true \}\);/,
    'from the message box whatever it holds, and from what takes no typed text');
  /* refocusBox puts the focus back in the box; typedAt is set where its text changes. */
  assert.match(PAGE, /function refocusBox\(\) \{\n\s*if \(asksWaiting \|\| menu \|\| \(bgEl\.open && !paneOpen\(\)\) \|\| !infoBox\.hidden \|\| !document\.hasFocus\(\) \|\| P\.inTextField\(document\.activeElement\)\) return;\n\s*input\.focus\(\);\n\s*\}/);
  assert.match(PAGE, /input\.addEventListener\('input', \(e\) => \{\n(?:.*\n){3}\s*saveDraftSoon\(\);\n\s*typedAt = performance\.now\(\);/);
  /* Enter on the focused answer presses it: the page's own Enter answers only from the empty box or the card itself. */
  assert.match(PAGE, /if \(!card\.contains\(active\) \|\| inTextField\(active\)\) return false;\n\s*return active === card \|\| typeof active\.closest !== 'function' \|\| !active\.closest\(CARD_CONTROLS\);/);
});

/* chat.js's noteAsks and focusComingAsk, with openPermission, run on stand-ins for the page's document, its message box
   and its requests' cards: `focus` is where the keyboard starts. The page's clock is `clock.at`, set by the check; the
   timer noteAsks sets is run by `timeUp()`; `typed(words)` is what the message box's input listener does with words
   the user typed (the assignment the previous check reads in chat.js); `field` is another field of the page, such as
   the Find in session bar's; `ringBox` is the box over the context ring, which closeCtxBox closes. */
function askPage(focus) {
  const a = PAGE.indexOf('  function openPermission(at) {');
  const b = PAGE.indexOf("  /* Enter's answer to a request", a);
  const i = PAGE.indexOf('  let asksWaiting = 0;');
  const j = PAGE.indexOf("  /* Whether the page's Find in session bar is open. */", i);
  assert.ok(a > 0 && b > a && i > 0 && j > i, 'the functions between their markers in chat.js');
  const doc = { activeElement: null, hasFocus: () => true, querySelectorAll: () => [] };
  /* focus() fires blur on the element that had the focus, as the browser does. */
  const el = (kind, extra = {}) => ({ kind, on: {}, closest(sel) { return kind === 'textarea' && sel === CH.TYPED_FIELD ? this : null; },
    addEventListener(type, f) { (this.on[type] = this.on[type] || []).push(f); },
    focus() { const was = doc.activeElement; if (was === this) return; doc.activeElement = this; for (const f of (was && was.on && was.on.blur) || []) f(); }, ...extra });
  const box = el('textarea', { value: '' });
  const logMarks = new Set();
  const log = el('div', { hasAttribute: (n) => logMarks.has(n), toggleAttribute: (n, on) => { if (on) logMarks.add(n); else logMarks.delete(n); return on; },
    marks: logMarks });
  const field = el('textarea');
  const nodes = new Map();
  const frames = [];
  const card = (id) => {
    const answer = (name, primary) => el('button', { name, disabled: false, classList: { contains: (c) => primary && c === 'primary' } });
    const entry = { item: { kind: 'permission' }, sent: false, folded: false, decide: [answer('Allow once', true), answer('Decline', false)] };
    entry.el = { hidden: false, contains: () => false, classList: { contains: (c) => c === 'folded' && entry.folded } };
    nodes.set(id, entry);
    return entry;
  };
  const clock = { at: 1000 };
  let timer = null;
  const marks = new Set();
  const bottom = { hasAttribute: (n) => marks.has(n), toggleAttribute: (n, on) => { if (on) marks.add(n); else marks.delete(n); return on; }, marks };
  const ringBox = { hidden: true, closed: 0 };
  const closeCtxBox = () => { if (!ringBox.hidden) ringBox.closed += 1; ringBox.hidden = true; };
  /* `asked`: the question's card over the box (chat.js dockedCard; dockedAsk while it waits), set by the check, null
     once the card leaves the dock (dockAsk); `implementBox`: the Implement this plan? card. */
  const asked = { ask: null };
  const implementBox = { hidden: true };
  const env = { CS: null, nodes, CH: {}, bottom, log, ctxBox: ringBox, closeCtxBox, menu: null, bgEl: { open: false }, infoBox: { hidden: true }, document: doc,
    P: { inTextField: (x) => !!x && (x.kind === 'textarea' || x.kind === 'input') },
    input: box, canFocus: (x) => !!x && !x.disabled && !x.unshown, canFocusIn: () => true, window: { CodexChrome: CH },
    requestAnimationFrame: (f) => frames.push(f), setTimeout: (f) => { timer = f; return 1; }, clearTimeout: () => { timer = null; },
    performance: { now: () => clock.at }, dockedAsk: () => (asked.ask && !asked.ask.sent && !asked.ask.item.decision ? asked.ask : null), dockedCard: () => asked.ask,
    cxFirstAnswers: () => [], implementBox,
    cxShownField: (ask) => (ask ? { querySelector: () => null } : null) };
  /* What codex-chat.js gives this part of the page through hook(): the stand-ins above. */
  env.hook = (name) => ({ cxShownField: env.cxShownField, cxFirstAnswers: env.cxFirstAnswers })[name] || null;
  // eslint-disable-next-line no-new-func
  const run = new Function(...Object.keys(env), `${PAGE.slice(a, b)}\n${PAGE.slice(i, j)}
return { noteAsks, openPermission, typed: (words) => { input.value = words; typedAt = performance.now(); } };`);
  const { noteAsks, openPermission, typed } = run(...Object.values(env));
  doc.activeElement = focus === 'box' ? box : focus === 'log' ? log : focus === 'field' ? field : null;
  const timeUp = () => { const f = timer; timer = null; if (f) f(); };
  /* A Codex question over the box (`question()`), as chat.js docks it: the page counts it among the requests waiting. */
  const question = (id = 'q1') => {
    const entry = { item: { kind: 'question' }, sent: false, askFolded: false, el: el('div', { hidden: false, contains: () => false, classList: { contains: () => false } }) };
    nodes.set(id, entry);
    asked.ask = entry;
    return entry;
  };
  return { doc, box, log, field, bottom, ringBox, nodes, card, noteAsks, openPermission, frames, clock, typed, timeUp, timing: () => !!timer, asked, implementBox, question };
}
/* The user allows request `e` from its card: what answer() does to it, then the page counts the requests again, as one
   answered here (noteAsks(true)). */
function allow(p, e) {
  e.sent = true;
  p.noteAsks(true);
}

test('a Codex approval that comes in while the user types in the message box takes the focus on its Allow once, the words staying in the box', () => {
  const p = askPage('box');
  p.typed('and then tell me what it printed');
  const e = p.card('c1');
  p.noteAsks();
  assert.equal(p.doc.activeElement, e.decide[0], 'the focus goes to Allow once, as on Codex\'s own page');
  assert.equal(p.box.value, 'and then tell me what it printed');
  /* Its card drawn a frame later, with the user still in the box: the focus goes to Allow once as soon as it can take
     it. */
  const q = askPage('box');
  q.typed('and then');
  const late = q.card('c2');
  for (const b of late.decide) b.unshown = true;
  q.noteAsks();
  assert.equal(q.doc.activeElement, q.box, 'not before its card shows');
  for (const b of late.decide) b.unshown = false;
  while (q.frames.length) q.frames.shift()();
  assert.equal(q.doc.activeElement, late.decide[0]);
  assert.equal(q.box.value, 'and then');
  /* The request had its one chance: the user going back to the box after it keeps the focus there. */
  p.box.focus();
  p.noteAsks();
  assert.equal(p.doc.activeElement, p.box);
});

test('a Codex approval that comes in while the focus is on the log, or on nothing, moves it to its Allow once', () => {
  for (const at of ['log', 'nothing']) {
    const p = askPage(at);
    const e = p.card('c1');
    p.noteAsks();
    assert.equal(p.doc.activeElement, e.decide[0], `from ${at}`);
  }
  /* Allow once takes the focus as soon as its card is drawn. */
  const q = askPage('log');
  const late = q.card('c2');
  for (const b of late.decide) b.unshown = true;
  q.noteAsks();
  assert.equal(q.doc.activeElement, q.log);
  for (const b of late.decide) b.unshown = false;
  while (q.frames.length) q.frames.shift()();
  assert.equal(q.doc.activeElement, late.decide[0]);
});

test('a Codex approval that comes in with the keyboard in another field, such as the Find bar\'s, leaves it there', () => {
  const p = askPage('field');
  const e = p.card('c1');
  p.noteAsks();
  assert.equal(p.doc.activeElement, p.field, 'the focus stays in the field');
  assert.notEqual(p.doc.activeElement, e.decide[0]);
});

test('in a run of Codex approvals, each takes the focus on its Allow once', () => {
  const p = askPage('log');
  const one = p.card('c1');
  p.noteAsks();
  assert.equal(p.doc.activeElement, one.decide[0], 'the first moves the focus to its Allow once');
  allow(p, one);
  p.clock.at += 100;
  p.timeUp();
  assert.equal(p.doc.activeElement, p.box, 'with nothing left waiting, the page puts the focus back in the message box');
  p.clock.at += 400;
  const two = p.card('c2');
  p.noteAsks();
  assert.equal(p.doc.activeElement, two.decide[0], 'the next takes it on its Allow once');
  allow(p, two);
  p.clock.at += 100;
  p.timeUp();
  assert.equal(p.doc.activeElement, p.box);
  p.clock.at += 200;
  p.typed('and then run the tests');
  p.clock.at += 200;
  const three = p.card('c3');
  p.noteAsks();
  assert.equal(p.doc.activeElement, three.decide[0], 'words typed since: the next takes it all the same');
  assert.equal(p.box.value, 'and then run the tests', 'the words stay in the box');
});

test('a Codex approval answered here moves the focus back to the message box at once, before its card ends; one answered elsewhere, after 100 ms', () => {
  const p = askPage('box');
  p.typed('and then tell me what it printed');
  const one = p.card('c1');
  p.noteAsks();
  assert.equal(p.doc.activeElement, one.decide[0], 'Allow once has the focus while it waits');
  /* Enter, Esc or a click answers it: the host has not said yet that it is over (no decision on its item). */
  allow(p, one);
  assert.equal(one.item.decision, undefined, 'the card not ended yet');
  assert.equal(p.doc.activeElement, p.box, 'the box has the keyboard at once, as on Codex\'s own page');
  assert.equal(p.timing(), false, 'no timer left to give it later');
  assert.equal(p.box.value, 'and then tell me what it printed', 'its words as they were');
  /* Between the answer and the card's end the page's keys find nothing left to answer: Enter, the numbers and Esc go
     through openPermission, which leaves out one this page answered. */
  assert.equal(p.openPermission(), null, 'nothing for Enter, a number or Esc to answer again');
  /* The host's notice that the request is over changes nothing. */
  one.item.decision = 'allowOnce';
  p.noteAsks();
  assert.equal(p.doc.activeElement, p.box);
  /* Answered elsewhere, another page or the host: the box takes the focus 100 ms later, as on the Claude Code panel. */
  const q = askPage('log');
  const two = q.card('c2');
  q.noteAsks();
  assert.equal(q.doc.activeElement, two.decide[0]);
  two.item.decision = 'deny';
  q.noteAsks();
  assert.equal(q.doc.activeElement, two.decide[0], 'not at once');
  assert.equal(q.timing(), true);
  q.clock.at += 100;
  q.timeUp();
  assert.equal(q.doc.activeElement, q.box, 'then the box');
});

test('two Codex approvals one after the other: after the first is answered, the box has the focus until the second comes and moves it to its Allow once; with two waiting at once, the second takes the focus as soon as the first is answered', () => {
  const p = askPage('box');
  p.typed('and then tell me what it printed');
  const one = p.card('c1');
  p.noteAsks();
  allow(p, one);
  assert.equal(p.doc.activeElement, p.box, 'between the two, the box');
  p.clock.at += 50;
  const two = p.card('c2');
  p.noteAsks();
  assert.equal(p.doc.activeElement, two.decide[0], 'the second on its Allow once');
  allow(p, two);
  assert.equal(p.doc.activeElement, p.box, 'and the box again once it is answered');
  assert.equal(p.box.value, 'and then tell me what it printed');
  /* Two waiting at once. */
  const q = askPage('log');
  const a = q.card('a');
  const b = q.card('b');
  q.noteAsks();
  assert.equal(q.doc.activeElement, a.decide[0], 'the oldest first');
  allow(q, a);
  assert.equal(q.doc.activeElement, b.decide[0], 'then the one left waiting');
  assert.equal(q.timing(), false);
});

test('answer() on a Codex page redraws its card as answered, which hides it when its call has a row, and counts the requests as answered here', () => {
  const i = PAGE.indexOf('  function answer(entry, decision, opts) {');
  assert.ok(i > 0);
  const body = PAGE.slice(i, PAGE.indexOf('\n  }\n', i));
  assert.match(body, /entry\.sent = true;/);
  assert.match(body, /api\.postMessage\(\{ type: 'permission'[\s\S]*?\}\);\n(\s*\/\*[^*]*\*\/\n)?\s*if \(CH && entry\.item\) fill\(entry, entry\.item\);\n\s*noteAsks\(true\);$/,
    'drawn again, then the requests counted as answered here');
  const j = PAGE.indexOf('  function answerApproval(entry, decision) {');
  assert.ok(j > 0);
  assert.match(PAGE.slice(j, PAGE.indexOf('\n  }\n', j)), /entry\.sent = true;[\s\S]*?api\.postMessage\(\{ type: 'question'[^\n]*\n\s*noteAsks\(true\);$/, 'an MCP tool\'s approval too');
  assert.match(PAGE, /if \(CH && here === true\) \{ refocusBox\(\); return; \}\n\s*const from = document\.activeElement;\n\s*refocusTimer = setTimeout\(\(\) => \{\n\s*refocusTimer = 0;\n[^\n]*\n[^\n]*\n\s*refocusBox\(\);\n\s*\}, 100\);/,
    'at once on a Codex page, after 100 ms otherwise');
  /* fill: an answered request leaves no row once the host says so; on a Codex page, a request answered here goes at
     once if its call has a row. */
  assert.match(PAGE, /const cxHide = hook\('hideAnswered'\);\n\s*if \(!decided && cxHide\) cxHide\(entry, item\);/);
  assert.match(PAGE, /function hideAnswered\(entry, item\) \{\n\s*if \(entry\.sent && !!item\.toolItem && nodes\.has\(item\.toolItem\)\) entry\.el\.hidden = true;/);
  /* codex-timeline.js: such a card is not marked open for its keys (cx-asking), nor shown over the next one. */
  const TL = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  assert.match(TL, /function paintPermission\(entry, item\) \{\n\s*const open = !item\.decision && !entry\.sent;\n[\s\S]*?entry\.el\.classList\.toggle\('cx-asking', open\);/);
  assert.match(TL, /if \(e && e\.el && e\.el\.classList\.contains\('cx-asking'\) && e\.el\.isConnected && !e\.el\.hidden/, 'the keys of codex-timeline.js look for a shown card marked open');
  assert.match(TL, /const waitsAsk = \(e\) => waits\(e\) && \(!e\.el\.hidden \|\| !!e\.cxQueued\);/, 'a card put away does not hold the next request back unless it is still queued');
});

test('a Codex approval waiting with its card open takes the message box\'s place, the words typed kept, and gives it back once answered or folded', () => {
  const covered = (p) => p.bottom.marks.has(CH.APPROVAL_COVERS);
  const p = askPage('box');
  p.typed('and then tell me what it printed');
  assert.equal(covered(p), false, 'no mark before a request');
  const one = p.card('c1');
  p.noteAsks();
  assert.equal(covered(p), true, 'the bar is marked while the approval waits');
  assert.equal(p.box.value, 'and then tell me what it printed', 'the words typed are still in the box');
  allow(p, one);
  assert.equal(covered(p), false, 'answered here, the box is back at once, before its card goes');
  /* Folded to its title, the card gives the box back, and covers it again when opened. */
  const two = p.card('c2');
  p.noteAsks();
  assert.equal(covered(p), true);
  two.folded = true;
  p.noteAsks();
  assert.equal(covered(p), false, 'folded');
  two.folded = false;
  p.noteAsks();
  assert.equal(covered(p), true, 'open again');
  /* Hidden while another request shows, or answered elsewhere: no approval is waiting, so the box stays. */
  two.el.hidden = true;
  p.noteAsks();
  assert.equal(covered(p), false, 'its card hidden');
  two.el.hidden = false;
  two.item.decision = 'accept';
  p.noteAsks();
  assert.equal(covered(p), false, 'answered elsewhere');
  /* A run of approvals: the box is back between them and gone again as the next comes. */
  const three = p.card('c3');
  p.noteAsks();
  assert.equal(covered(p), true);
  allow(p, three);
  assert.equal(covered(p), false);
  p.card('c4');
  p.noteAsks();
  assert.equal(covered(p), true, 'the next one takes the place again');
});

test('a Codex question over the box, and Implement this plan?, take the message box\'s place as on Codex\'s page, keep the typed words, and give the place back once answered, put away or folded', () => {
  const covered = (p) => p.bottom.marks.has(CH.APPROVAL_COVERS);
  const p = askPage('box');
  p.typed('and then tell me what it printed');
  p.box.selectionStart = p.box.selectionEnd = 27;
  const q = p.question();
  p.noteAsks();
  assert.equal(covered(p), true, 'the bar is marked while the question waits');
  assert.equal(p.doc.activeElement, q.el, 'and the question moves the focus from the message box onto its card, whatever the box holds');
  assert.deepEqual([p.box.value, p.box.selectionStart], ['and then tell me what it printed', 27], 'the words typed and the caret are still in the box');
  /* Answered here: chat.js marks it sent. Its card stays over the box until it leaves, and the box comes back in the
     same frame, so the two never show at once. */
  q.sent = true;
  p.noteAsks(true);
  assert.equal(covered(p), true, 'answered here, its card still there: the box still out of the page');
  p.asked.ask = null;
  p.noteAsks();
  assert.equal(covered(p), false, 'its card gone, the box is back');
  assert.equal(p.doc.activeElement, p.box, 'with the focus in it');
  assert.deepEqual([p.box.value, p.box.selectionStart], ['and then tell me what it printed', 27], 'with the words and caret it had');
  /* Folded, the card gives the box back. */
  const two = p.question('q2');
  p.noteAsks();
  assert.equal(covered(p), true);
  two.askFolded = true;
  p.noteAsks();
  assert.equal(covered(p), false, 'folded');
  two.askFolded = false;
  p.noteAsks();
  assert.equal(covered(p), true, 'open again');
  two.item.decision = 'cancel';
  p.noteAsks();
  assert.equal(covered(p), true, 'answered elsewhere or put away, while its card is still there');
  p.asked.ask = null;
  p.noteAsks();
  assert.equal(covered(p), false, 'and once it goes');
  /* While Implement this plan? shows, it takes the message box's place. */
  p.implementBox.hidden = false;
  p.noteAsks();
  assert.equal(covered(p), true, 'Implement this plan? showing');
  p.implementBox.hidden = true;
  p.noteAsks();
  assert.equal(covered(p), false, 'and gone');
  /* chat.js marks the bar again when a question's card leaves the dock, and focuses the box if the card or nothing had
     the focus. It also marks the bar as Implement this plan? appears and goes, and when the card goes it focuses the
     box again if the card had the focus. */
  const d = PAGE.indexOf('  function dockAsk(entry, on) {');
  const dock = PAGE.slice(d, PAGE.indexOf('\n  }\n', d));
  assert.match(dock, /const had = !!CH && !!document\.activeElement && \(document\.activeElement === document\.body \|\| entry\.el\.contains\(document\.activeElement\)\);\n[\s\S]*else entry\.el\.remove\(\);\n(?:\s*\/\*[^*]*\*\/\n)?\s*if \(CH\) \{ coverBox\(\); if \(had\) refocusBox\(\); \}$/);
  assert.match(PAGE, /function dockedCard\(\) \{\n\s*for \(const e of nodes\.values\(\)\) if \(e\.ccAsk && e\.el\.parentElement === dock && !e\.el\.hidden\) return e;/, 'the card over the box, answered here or not');
  const i = PAGE.indexOf('  function paintImplement() {');
  const body = PAGE.slice(i, PAGE.indexOf('\n  }\n', i));
  assert.match(body, /const going = !id && !implementBox\.hidden;\n\s*const inCard = going && implementBox\.contains\(document\.activeElement\);\n\s*implementBox\.dataset\.plan = id;\n\s*implementBox\.hidden = !id;\n(?:\s*\/\*[^*]*\*\/\n)?\s*if \(CH\) coverBox\(\);\n\s*if \(CH && going && \(inCard \|\| document\.activeElement === document\.body\) && canFocus\(input\) && document\.hasFocus\(\)\) input\.focus\(\);/);
});

test('the box over the context ring closes as an approval or a question takes the message box\'s place, the ring going with the box; a folded card leaves it open', () => {
  /* The log carries the bar's mark, for the rule that stands the request at its foot (codex-chrome.css). */
  const covered = (p) => { assert.equal(p.log.hasAttribute(CH.APPROVAL_COVERS), p.bottom.hasAttribute(CH.APPROVAL_COVERS), 'the log marked with the bar');
    return p.bottom.hasAttribute(CH.APPROVAL_COVERS); };
  const p = askPage('box');
  p.ringBox.hidden = false;
  p.noteAsks();
  assert.equal(p.ringBox.hidden, false, 'nothing waiting, the box stays open');
  const one = p.card('c1');
  p.noteAsks();
  assert.ok(covered(p) && p.ringBox.hidden && p.ringBox.closed === 1, 'closed in the same call that marks the bar');
  allow(p, one);
  const two = p.card('c2');
  two.folded = true;
  p.ringBox.hidden = false;
  p.noteAsks();
  assert.ok(!covered(p) && !p.ringBox.hidden, 'a card folded to its title leaves the message box uncovered and the box over the context ring open');
  two.folded = false;
  p.noteAsks();
  assert.ok(covered(p) && p.ringBox.hidden, 'opened, it takes the place and the box over the ring closes');
  const q = askPage('log');
  q.ringBox.hidden = false;
  q.question();
  q.noteAsks();
  assert.ok(covered(q) && q.ringBox.hidden, 'a question takes the place too, and the box over the ring closes');
  const i = PAGE.indexOf('  function coverBox() {');
  assert.match(PAGE.slice(i, PAGE.indexOf('\n  }\n', i)), /\n {4}if \(on && !ctxBox\.hidden\) closeCtxBox\(\);$/);
});

test('the mark, its rule and the fold button on a Codex page: the box and its row out of the page, Work locally on its own, nothing on the other pages', () => {
  assert.equal(CH.APPROVAL_COVERS, 'data-cx-approval');
  assert.equal(CH.approvalCovers(null), false, 'no approval');
  assert.equal(CH.approvalCovers({ el: { classList: { contains: () => false } } }), true, 'an open card');
  assert.equal(CH.approvalCovers({ el: { classList: { contains: (c) => c === 'folded' } } }), false, 'a folded card');
  const i = PAGE.indexOf('  function coverBox() {');
  assert.ok(i > 0);
  const body = PAGE.slice(i, PAGE.indexOf('\n  }\n', i));
  assert.match(body, /const on = CHR\.approvalCovers\(openPermission\(\)\) \|\| CHR\.questionCovers\(dockedCard\(\)\) \|\| !implementBox\.hidden;/,
    'the approval the page\'s keys answer, the question over the box, Implement this plan?');
  assert.equal(CH.questionCovers(null), false, 'no question');
  assert.equal(CH.questionCovers({ el: { hidden: false } }), true, 'a question\'s card shown');
  assert.equal(CH.questionCovers({ el: { hidden: false }, askFolded: true }), false, 'folded');
  assert.equal(CH.questionCovers({ el: { hidden: true } }), false, 'its card hidden');
  assert.match(body, /bottom\.toggleAttribute\(CHR\.APPROVAL_COVERS, on\)/, 'marks the bottom bar');
  assert.match(body, /log\.toggleAttribute\(CHR\.APPROVAL_COVERS, on\)/, 'and the log');
  assert.match(OWN_CSS, /body\[data-look="codex"\] #log\[data-cx-approval\]::before \{\n\s*content: '';\n\s*order: 1;[\s\S]*?margin-top: auto;\n\}/,
    'the request at the log\'s foot, with the log\'s own mark rather than a :has() on the body');
  assert.match(PAGE, /fill\(entry, entry\.item\);\n(\s*\/\*[^*]*\*\/\n)?\s*if \(CH\) coverBox\(\);/, 'and again when a card is folded or opened with its button');
  assert.match(OWN_CSS, /body\[data-look="codex"\] #bottom\[data-cx-approval\] #composer \{\n\s*display: none;\n\}/, 'the box and its row of buttons, out of the page but not of the document');
  assert.match(OWN_CSS, /body\[data-look="codex"\] #bottom\[data-cx-approval\] \.cx-where \{\n\s*margin-bottom: 0;[\s\S]*?border-radius: 16px;\n\}/, 'Work locally on its own');
  assert.doesNotMatch(SHARED_CSS, /data-cx-approval/, 'nothing in the pages\' shared sheet');
});

test('Work locally gives way to the card of a waiting approval only where the card would not show whole under the header with it, and comes back once the card would', () => {
  /* The card shows whole with Work locally under it: Work locally stays, as Codex's own page keeps its run location
     under a request. */
  assert.equal(CH.whereGivesWay({ card: 200, room: 240, where: 40, away: false }), false);
  assert.equal(CH.whereGivesWay({ card: 240, room: 240, where: 40, away: false }), false, 'just room for it');
  /* It would be cut: Work locally gives way. */
  assert.equal(CH.whereGivesWay({ card: 128.6, room: 113, where: 40, away: false }), true);
  /* Gone, the room has Work locally's height in it: it stays away while the card would be cut with it back, and comes
     back once the card would show whole with it. */
  assert.equal(CH.whereGivesWay({ card: 128.6, room: 153, where: 40, away: true }), true, 'the same page with Work locally gone');
  assert.equal(CH.whereGivesWay({ card: 128.6, room: 169, where: 40, away: true }), false, 'the page 16px taller');
  /* The same page gives the same answer whether Work locally is there or gone, so the two never take turns. */
  for (const card of [90, 128.6, 160, 200]) {
    for (const room of [80, 113, 129, 160, 200]) {
      assert.equal(CH.whereGivesWay({ card, room, where: 40, away: false }), CH.whereGivesWay({ card, room: room + 40, where: 40, away: true }), `a card ${card}px high in ${room}px`);
    }
  }
  /* No card laid out: nothing to give way to. */
  assert.equal(CH.whereGivesWay({ card: 0, room: 10, where: 40, away: false }), false);
  assert.equal(CH.whereGivesWay({ card: NaN, room: 10, where: 40, away: true }), false);
  assert.equal(CH.WHERE_GIVES, 'data-cx-where-gives');
  /* The rule takes Work locally out of the page only while an approval covers the box too, and a goal bar over it then
     ends the panel with corners of its own. */
  assert.match(OWN_CSS, /body\[data-look="codex"\] #bottom\[data-cx-approval\]\[data-cx-where-gives\] \.cx-where \{\n\s*display: none;\n\}/);
  assert.match(OWN_CSS, /body\[data-look="codex"\] #bottom\[data-cx-approval\]\[data-cx-where-gives\] \.goal-bar:not\(\[hidden\]\) \{\n\s*margin-bottom: 0;\n\s*border-bottom: 1px solid transparent;\n\s*border-radius: 16px;\n\}/);
  assert.doesNotMatch(SHARED_CSS, /data-cx-where-gives/, 'nothing in the pages\' shared sheet');
});

test('while an approval has the message box out of the page, its row keeps its layout, and any layout it missed runs as the box comes back, before that frame is drawn', () => {
  /* codex-chrome.js: the button row of a message box wider than the narrow layout. */
  const i = OWN.indexOf('      const fitWords = () => {');
  assert.ok(i > 0);
  assert.match(OWN, /const outOfPage = \(\) => row\.getClientRects\(\)\.length === 0;\n\s*let missed = false;\n\s*const fitWords = \(\) => \{\n\s*queued = false;\n\s*if \(outOfPage\(\)\) \{ missed = true; return; \}\n\s*missed = false;\n\s*const was = row\.dataset\.cxIcons \|\| '';\n\s*mark\(\[\]\);/,
    'not laid out while out of the page, and its marks are kept');
  assert.match(OWN, /if \(outOfPage\(\) \|\| \(row\.clientWidth === width && !missed\)\) return;\n\s*width = row\.clientWidth;\n\s*const withPage = [^\n]*;\n\s*if \(missed \|\| withPage\) fitWords\(\); else later\(\);/,
    'out of the page, its width of 0 is not recorded');
  /* composer-fit.js, the narrow box's row. */
  assert.match(FIT, /const outOfPage = \(\) => !!document\.body && document\.body\.dataset\.look === 'codex' && composer\.getClientRects\(\)\.length === 0;/, 'a Codex page\'s box only');
  assert.match(FIT, /function fitRow\(\) \{\n\s*boxWait = false;\n\s*if \(outOfPage\(\)\) \{ queued = false; missed = true; return; \}/);
  assert.match(FIT, /if \(outOfPage\(\) \|\| \(composer\.clientWidth === width && !missed\)\) return;\n\s*width = composer\.clientWidth;\n\s*if \(missed\) now\(\);\n\s*else if \(width !== fittedAt\) \{ if \(seen\.some\(\(e\) => e\.target === root\)\) now\(\); else \{ boxWait = true; later\(\); \} \}/,
    'while out of the page its width of 0 is not recorded; when it is back, the observer lays out what it missed at once, and a width it was never laid out at is laid out only with the page\'s root (composer-fit-frame.test.js)');
});
