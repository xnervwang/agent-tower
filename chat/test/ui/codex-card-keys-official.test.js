// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the keys of a Codex page's waiting cards follow Codex's own card more closely. No card handles a key while a
 * menu, a list or a dialog is open over the page (media/chat.js cxCovered, the cards of media/codex-timeline.js and
 * media/codex-ask.js). An answer picked with Up or Down is scrolled into sight on a card that scrolls (cxIntoView,
 * codex-ask.js intoView). The model's questions handle the arrows and Enter on their card, and Esc and the Dismiss
 * button at their head put the card away and leave nothing focused (codex-ask.js arrowKey, putAway). Implement this
 * plan? marks the picked answer with Up and Down arrows at the end of its row, dismisses the question when Enter is
 * pressed with the box emptied, and handles Esc from the page (codex-timeline.js). Esc pressed in the message box or
 * another text field does not reach a question's card (codex-timeline.js, deps.pageCardKey).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const CT = require('../../media/codex-timeline.js');
const CA = require('../../media/codex-ask.js');
const vm = require('../../src/ui/view-model.js');
const { el, icon, findIn, findAll, fire, fakeDocument } = require('./codex-fake-page');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const TL_CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.css'), 'utf8');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
/* Codex's own 12px up arrow, its path copied unchanged from arrow-up-lg-light-12 in its webview's icon set. */
const CODEX_ARROW = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M5.64375 1.809375c0.215625-0.140625 0.496875-0.140625 0.7125 0l0.103125 0.084375 3.328125 3.31875c0.15 0.159375 0.15 0.4125 0 0.571875-0.159375 0.15-0.4125 0.15-0.571875 0l-2.8125-2.821875v7.040625c0 0.215625-0.178125 0.39375-0.403125 0.39375-0.225 0-0.403125-0.178125-0.403125-0.39375v-7.040625l-2.8125 2.821875c-0.159375 0.15-0.4125 0.15-0.571875 0-0.15-0.159375-0.15-0.4125 0-0.571875l3.328125-3.31875 0.103125-0.084375z" fill="currentColor"/></svg>';

/* ---------- chat.js: the arrows scroll the picked answer into sight on a card that scrolls ---------- */

/* A Codex question card with three answers, whose answer list scrolls when `scrolls` is set; codex-chat.js's cxCardKey
   runs on it. */
