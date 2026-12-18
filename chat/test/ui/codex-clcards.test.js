// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The cards and dialogs of a Codex conversation's page, as Codex's own page has them:
 *   a question       Codex's question (request_user_input) with nothing picked answers with its first answer on Enter,
 *                    from its card, the log, the page or the empty message box, as Codex's card starts on that answer;
 *                    one that comes in takes the focus on its first answer by an approval's rule: from what takes no
 *                    typed text, and from the message box only while it is empty with the focus the page put back
 *                    there; it counts down to Codex's own answer only when Codex gives the time
 *   a subagent's     request is asked in Codex's words that name it (codex-request-cards.test.js has the words)
 *   the plan card    its box to say what to do instead is cut with an ellipsis, and names Codex
 *   a file's row     the file's name stays whole before its folder, which gives up its room first
 *   Full access      Shift+Tab in the message box asks in the page's own dialog, as the approval menu does
 *   Review hooks     the dialog takes the focus inside it, on its first hook, so that Esc closes it
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const A = require('../../media/asks.js');
const HK = require('../../media/codex-hooks.js');
const CH = require('../../media/codex-chrome.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const TL_CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.css'), 'utf8');
const CHROME = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.js'), 'utf8');

/* ---- a question ---- */

test("a question Codex answers itself counts down only when Codex gives the time; without it the card says only that", () => {
  const at = 1000000;
  const asked = (more) => ({ kind: 'question', blocking: false, at, ...more });
  assert.equal(A.selfAnswerLine(asked({ autoResolveMs: 30000 }), at + 1000, 'Codex'), 'Codex answers this itself in 29s if you do not.');
  assert.equal(A.selfAnswerLine(asked({}), at + 1000, 'Codex'), 'Codex answers this itself if you do not.', 'no seconds without autoResolutionMs');
});

/* chat.js's cxFirstAnswers, cxPickFirst and focusComingQuestion run on stand-ins for the page: `focus` is where the
   keyboard starts ('box', 'log' or 'nothing'); the card is one question of `answers` answers, Other last. */
function questionPage({ focus = 'log', answers = 2, one = true, agent = 'Codex', putBack = false } = {}) {
  const a = PAGE.indexOf('  function cxFirstAnswers(ask) {');
  const b = PAGE.indexOf('  /* Answers question `entry` with what its form holds', a);
  const i = PAGE.indexOf('  function focusComingQuestion(tries) {');
  const j = PAGE.indexOf("  /* Whether the page's Find in session bar is open. */", i);
  assert.ok(a > 0 && b > a && i > 0 && j > i, 'the functions are where they were');
  const doc = { activeElement: null, hasFocus: () => true, querySelectorAll: () => [] };
  const node = (kind, extra = {}) => ({ kind, focus() { doc.activeElement = this; }, closest(sel) { return kind === 'textarea' && sel === CH.TYPED_FIELD ? this : null; }, ...extra });
  const radio = (n, other) => node('radio', { type: 'radio', checked: false, disabled: false, dataset: other ? { other: 'own' } : {}, n,
    click() { if (!this.disabled) { for (const r of radios) r.checked = false; this.checked = true; } } });
  const radios = [...Array.from({ length: answers }, (_, n) => radio(n, false)), radio(answers, true)];
  const field = { querySelectorAll: (sel) => (sel === '.q-option input' ? radios : []) };
  const ask = { askFolded: false, el: { classList: { contains: (c) => c === 'q-one' && one } }, form: { querySelector: (sel) => (sel === '.q-field' ? field : null) } };
  const box = node('textarea', { value: '' });
  const log = node('div');
  const frames = [];
  /* The page put the focus back in the empty box after the request before (`putBack`), nothing typed since. */
  const env = { AGENT: agent, document: doc, input: box, dockedAsk: () => ask, askFocused: new WeakSet(), ASK_FOCUS_FRAMES: 10,
    refocusedAt: putBack ? 2 : -Infinity, typedAt: putBack ? 1 : 3,
    canFocus: (x) => !!x && !x.disabled && !x.unshown, canFocusIn: () => true, window: { CodexChrome: CH }, requestAnimationFrame: (f) => frames.push(f) };
  // eslint-disable-next-line no-new-func
  const run = new Function(...Object.keys(env), `${PAGE.slice(a, b)}\n${PAGE.slice(i, j)}\nreturn { cxFirstAnswers, cxPickFirst, focusComingQuestion };`);
  const fns = run(...Object.values(env));
  doc.activeElement = focus === 'box' ? box : focus === 'log' ? log : null;
  return { ...fns, ask, radios, doc, box, log, frames };
}

