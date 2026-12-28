// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The cards and dialogs of a Codex conversation's page, matched to Codex's own:
 *   a question       Codex's question (request_user_input) with nothing picked is answered on Enter, from its card,
 *                    the log, the page or the empty message box, with the answer that has the focus, else its first,
 *                    as Codex's card starts on that answer; a question that comes in takes the focus on its first answer
 *                    by the rule for approvals: from anything that takes no typed text, and from the message box
 *                    only while it is empty and the page has put the focus back there; it counts down to Codex's own
 *                    answer only when Codex gives the time
 *   a subagent's     request is in Codex's words, naming the subagent (codex-request-cards.test.js holds them)
 *   the plan card    its box for what to do instead shows an ellipsis where its row is too narrow
 *   a file's row     the file's name stays whole before its folder, which gives up its room first
 *   Full access      Shift+Tab in the message box asks in the page's own dialog, as the approval menu does
 *   Review hooks     the dialog keeps the focus inside it while it is open, as Codex's does
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const A = require('../../media/asks.js');
const HK = require('../../media/codex-hooks.js');
const CH = require('../../media/codex-chrome.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const TL_CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.css'), 'utf8');
const CHROME = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.js'), 'utf8');

/* ---- a question ---- */

test("a question Codex answers by itself shows a countdown only when Codex sends the time limit, and otherwise a line saying Codex will answer it", () => {
  const at = 1000000;
  const asked = (more) => ({ kind: 'question', blocking: false, at, ...more });
  assert.equal(A.selfAnswerLine(asked({ autoResolveMs: 30000 }), at + 1000, 'Codex'), 'Codex answers this itself in 29s if you do not.');
  assert.equal(A.selfAnswerLine(asked({}), at + 1000, 'Codex'), 'Codex answers this itself if you do not.', 'no seconds without autoResolveMs');
});

/* codex-chat.js's cxShownField, cxFirstAnswers, cxPickFirst and chat.js's focusComingQuestion run on stand-ins for the page: `focus` is
   where the keyboard starts ('box', 'log' or 'nothing'); the card is one question (several, shown one at a time, when
   `one` is false) of `answers` answers, Other last, and a box for words when it has none. */
function questionPage({ focus = 'log', answers = 2, one = true, agent = 'Codex' } = {}) {
  const a = PAGE.indexOf('  function cxShownField(ask) {');
  /* codex-chat.js holds them, cxShownField to cxPageArrow. */
  const b = PAGE.indexOf('\n  }\n', PAGE.indexOf('  function cxPageArrow(', a)) + 4;
  const i = PAGE.indexOf('  function focusComingQuestion(tries) {');
  const j = PAGE.indexOf("  /* Whether the page's Find in session bar is open. */", i);
  assert.ok(a > 0 && b > a && i > 0 && j > i, 'chat.js has the two pieces this cuts out');
  const doc = { activeElement: null, hasFocus: () => true, querySelectorAll: () => [] };
  const node = (kind, extra = {}) => ({ kind, focus() { doc.activeElement = this; }, closest(sel) { return kind === 'textarea' && sel === CH.TYPED_FIELD ? this : null; }, ...extra });
  const radio = (n, other) => node('radio', { type: 'radio', checked: false, disabled: false, dataset: other ? { other: 'own' } : {}, n,
    click() { if (!this.disabled) { for (const r of radios) r.checked = false; this.checked = true; } } });
  const radios = [...Array.from({ length: answers }, (_, n) => radio(n, false)), radio(answers, true)];
  const own = node('text', { type: 'text' });
  const field = { querySelectorAll: (sel) => (sel === '.q-option input' ? radios : []), querySelector: (sel) => (sel === 'input[type="text"], textarea' && !answers ? own : null) };
  const shown = one ? '.q-field' : '.q-field:not([hidden])';
  const ask = { askFolded: false, el: node('card', { classList: { contains: (c) => (one ? c === 'q-one' : c === 'q-paged') } }), form: { querySelector: (sel) => (sel === shown ? field : null) } };
  const box = node('textarea', { value: '' });
  const log = node('div');
  const frames = [];
  const env = { AGENT: agent, LOOK: agent === 'Codex' ? 'codex' : 'panel', document: doc, input: box, dockedAsk: () => ask, askFocused: new WeakSet(), ASK_FOCUS_FRAMES: 10,
    canFocus: (x) => !!x && !x.disabled && !x.unshown, canFocusIn: () => true, window: { CodexChrome: CH }, requestAnimationFrame: (f) => frames.push(f) };
  // eslint-disable-next-line no-new-func
  const run = new Function(...Object.keys(env), `${PAGE.slice(a, b)}\nconst hook = (name) => ({ cxShownField, cxFirstAnswers })[name] || null;\n${PAGE.slice(i, j)}\nreturn { cxShownField, cxFirstAnswers, cxPickFirst, focusComingQuestion };`);
  const fns = run(...Object.values(env));
  doc.activeElement = focus === 'box' ? box : focus === 'log' ? log : null;
  return { ...fns, ask, radios, own, doc, box, log, frames };
}