function scrollCard(scrolls) {
  const doc = { activeElement: null };
  const node = (tag, cls = '', extra = {}) => {
    const n = { tagName: tag.toUpperCase(), className: cls, parent: null, dataset: {}, type: '', checked: false, disabled: false, scrollHeight: 20, clientHeight: 20, ...extra,
      get parentElement() { return n.parent; },
      focus() { doc.activeElement = n; },
      closest(sel) {
        const ok = (x, s) => { const m = /^([a-z]*)((?:\.[\w-]+)*)$/i.exec(s.trim()); return !!m && (!m[1] || x.tagName === m[1].toUpperCase()) && m[2].split('.').filter(Boolean).every((c) => String(x.className).split(/\s+/).includes(c)); };
        for (let x = n; x; x = x.parent) if (String(sel).split(',').some((s) => ok(x, s))) return x;
        return null;
      },
      contains(o) { for (let x = o; x; x = x.parent) if (x === n) return true; return false; } };
    return n;
  };
  const card = node('div', 'question cc-ask', { classList: { contains: (c) => c === 'q-one' } });
  /* The answers' box shows 120px; each answer's row is 40px tall, 100px below the one before it. */
  const form = node('form', 'q-form', { parent: card, scrollHeight: scrolls ? 300 : 120, clientHeight: 120, scrollTop: 0, getBoundingClientRect: () => ({ top: 0, bottom: 120 }) });
  const field = node('fieldset', 'q-field', { parent: form });
  const seen = [];
  const inputs = [0, 1, 2].map((n) => {
    const row = node('label', 'q-option', { parent: field, getBoundingClientRect: () => ({ top: n * 100 - form.scrollTop, bottom: n * 100 + 40 - form.scrollTop }),
      scrollIntoView: (o) => seen.push([row, o]) });
    const i = node('input', '', { parent: row, type: 'radio' });
    i.click = () => { for (const x of inputs) x.checked = false; i.checked = true; };
    return i;
  });
  field.querySelectorAll = (sel) => (sel === '.q-option input' || sel === 'input' ? inputs : []);
  field.querySelector = () => null;
  form.querySelector = () => field;
  form.querySelectorAll = () => [field];
  const entry = { el: card, form, qPage: 0, askFolded: false, sent: false, item: { kind: 'question' } };
  const a = PAGE.indexOf('  function cxShownField(ask) {');
  /* codex-chat.js holds them, cxShownField to cxPageArrow. */
  const b = PAGE.indexOf('\n  }\n', PAGE.indexOf('  function cxPageArrow(', a)) + 4;
  // eslint-disable-next-line no-new-func
  const { cxCardKey } = new Function('AGENT', 'P', 'document', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${PAGE.slice(a, b)}\nreturn { cxCardKey };`)('Codex', P, doc);
  card.focus();
  const press = (k, target = doc.activeElement) => {
    const e = { key: k, target, defaultPrevented: false, isComposing: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, preventDefault() { e.defaultPrevented = true; } };
    cxCardKey(entry, e);
  };
  return { doc, inputs, seen, press, form, rows: inputs.map((i) => i.parent) };
}

test('Up and Down scroll the answer they pick into sight when the card scrolls, as Codex\'s card does on a page too short for it, and scroll nothing when it does not', () => {
  const c = scrollCard(true);
  c.press('ArrowDown');
  assert.equal(c.form.scrollTop, 20, 'the answer list scrolls by 20px, just enough to show the second answer\'s row');
  c.press('ArrowDown');
  assert.equal(c.form.scrollTop, 120, 'and then the third\'s');
  c.press('ArrowUp');
  c.press('ArrowUp');
  assert.equal(c.form.scrollTop, 0, 'Up back to the first answer scrolls back to its row');
  assert.deepEqual(c.seen, [], 'only the answer list scrolls; scrollIntoView is not used, as it would move the page too');
  const still = scrollCard(false);
  still.press('ArrowDown');
  assert.deepEqual([still.form.scrollTop, still.seen], [0, []], 'a card that fits scrolls nothing, not even the log under it');
  /* With the focus on an answer, the focus moves with the pick, and the newly focused answer scrolls into sight. */
  const along = scrollCard(true);
  along.inputs[0].focus();
  along.press('ArrowDown');
  assert.deepEqual([along.doc.activeElement, along.form.scrollTop], [along.inputs[1], 0]);
});

test('chat.js lets a Codex question\'s card handle no key while something is open over the page: arrows, Enter and number keys', () => {
  assert.match(PAGE, /const cxCardKeys = hook\('askCardKeys'\);\n\s*if \(cxCardKeys\) cxCardKeys\(entry\);/);
  assert.match(PAGE, /function askCardKeys\(entry\) \{\n\s*entry\.el\.addEventListener\('keydown', \(e\) => \{ if \(!cxCovered\(entry\.el\)\) cxCardKey\(entry, e\); \}\);/);
  assert.match(PAGE, /\(LOOK === 'codex' \? \(ask\.el\.contains\(at\) \? !cxCovered\(ask\.el\) : !!cxEnter && cxEnter\(ask, e, at\)\) : at === document\.body \|\| at === log \|\| ask\.el\.contains\(at\)\);/,
    'Enter in the card, as from outside it; other pages keep their existing rule');
  assert.match(PAGE, /\(!openPermission\(\) && !!dockedAsk\(\) && cxCovered\(dockedAsk\(\)\.el\)\)\)\) return;/, 'a number, on a question\'s card and not a request\'s');
  assert.match(PAGE, /pageCardKey: \(e\) => P\.pageCardKey\(e, e\.target\), covered: \(card\) => cxCovered\(card\),\n\s*menuOpen: \(\) => !!menu, lines: \(\) => markLines\(\) \}\)/, 'and the timeline\'s cards are told');
  assert.match(PAGE, /window\.CodexComposer\.create\(\{[^\n]*\n(?:\s*\/\*[^\n]*\*\/\n)\s*covered: \(card\) => cxCovered\(card\),/, 'and so are the model\'s questions');
  assert.match(PAGE, /if \(coming && CT && typeof CT\.implementComing === 'function'\) CT\.implementComing\(\);/, 'and a plan\'s question starts picked');
});

/* ---------- Implement this plan? ---------- */

/* Implement this plan? built on a stand-in document that keeps its keydown listeners, with plan mode on; `covered()`
   says whether something is open over the page. */
function implement() {
  const box = el('div', 'implement-ask');
  const yesOld = el('button', 'implement-yes');
  const noOld = el('button', 'implement-no');
  const plan = el('button', 'on');
  const counts = { yes: 0, no: 0, plan: 0 };
  yesOld.addEventListener('click', () => { counts.yes += 1; });
  noOld.addEventListener('click', () => { counts.no += 1; });
  plan.addEventListener('click', () => { counts.plan += 1; });
  box.append(el('div', 'implement-q'), yesOld, noOld);
  const doc = fakeDocument({ implementAsk: box, planToggle: plan, input: el('textarea'), composer: el('form') });
  doc.body.append(box);
  const keys = [];
  doc.addEventListener = (type, fn) => { if (type === 'keydown') keys.push(fn); };
  doc.activeElement = doc.body;
  const state = { covered: false };
  const saved = global.document;
  global.document = doc;
  let pg = null;
  try {
    pg = CT.create({ el, icon, entries: () => [], head: () => null, now: () => 0,
      pageKey: (e) => P.pageCardKey(e, e.target) && !state.covered, covered: () => state.covered });
  } finally { global.document = saved; }
  const wrap = findIn(box, /\bcx-impl\b/);
  const words = findIn(box, /\bcx-impl-words\b/);
  const yes = findIn(box, /\bcx-impl-yes\b/);
  wrap.focus = () => { doc.activeElement = wrap; };
  words.focus = () => { doc.activeElement = words; };
  const press = (k, target) => {
    const ev = { type: 'keydown', key: k, target, prevented: false, defaultPrevented: false, preventDefault() { this.prevented = true; this.defaultPrevented = true; }, stopPropagation() {} };
    const was = global.document;
    global.document = doc;
    try { for (const fn of keys) fn(ev); } finally { global.document = was; }
    return ev;
  };
  const onCard = (k, target = wrap) => {
    const was = global.document;
    global.document = doc;
    try { return fire(wrap, 'keydown', { key: k, target }); } finally { global.document = was; }
  };
  const log = el('div', 'log');
  doc.body.append(log);
  return { box, wrap, words, yes, counts, doc, pg, press, onCard, state, log };
}

test('Implement this plan? marks Yes as picked, as Codex\'s card marks its only answer; typed words become the pick, and Up picks Yes again', () => {
  const m = implement();
  const marked = () => [m.yes.classList.contains('picked'), m.yes.getAttribute('aria-pressed')];
  assert.deepEqual(marked(), [true, 'true'], 'it starts picked');
  m.words.value = 'Two steps';
  fire(m.words, 'input');
  assert.deepEqual(marked(), [false, 'false'], 'the typed words are now the pick');
  m.onCard('ArrowUp', m.words);
  assert.deepEqual(marked(), [true, 'true'], 'Up in the box picks Yes, and it shows');
  /* When a plan's question comes in, the pick starts on Yes, or on the words left in its box. */
  m.words.value = '';
  fire(m.words, 'input');
  m.pg.implementComing();
  assert.deepEqual(marked(), [true, 'true']);
  m.words.value = 'Left over';
  m.pg.implementComing();
  assert.deepEqual(marked(), [false, 'false']);
  /* Drawn in the page's green while picked, a row without a fill otherwise. */
  assert.match(TL_CSS, /\.cx-impl-yes\.picked::before \{\n\s*border-color: var\(--cx-accent-fill, var\(--vscode-button-background\)\);\n\s*color: var\(--cx-on-accent, var\(--vscode-button-foreground\)\);\n\s*background: var\(--cx-accent-fill, var\(--vscode-button-background\)\);/);
  assert.match(TL_CSS, /\.cx-impl-yes:hover,\n\.cx-impl-yes\.picked \{\n\s*background: var\(--vscode-list-hoverBackground\);/);
  const yesRule = /\n\.cx-impl-yes \{([^}]*)\}/.exec(TL_CSS)[1];
  assert.match(yesRule, /background: transparent;/);
  assert.doesNotMatch(yesRule, /main-button/, 'no longer a filled button');
});

/* ThirdPartyNotices.txt's section on the Codex icons the pages draw, from its title to the next section. */
const codexIcons = () => {
  const all = read('..', 'ThirdPartyNotices.txt');
  const at = all.indexOf('Codex icons\n\n');
  return at < 0 ? '' : all.slice(at, all.indexOf('\n\nClaude Code link arrow', at));
};
/* That section as it lists each drawing the pages copy from the Codex extension, word for word. */
const CODEX_ICONS = [
  "Codex icons",
  "",
  "The drawings listed here, which Codex conversations' pages and the chat sidebar's home page show, are icons of the Codex",
  "extension for VS Code (openai.chatgpt) version 26.1215.40051, their paths copied unchanged from its webview/assets/async",
  "folder. Each is identified by its name in the extension's icon set or, where one of the extension's own components",
  "draws it, by that component's module and the file that holds it. Copyright OpenAI.",
  "",
  "- chat/media/codex-chrome.js MODE_MARKS: ask, module ma38 of 464700.d2fd7c3d8f.js; auto-review, module ve0k of",
  "  113485.1cf6df8956.js; full-access, module SKcY of 390865.f338414a40.js; custom, module Oswc of 388825.566ef30fff.js.",
  "- chat/media/codex-chrome.js: TICK_MARK, checkmark-lg-light-16; REASONING_TICK, checkmark-md-light-16; LOCAL_MARK,",
  "  laptop-light-16; BRAIN_MARK, brain-light-16; HAND_MARK, hand-light-16; IDE_MARK, cursor-interactive-light-16;",
  "  PLAN_MARK, lightbulb-rays-light-16; GOAL_MARK, target-light-16; RETRY_MARK, arrows-clockwise-rotate-lg-light-20;",
  "  BOLT_MARK, bolt-light-16; BOLT_FILLED, bolt-fill-light-16; ULTRA_MARK, module yD1c of 388825.566ef30fff.js;",
  "  FAST_PILL_MARK, module Os6E of 388825.566ef30fff.js.",
  "- chat/media/codex-composer.js DENIED_SVG, terminal-shield-light-16.",
  "- chat/media/codex-messages.js REMOVE_SVG, xmark-md-light-12.",
  "- chat/media/codex-messages.css, the mark of a pasted text's card (.att-paste > .codicon-note), module mk5A of",
  "  330613.a8ae094945.js.",
  "- chat/media/codex-timeline.js: COPY_SVG, module voGv of 388825.566ef30fff.js; ANCHOR_SVG, hook-light-16;",
  "  RECOURSE_HAND_SVG, hand-light-16; ANSWER_ARROW_SVG, arrow-up-lg-light-12, which Implement this plan? also draws turned",
  "  round for its down arrow; RECOURSE_ARROW_SVG, arrow-curved-right-large-typographic-light-20.",
  "- chat/media/codex-timeline.css, the marks of a turn's changes card: .codicon-diff, square-plus-minus-light-24;",
  "  .codicon-discard, module giSO of 613960.91c66e2f8f.js; .codicon-sync, module woEq of 388825.566ef30fff.js;",
  "  .codicon-loading, module wWoP of 388825.566ef30fff.js; .codicon-link-external, module FC4i of 109399.2943b1f2b7.js.",
  "- chat/media/goal-bar.js MARKS: target, module KhhI of 824438.6a3f7fd183.js; clear, module SIBy of 211172.6511a1003b.js;",
  "  pause, module Fol5 of 393213.839d8f3248.js; resume, module I6K3 of 393213.839d8f3248.js; edit, module Plpi of",
  "  388825.566ef30fff.js. SPINNER, module wWoP of 388825.566ef30fff.js; ACHIEVED, checkmark-circle-light-16.",
].join('\n');

test('ThirdPartyNotices.txt lists every drawing the Codex pages copy from the Codex extension, and each constant it lists is in the file it gives', () => {
  assert.equal(codexIcons(), CODEX_ICONS, 'the section, word for word');
  const named = [];
  for (const line of CODEX_ICONS.split('\n- ').slice(1)) {
    const file = /^(chat\/media\/[\w.-]+)/.exec(line)[1];
    const own = read(file.replace(/^chat\//, ''));
    for (const name of line.match(/\b[A-Z][A-Z_]{3,}\b/g) || []) {
      named.push(name);
      assert.match(own, new RegExp(`\\b(?:const ${name} =|${name} = Object\\.freeze)`), `${file} has ${name}`);
    }
    for (const sel of line.match(/\.codicon-[\w-]+|\.att-paste/g) || []) assert.ok(own.includes(sel), `${file} has ${sel}`);
  }
  assert.equal(named.length, 24, 'the constants named: the mode marks, the 13 marks of codex-chrome.js, 2 of the composer and messages, 5 of the timeline, the goal bar\'s marks, spinner and check');
});

test('Implement this plan? shows Up and Down arrows at the end of Yes while it is picked, both faint because Yes is the first and last answer, as on Codex\'s card; hovering the row only lights it', () => {
  const m = implement();
  const arrows = findIn(m.yes, /\bcx-impl-arrows\b/);
  assert.ok(arrows, 'the arrows are in the row');
  assert.equal(m.yes.children[m.yes.children.length - 1], arrows, 'at its end, after its words');
  const each = findAll(arrows, /\bcx-impl-arrow\b/);
  assert.deepEqual(each.map((a) => [a.classList.contains('cx-impl-up'), a.classList.contains('cx-impl-down'), a.classList.contains('cx-impl-end'), a.innerHTML === CODEX_ARROW]),
    [[true, false, true, true], [false, true, true, true]], 'Up, then Down (Codex\'s up arrow turned round), each with no answer past it that way');
  assert.equal(arrows.getAttribute('aria-hidden'), 'false', 'shown while Yes is picked');
  m.words.value = 'Two steps';
  fire(m.words, 'input');
  assert.equal(arrows.getAttribute('aria-hidden'), 'true', 'hidden once the typed words are the pick');
  m.onCard('ArrowUp', m.words);
  assert.equal(arrows.getAttribute('aria-hidden'), 'false', 'and back with Yes picked again');
  const rule = (sel) => { const i = TL_CSS.indexOf(`\n${sel} {`); assert.ok(i >= 0, `no rule ${sel}`); return TL_CSS.slice(i, TL_CSS.indexOf('}', i)); };
  const box = rule('.cx-impl-arrows');
  for (const d of [/gap: 2px;/, /margin-left: auto;/, /color: var\(--muted\);/, /visibility: hidden;/]) assert.match(box, d);
  assert.match(rule('.cx-impl-yes.picked .cx-impl-arrows'), /visibility: visible;/);
  assert.match(rule('.cx-impl-arrow svg'), /width: 12px;\n\s*height: 12px;/, 'arrows of 12px, as Codex\'s');
  assert.ok(codexIcons().includes('ANSWER_ARROW_SVG, arrow-up-lg-light-12'), 'the notices name the drawing and where it is from');
  assert.match(rule('.cx-impl-down'), /transform: rotate\(180deg\);/);
  assert.match(rule('.cx-impl-arrow.cx-impl-end'), /opacity: 0\.5;/, 'at half strength, as Codex\'s card draws an arrow with no answer past it');
  assert.doesNotMatch(TL_CSS, /\.cx-impl-yes:hover \.cx-impl-arrows/, 'the pointer on a row not picked lights it and shows no arrows, as on Codex\'s card');
});

test('Enter after words were typed and deleted again dismisses the question and stays in plan mode, as Codex\'s card sends an empty answer of your own', () => {
  const m = implement();
  m.words.value = 'Something';
  fire(m.words, 'input');
  m.words.value = '';
  fire(m.words, 'input');
  m.onCard('Enter');
  assert.deepEqual(m.counts, { yes: 0, no: 1, plan: 0 }, 'dismissed, not implemented, plan mode left on');
  const n = implement();
  n.press('Enter', n.log);
  assert.deepEqual(n.counts, { yes: 1, no: 0, plan: 0 }, 'with Yes picked Enter implements it');
});

test('Esc from the page dismisses Implement this plan? and leaves plan mode, as on the card; not from a text field nor under a menu', () => {
  const m = implement();
  assert.equal(m.press('Escape', m.log).prevented, true);
  assert.deepEqual(m.counts, { yes: 0, no: 1, plan: 1 }, 'from the log');
  const box = implement();
  for (const t of [el('textarea'), el('input')]) assert.equal(box.press('Escape', t).prevented, false, `not from a ${t.tagName}`);
  box.state.covered = true;
  assert.equal(box.press('Escape', box.log).prevented, false, 'not under a menu, a list or a dialog');
  assert.deepEqual(box.counts, { yes: 0, no: 0, plan: 0 });
});

test('Implement this plan? handles no key on its card while something is open over the page: Enter, the arrows, Esc, 1 and 2', () => {
  const m = implement();
  m.state.covered = true;
  m.doc.activeElement = m.wrap;
  assert.equal(m.onCard('Enter').prevented, false);
  assert.equal(m.onCard('ArrowDown').prevented, false);
  assert.equal(m.onCard('Escape').prevented, false);
  assert.equal(m.press('1', m.wrap).prevented, false);
  assert.equal(m.press('2', m.wrap).prevented, false);
  assert.deepEqual([m.counts, m.doc.activeElement], [{ yes: 0, no: 0, plan: 0 }, m.wrap]);
  m.state.covered = false;
  assert.equal(m.onCard('ArrowDown').prevented, true, 'and takes them again once it is closed');
  assert.equal(m.doc.activeElement, m.words);
});

/* ---------- a question's Esc on a Codex page ---------- */

/* Codex's question waiting over the message box, as the timeline part's Esc finds it; `covered` as above. */
function question() {
  const doc = fakeDocument({});
  const card = el('div', 'question cc-ask cx-asking');
  doc.body.append(card);
  const close = el('button', 'q-card-close');
  const words = el('input', 'q-other');
  card.append(el('legend', '', 'Which environment?'), words, close);
  let closed = 0;
  close.addEventListener('click', () => { closed += 1; });
  const entry = { el: card, cxAsk: true, item: { kind: 'question' } };
  const state = { covered: false };
  const keys = [];
  const savedWin = global.window;
  const savedDoc = global.document;
  global.window = { addEventListener: (type, fn) => { if (type === 'keydown') keys.push(fn); } };
  global.document = doc;
  try {
    CT.create({ el, icon, entries: () => [entry], head: () => null, now: () => 0,
      pageCardKey: (e) => P.pageCardKey(e, e.target), covered: () => state.covered });
  } finally { global.window = savedWin; global.document = savedDoc; }
  const press = (target, more = {}) => {
    const ev = { type: 'keydown', key: 'Escape', target, defaultPrevented: false, isComposing: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false, ...more,
      preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, stopImmediatePropagation() {} };
    const was = global.document;
    global.document = doc;
    try { for (const fn of keys) fn(ev); } finally { global.document = was; }
    return ev.defaultPrevented;
  };
  const log = el('div', 'log');
  doc.body.append(log);
  return { card, words, log, doc, state, press, closed: () => closed };
}

test('Esc reaches a waiting question\'s card from the card and the log, but not from the message box or another text field, nor under a menu, as on Codex\'s page', () => {
  const q = question();
  assert.equal(q.press(q.words), true, 'in the box for your own answer, in the card');
  assert.equal(q.press(q.card), true, 'on the card');
  assert.equal(q.press(q.log), true, 'on the log');
  assert.equal(q.closed(), 3);
  const box = question();
  for (const t of [el('textarea'), el('input')]) assert.equal(box.press(t), false, `from a ${t.tagName} outside the card the field keeps the key: Esc in the message box stops the turn`);
  assert.equal(box.press(box.log, { repeat: true }), false, 'held down, from out of the card');
  box.state.covered = true;
  assert.equal(box.press(box.card), false, 'under a menu, a list or a dialog, even on the card');
  assert.equal(box.closed(), 0);
});

/* ---------- the model's questions ---------- */

/* The model's questions over a dock: `questions` of three options each; `sent` the answers posted, `focused()` where
   the focus is. */
function asking(questions = 1) {
  const sent = [];
  const doc = { activeElement: null, hasFocus: () => false };
  const mk = (tag, cls, text) => {
    const e = el(tag, cls, text);
    e.ownerDocument = doc;
    e.focus = () => { doc.activeElement = e; };
    e.blur = () => { if (doc.activeElement === e) doc.activeElement = null; };
    return e;
  };
  const dock = el('div', 'dock');
  dock.root = true;
  dock.insertBefore = (k, ref) => { if (!ref) dock.append(k); else ref.before(k); };
  const form = el('form', 'composer');
  const input = mk('textarea');
  dock.append(el('div', 'cx-where'), form);
  const state = { covered: false };
  const part = CA.create({ api: { postMessage: (m) => sent.push(m) }, el: mk, icon, dock, form, input, busy: () => true, later: (fn) => fn, covered: () => state.covered });
  const qs = Array.from({ length: questions }, (_, n) => ({ id: `q${n}`, title: `Question ${n + 1}?`, options: ['Red', 'Green', 'Blue'] }));
  const events = [{ type: 'userMessage', text: 'Ask me.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 2 },
    { type: 'other', kind: 'agentMessage', id: 'questions:m1', title: 'Codex asks', status: 'done', text: 'Questions',
      detail: { itemId: 'm1', questions: qs }, at: 3 }];
  const items = vm.reduceAll(events, vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' }), 10).items;
  const entries = items.map((item) => ({ el: el('div', 'question q-async'), ask: CA.askOf(item) ? true : undefined, item }));
  part.paint(entries);
  const card = () => findIn(dock, /\bcx-ask-card\b/);
  const rows = () => findAll(card(), /\bcx-ask-opt\b/);
  const own = () => findIn(card(), /\bcx-ask-own\b/);
  const picked = () => rows().map((r) => (r.classList.contains('picked') ? 1 : 0)).join('');
  card().focus();
  const press = (k, target = card(), more = {}) => fire(card(), 'keydown', { key: k, target, ...more }).prevented;
  return { doc, card, rows, own, picked, press, sent, state, entries, part, input, page: () => findIn(card(), /\bcx-ask-of\b/).textContent };
}

test("Up and Down on the model's questions pick an option without answering, stop at either end, and move into and out of the box for your own answer", () => {
  const a = asking();
  assert.equal(a.press('ArrowDown'), true);
  assert.deepEqual([a.picked(), a.doc.activeElement], ['000', a.own()], 'none picked: Down goes to the box, as on Codex\'s card');
  assert.equal(a.press('ArrowUp', a.own()), true);
  assert.deepEqual([a.picked(), a.doc.activeElement], ['001', a.card()], 'Up in the box picks the last and puts the focus on the card');
  a.press('ArrowUp');
  assert.equal(a.picked(), '010');
  a.press('ArrowUp');
  assert.equal(a.press('ArrowUp'), true, 'Up at the first option is handled by the card');
  assert.equal(a.picked(), '100', 'and does nothing: no going round');
  assert.deepEqual(a.sent, [], 'nothing answered by an arrow');
  a.press('ArrowDown');
  a.press('ArrowDown');
  a.press('ArrowDown');
  assert.deepEqual([a.picked(), a.doc.activeElement], ['001', a.own()], 'Down from the last goes to the box');
  assert.equal(a.press('ArrowDown', a.own()), false, 'the box keeps Down');
  /* With none picked Up picks the last; with the focus on an option the focus moves with the pick. */
  const b = asking();
  b.press('ArrowUp');
  assert.equal(b.picked(), '001');
  b.rows()[0].focus();
  b.press('ArrowDown', b.rows()[0]);
  assert.deepEqual([b.picked(), b.doc.activeElement], ['010', b.rows()[1]]);
  /* Enter on the card answers with the option picked. */
  b.card().focus();
  assert.equal(b.press('Enter'), true);
  assert.deepEqual(b.sent.map((m) => m.answers.map((x) => x.answer)), [['Green']]);
});

test("Left and Right switch between the model's questions with the focus on the card and nothing past either end; a card with one question leaves them alone", () => {
  const a = asking(2);
  a.rows()[0].focus();
  assert.equal(a.press('ArrowRight', a.rows()[0]), true);
  assert.deepEqual([a.page(), a.doc.activeElement], ['2 of 2', a.card()]);
  assert.equal(a.press('ArrowRight'), true, 'Right at the last question is handled by the card');
  assert.equal(a.page(), '2 of 2', 'and does nothing');
  a.press('ArrowLeft');
  assert.equal(a.page(), '1 of 2');
  assert.equal(asking().press('ArrowRight'), false);
  /* Not on the question's words, nor with a modifier held. */
  const b = asking();
  assert.equal(b.press('ArrowDown', findIn(b.card(), /\bcx-ask-title\b/)), false);
  assert.equal(b.press('ArrowDown', b.card(), { shiftKey: true }), false);
  assert.equal(b.picked(), '000');
});

test("Esc puts the model's questions away and keeps the pick, as Codex's card does, and Answer question brings them back", () => {
  const a = asking();
  a.press('ArrowUp');
  assert.equal(a.press('Escape'), true);
  assert.equal(a.card(), undefined, 'the card goes');
  assert.deepEqual(a.sent, [], 'nothing skipped or sent');
  assert.equal(a.doc.activeElement, null, 'nothing is focused afterwards, as on Codex\'s page: the focus leaves the card and does not go to the message box');
  const answer = a.entries.map((e) => e.cxAskBtn).find(Boolean);
  assert.ok(answer && !answer.hidden, 'Answer question shows in the log while the turn runs');
  answer.click();
  assert.equal(a.picked(), '001', 'the option stays picked');
});

test("Dismiss at the head of the model's questions puts them away as Esc does: nothing skipped or sent, the pick kept, nothing focused", () => {
  const a = asking();
  a.press('ArrowUp');
  const x = findIn(a.card(), /\bcx-ask-x\b/);
  assert.equal(x.getAttribute('aria-label'), 'Dismiss', 'named Dismiss, as on Codex\'s card');
  assert.ok(!x.title, 'with no hover text, like Codex\'s');
  x.focus();
  x.click();
  assert.equal(a.card(), undefined, 'the card goes');
  assert.deepEqual(a.sent, [], 'nothing skipped or sent');
  assert.equal(a.doc.activeElement, null, 'the focus leaves the card and the message box does not get it');
  const answer = a.entries.map((e) => e.cxAskBtn).find(Boolean);
  assert.ok(answer && !answer.hidden, 'Answer question shows in the log while the turn runs');
  answer.click();
  assert.equal(a.picked(), '001', 'the option stays picked');
});

test("the model's questions handle no key on their card while something is open over the page, and scroll a picked option into sight on a card that scrolls", () => {
  const a = asking();
  a.state.covered = true;
  for (const k of ['ArrowUp', 'Escape', '2', 'Enter']) assert.equal(a.press(k), false, k);
  assert.ok(a.card(), 'still there');
  assert.deepEqual([a.picked(), a.sent], ['000', []]);
  a.state.covered = false;
  const seen = [];
  const options = findIn(a.card(), /\bcx-ask-options\b/);
  /* The options' box shows 100px; each option's row is 40px tall, 60px below the one before it. */
  options.scrollHeight = 300;
  options.clientHeight = 100;
  options.scrollTop = 0;
  options.getBoundingClientRect = () => ({ top: 0, bottom: 100 });
  a.rows().forEach((r, n) => {
    r.getBoundingClientRect = () => ({ top: n * 60 - options.scrollTop, bottom: n * 60 + 40 - options.scrollTop });
    r.scrollIntoView = (o) => seen.push([r, o]);
  });
  a.press('ArrowUp');
  assert.equal(options.scrollTop, 60, 'Up from the first option picks the last, and the option list scrolls by 60px, just enough to show its row');
  assert.deepEqual(seen, [], 'only the option list scrolls; scrollIntoView is not used, as it would move the page too');
  options.scrollHeight = 100;
  a.press('ArrowUp');
  assert.equal(options.scrollTop, 60, 'a card that fits scrolls nothing');
});