test("Enter on a Codex question with nothing picked picks its first answer, or the one with the focus, as Codex's card starts on its first", () => {
  const p = questionPage();
  assert.deepEqual(p.cxFirstAnswers(p.ask).map((r) => r.n), [0, 1], 'its answers, not its own words\' row');
  assert.equal(p.cxPickFirst(p.ask, null), true);
  assert.deepEqual(p.radios.map((r) => r.checked), [true, false, false], 'the first picked');
  assert.equal(p.cxPickFirst(p.ask, null), false, 'with one picked, Enter sends that one: nothing more is picked');
  const q = questionPage();
  assert.equal(q.cxPickFirst(q.ask, q.radios[1]), true);
  assert.deepEqual(q.radios.map((r) => r.checked), [false, true, false], 'the answer with the focus');
  for (const [what, page] of [['several questions', questionPage({ one: false })], ['no answers', questionPage({ answers: 0 })], ['a Claude Code page', questionPage({ agent: 'Claude Code' })]]) {
    assert.equal(page.cxPickFirst(page.ask, null), false, `${what}: nothing to pick`);
    assert.ok(page.radios.every((r) => !r.checked), what);
  }
});

test("chat.js answers a Codex question with its first answer on Enter from the card, the log or the page, and from the empty message box", () => {
  assert.match(PAGE, /const reach = !!ask && !typing && !ownButton && \(at === document\.body \|\| at === log \|\| ask\.el\.contains\(at\)\);\n[^\n]*\n\s*if \(reach && \(can \|\| cxPickFirst\(ask, at\)\)\) \{ e\.preventDefault\(\); answerAsk\(ask, true\); return; \}/);
  assert.match(PAGE, /const asked = AGENT === 'Codex' && !waiting && !String\(input\.value \|\| ''\)\.trim\(\) && !\(menu && menu\.items\.length\) \? dockedAsk\(\) : null;\n\s*if \(asked && !asked\.askFolded && \(asked\.form\.querySelector\('input:checked'\) \|\| cxPickFirst\(asked, null\)\)\) \{ e\.preventDefault\(\); answerAsk\(asked, true\); return; \}/,
    'the empty box\'s Enter, after an approval\'s');
});

test('a Codex question that comes in takes the focus on its first answer from the log or nowhere, and from the message box only as an approval does', () => {
  for (const at of ['log', 'nothing']) {
    const p = questionPage({ focus: at });
    p.focusComingQuestion(0);
    assert.equal(p.doc.activeElement, p.radios[0], `from ${at}`);
  }
  const typing = questionPage({ focus: 'box' });
  typing.focusComingQuestion(0);
  assert.equal(typing.doc.activeElement, typing.box, 'the message box keeps it: the user may be typing there');
  /* By the approvals' rule: from the empty box the page put the focus back in, so that Enter answers one after another. */
  const run = questionPage({ focus: 'box', putBack: true });
  run.focusComingQuestion(0);
  assert.equal(run.doc.activeElement, run.radios[0], 'from the empty box the page put the focus back in after the request before');
  /* Its one chance taken, the focus on the log after it stays there. */
  typing.log.focus();
  typing.focusComingQuestion(0);
  assert.equal(typing.doc.activeElement, typing.log);
  /* Its card not drawn yet: its first answer takes the focus once it can. */
  const late = questionPage({ focus: 'log' });
  for (const r of late.radios) r.unshown = true;
  late.focusComingQuestion(0);
  assert.equal(late.doc.activeElement, late.log);
  for (const r of late.radios) r.unshown = false;
  while (late.frames.length) late.frames.shift()();
  assert.equal(late.doc.activeElement, late.radios[0]);
  assert.match(PAGE, /const entry = openPermission\(\);\n\s*if \(!entry\) \{ focusComingQuestion\(tries\); return; \}/, 'with no approval waiting, noteAsks looks for a question');
});

/* ---- the plan card and a file's row ---- */

test("the plan card's box to say what to do instead is cut with an ellipsis where its row is too narrow", () => {
  assert.match(TL_CSS, /\.cx-impl-no \{\n\s*min-width: 0;\n\}/);
  assert.match(TL_CSS, /\.cx-impl-no > \.cx-impl-words \{[^}]*flex: 1 1 auto;[^}]*min-width: 0;[^}]*text-overflow: ellipsis;[^}]*white-space: nowrap;[^}]*overflow: hidden;/);
  assert.match(TL_CSS, /\.cx-impl-no > \.cx-impl-words::placeholder \{\n\s*text-overflow: ellipsis;/);
});