test("Enter on a Codex question with no answer picked chooses its first answer, or the one with the focus, as Codex's card starts on the first", () => {
  const p = questionPage();
  assert.deepEqual(p.cxFirstAnswers(p.ask).map((r) => r.n), [0, 1], 'its answers, not its own words\' row');
  assert.equal(p.cxPickFirst(p.ask, null), true);
  assert.deepEqual(p.radios.map((r) => r.checked), [true, false, false], 'the first picked');
  assert.equal(p.cxPickFirst(p.ask, null), false, 'with one picked, Enter sends that one: nothing more is picked');
  const q = questionPage();
  assert.equal(q.cxPickFirst(q.ask, q.radios[1]), true);
  assert.deepEqual(q.radios.map((r) => r.checked), [false, true, false], 'the answer with the focus');
  /* A card of several questions picks the first answer of the question it shows, and Enter then goes on to the next
     question, as on Codex's card, where Enter takes the answer the card starts on. */
  const paged = questionPage({ one: false });
  assert.equal(paged.cxPickFirst(paged.ask, null), true, 'several questions: the one shown');
  assert.deepEqual(paged.radios.map((r) => r.checked), [true, false, false]);
  for (const [what, page] of [['no answers', questionPage({ answers: 0 })], ['a Claude Code page', questionPage({ agent: 'Claude Code' })]]) {
    assert.equal(page.cxPickFirst(page.ask, null), false, `${what}: nothing to pick`);
    assert.ok(page.radios.every((r) => !r.checked), what);
  }
});

test("chat.js answers a Codex question with its first answer on Enter from the card, the log or the page, and from the empty message box", () => {
  assert.match(PAGE, /const cxEnter = hook\('cxPageEnter'\);\n\s*const reach = !!ask && !typing && !ownButton && \(LOOK === 'codex' \? \(ask\.el\.contains\(at\) \? !cxCovered\(ask\.el\) : !!cxEnter && cxEnter\(ask, e, at\)\) : at === document\.body \|\| at === log \|\| ask\.el\.contains\(at\)\);\n[^\n]*\n\s*const cxPick = hook\('cxPickFirst'\);\n\s*if \(reach && \(\(cxPick \? cxPick\(ask, at\) : false\) \|\| can\)\) \{ e\.preventDefault\(\); answerAsk\(ask, true\); return; \}/,
    'the question shown has its first answer picked before Enter goes on, even with another question answered');
  assert.match(PAGE, /const asked = LOOK === 'codex' && !waiting && !String\(input\.value \|\| ''\)\.trim\(\) && !\(menu && menu\.items\.length\) \? dockedAsk\(\) : null;\n\s*const cxPick = hook\('cxPickFirst'\);\n\s*if \(asked && !asked\.askFolded && \(\(cxPick \? cxPick\(asked, null\) : false\) \|\| asked\.form\.querySelector\('input:checked'\)\)\) \{ e\.preventDefault\(\); answerAsk\(asked, true\); return; \}/,
    'the empty box\'s Enter, after an approval\'s');
});