test("a file's row keeps the file's name whole: its folder gives up its room first", () => {
  assert.match(TL_CSS, /body\.cx-tl #log \.tool-head > \.tool-dir:not\(\[hidden\]\) \{\n\s*flex-shrink: 100000;\n\}/);
});

/* ---- Full access ---- */

test("Shift+Tab's change to Full access asks in the page's own dialog, as the approval menu's does, and gives the box the focus back", () => {
  assert.match(PAGE, /else api\.postMessage\(\{ type: 'setOption', id, value: sel\.value, \.\.\.\(id === 'mode' && AGENT === 'Codex' && CH \? \{ inPage: true \} : \{\}\) \}\);/);
  const body = CHROME.slice(CHROME.indexOf('    function askFullAccess(m) {'));
  assert.match(body, /const from = document\.activeElement;\n\s*const fromBox = !!from && from\.id === 'input';/);
  assert.match(body, /api\.postMessage\(\{ type: 'fullAccessAnswer', id, ok: yes === true \}\);\n\s*if \(fromBox && from\.isConnected\) from\.focus\(\);\n\s*else if \(!yes && modeBtn && modeBtn\.isConnected\) modeBtn\.focus\(\);/);
});

/* ---- Review hooks ---- */

function fakeEl(tag, doc) {
  const e = {
    tagName: String(tag).toUpperCase(), children: [], parent: null, className: '', dataset: {}, attrs: {}, listeners: {}, hidden: false, disabled: false,
    title: '', type: '', _text: '', checked: false, tabIndex: 0,
    get textContent() { return this._text + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); },
    set textContent(t) { this._text = String(t); this.children = []; },
    get classList() {
      const self = this;
      const list = () => self.className.split(/\s+/).filter(Boolean);
      return { add: (...c) => { self.className = [...new Set([...list(), ...c])].join(' '); }, remove: (...c) => { self.className = list().filter((x) => !c.includes(x)).join(' '); },
        toggle: (c, on) => { const want = on === undefined ? !list().includes(c) : !!on; if (want) self.classList.add(c); else self.classList.remove(c); return want; }, contains: (c) => list().includes(c) };
    },
    append(...kids) { for (const k of kids) { if (k && typeof k === 'object') { if (k.parent) k.remove(); k.parent = this; } this.children.push(k); } },
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    contains(x) { for (let p = x; p; p = p.parent) if (p === this) return true; return false; },
    focus() { doc.activeElement = this; },
    find(pred) { for (const c of this.children) { if (!c || typeof c !== 'object') continue; if (pred(c)) return c; const f = c.find(pred); if (f) return f; } return null; },
  };
  return e;
}

test('the Review hooks dialog takes the focus inside it, on its first hook, so that Esc reaches it and closes it', () => {
  const was = global.document;
  const doc = { activeElement: null };
  doc.body = fakeEl('body', doc);
  doc.createElement = (t) => fakeEl(t, doc);
  global.document = doc;
  try {
    const el = (tag, cls, text) => { const e = fakeEl(tag, doc); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const dock = el('div', 'dock');
    const form = el('form', 'form');
    dock.append(form);
    const input = el('textarea');
    const part = HK.create({ api: { postMessage() {} }, el, icon: (n) => el('span', `codicon codicon-${n}`), dock, form, tools: el('div', 'tools'), input });
    part.onMessage({ type: 'codexHooks', hooks: [{ key: 'a', eventName: 'preToolUse', trustStatus: 'untrusted', command: 'echo a', source: 'project' }] });
    part.open();
    const box = part.dialog().box;
    const tick = box.find((x) => x.classList.contains('cx-hk-tick'));
    const allow = box.find((x) => x.tagName === 'BUTTON' && x.textContent === 'Allow selected');
    assert.equal(allow.disabled, true, 'Allow selected waits for a pick');
    assert.equal(doc.activeElement, tick, 'the focus on the first hook\'s box, in the dialog');
    assert.ok(box.contains(doc.activeElement));
    assert.equal(box.tabIndex, -1, 'the dialog itself can hold the focus');
    for (const fn of box.listeners.keydown) fn({ key: 'Escape', target: tick, preventDefault() {}, stopPropagation() {} });
    assert.equal(part.dialog(), null, 'Esc closes it');
    assert.equal(doc.activeElement, input, 'and the message box has the focus');
  } finally { global.document = was; }
});