test('a Codex question that comes in takes the focus on its card from the log, nowhere or the message box, as an approval does, since it takes the box\'s place', () => {
  for (const at of ['log', 'nothing']) {
    const p = questionPage({ focus: at });
    p.focusComingQuestion(0);
    assert.equal(p.doc.activeElement, p.ask.el, `from ${at}: on the card itself, as on Codex's question card`);
  }
  const several = questionPage({ one: false });
  several.focusComingQuestion(0);
  assert.equal(several.doc.activeElement, several.ask.el, 'a card of several questions too');
  const words = questionPage({ answers: 0 });
  words.focusComingQuestion(0);
  assert.equal(words.doc.activeElement, words.own, 'a question with no answers to pick: in its text box, as on Codex\'s card');
  /* As with approvals, the question also takes the focus from the message box, whatever the box holds, since it
     takes the box's place. */
  const typing = questionPage({ focus: 'box' });
  typing.box.value = 'a draft';
  typing.focusComingQuestion(0);
  assert.equal(typing.doc.activeElement, typing.ask.el, 'from the message box the user is typing in, as on Codex\'s question card');
  assert.equal(typing.box.value, 'a draft', 'the words typed left in the box');
  const empty = questionPage({ focus: 'box' });
  empty.focusComingQuestion(0);
  assert.equal(empty.doc.activeElement, empty.ask.el, 'from the empty box');
  const other = questionPage({ focus: 'log' });
  const find = { kind: 'textarea', closest(sel) { return sel === CH.TYPED_FIELD ? this : null; } };
  other.doc.activeElement = find;
  other.focusComingQuestion(0);
  assert.equal(other.doc.activeElement, find, 'not from another field, such as the Find bar\'s');
  /* The question takes the focus only once: moved to the log afterwards, it stays there. */
  typing.log.focus();
  typing.focusComingQuestion(0);
  assert.equal(typing.doc.activeElement, typing.log);
  /* When its card is not drawn yet, the card takes the focus once it is. */
  const late = questionPage({ focus: 'log' });
  late.ask.el.unshown = true;
  late.focusComingQuestion(0);
  assert.equal(late.doc.activeElement, late.log);
  late.ask.el.unshown = false;
  while (late.frames.length) late.frames.shift()();
  assert.equal(late.doc.activeElement, late.ask.el);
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
  assert.match(PAGE, /else (?:\{\n\s*)?api\.postMessage\(\{ type: 'setOption', id, value: sel\.value, \.\.\.\(id === 'mode' && LOOK === 'codex' && CH \? \{ inPage: true \} : \{\}\) \}\);/);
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
    /* focus() also fires the document's focusin listeners, as a browser does. */
    focus() { doc.activeElement = this; for (const fn of [...((doc.listeners && doc.listeners.focusin) || [])]) fn({ type: 'focusin', target: this }); },
    /* Ignores its selector: the dialog's key handling only ever asks for FOCUSABLE (codex-chrome.js focusables). */
    querySelectorAll() {
      const out = [];
      const walk = (n) => { for (const c of n.children) if (c && typeof c === 'object') { if (['BUTTON', 'A', 'INPUT', 'TEXTAREA', 'SELECT'].includes(c.tagName)) out.push(c); walk(c); } };
      walk(this);
      return out;
    },
    find(pred) { for (const c of this.children) { if (!c || typeof c !== 'object') continue; if (pred(c)) return c; const f = c.find(pred); if (f) return f; } return null; },
  };
  return e;
}

test('the Review hooks dialog takes the focus inside it, on its first hook, and keeps it there as Codex\'s does: Tab and Shift+Tab go round its controls, and Esc closes it wherever the focus is', () => {
  const was = global.document;
  const doc = { activeElement: null, listeners: {} };
  doc.addEventListener = (type, fn) => { (doc.listeners[type] = doc.listeners[type] || []).push(fn); };
  doc.removeEventListener = (type, fn) => { doc.listeners[type] = (doc.listeners[type] || []).filter((f) => f !== fn); };
  doc.body = fakeEl('body', doc);
  doc.createElement = (t) => fakeEl(t, doc);
  global.document = doc;
  /* A key pressed where the focus is, sent to the document's keydown listeners. */
  const press = (key, shiftKey = false) => {
    const ev = { key, shiftKey, target: doc.activeElement, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {} };
    for (const fn of [...(doc.listeners.keydown || [])]) fn(ev);
    return ev;
  };
  try {
    const el = (tag, cls, text) => { const e = fakeEl(tag, doc); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const dock = el('div', 'dock');
    const form = el('form', 'form');
    dock.append(form);
    const input = el('textarea');
    doc.body.append(dock);
    const part = HK.create({ api: { postMessage() {} }, el, icon: (n) => el('span', `codicon codicon-${n}`), dock, form, tools: el('div', 'tools'), input });
    part.onMessage({ type: 'codexHooks', hooks: [{ key: 'a', eventName: 'preToolUse', trustStatus: 'untrusted', command: 'echo a', source: 'project' }] });
    part.open();
    const box = part.dialog().box;
    const tick = box.find((x) => x.classList.contains('cx-hk-tick'));
    const more = box.find((x) => x.classList.contains('cx-hk-more'));
    const button = (words) => box.find((x) => x.tagName === 'BUTTON' && x.textContent === words);
    const allow = button('Allow selected');
    const names = new Map([[tick, 'tick'], [more, 'Details'], [button('settings'), 'settings'], [button('Not now'), 'Not now'], [button('Allow all'), 'Allow all'], [allow, 'Allow selected']]);
    const went = (shift) => { const ev = press('Tab', shift); return [names.get(doc.activeElement) || 'outside', ev.defaultPrevented]; };
    assert.equal(allow.disabled, true, 'Allow selected waits for a pick');
    assert.equal(doc.activeElement, tick, 'the focus on the first hook\'s box, in the dialog');
    assert.equal(box.tabIndex, -1, 'the dialog itself can hold the focus');
    assert.deepEqual([went(false), went(false), went(false), went(false), went(false)],
      [['Details', true], ['settings', true], ['Not now', true], ['Allow all', true], ['tick', true]], 'Tab goes round its controls, from Allow all (Allow selected waits for a pick) back to the hook\'s box');
    assert.deepEqual([went(true), went(true)], [['Allow all', true], ['Not now', true]], 'and Shift+Tab back round them');
    input.focus();
    assert.equal(names.get(doc.activeElement), 'Not now', 'focus moved outside it goes back to the control that had it');
    doc.activeElement = doc.body;
    press('Escape');
    assert.equal(part.dialog(), null, 'Esc closes it with the focus outside it');
    assert.equal(doc.activeElement, input, 'and the message box has the focus');
    assert.equal(press('Tab').defaultPrevented, false, 'once it is closed Tab is the page\'s again');
    assert.deepEqual([(doc.listeners.keydown || []).length, (doc.listeners.focusin || []).length], [0, 0], 'it lets go of the page\'s keys and focus');
  } finally { global.document = was; }
});
