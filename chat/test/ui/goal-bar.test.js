// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * media/goal-bar.js: the goal bar above a Codex conversation's message box, in Codex's own panel's words, with the time
 * a goal has been pursued, or the tokens used of its budget, and its buttons; and the bar itself, on a small stand-in
 * for the page's document.
 */
const test = require('node:test');
const assert = require('node:assert');
const GB = require('../../media/goal-bar');

const T0 = Date.parse('2026-12-01T10:00:00Z');
const goal = (o = {}) => ({ key: 'goal', kind: 'goal', status: 'active', objective: 'Keep the import tests green\nand tidy up', tokensUsed: 12345,
  tokenBudget: 0, timeUsedSeconds: 6, updatedAt: T0, actions: ['pause', 'clear'], ...o });

test("each status has Codex's panel's label, and an unknown one is a plain Goal", () => {
  assert.deepStrictEqual(['active', 'paused', 'blocked', 'usageLimited', 'budgetLimited', 'complete', 'odd'].map(GB.labelOf),
    ['Pursuing goal', 'Paused goal', 'Goal stalled', 'Goal usage limited', 'Goal limited', 'Goal achieved', 'Goal']);
});

test('the time goes on from Codex\'s count while the goal is active, and stays at it otherwise', () => {
  assert.strictEqual(GB.elapsedMs(goal(), T0 + 4000), 10000);
  assert.strictEqual(GB.elapsedMs(goal({ status: 'paused' }), T0 + 4000), 6000);
  assert.strictEqual(GB.elapsedMs(goal({ updatedAt: 0 }), T0 + 4000), 6000, 'without a time of its count, the count alone');
  assert.deepStrictEqual([GB.duration(6000), GB.duration(65000), GB.duration(3725000), GB.duration(-5)], ['6s', '1m 5s', '1h 2m 5s', '0s']);
});

test("times are written as Codex's panel writes them, a part that is 0 left out from a minute on", () => {
  assert.deepStrictEqual([0, 999, 59999, 60000, 120000, 3600000, 3605000, 90061000].map(GB.duration),
    ['0s', '0s', '59s', '1m', '2m', '1h', '1h 5s', '1d 1h 1m 1s']);
  assert.deepStrictEqual([GB.achievedText(9), GB.achievedText(27), GB.achievedText(125), GB.achievedText(undefined)],
    ['Goal achieved in 9s', 'Goal achieved in 27s', 'Goal achieved in 2m 5s', 'Goal achieved in 0s']);
});

test('the figure is the time, or the tokens used of the budget while a goal with one runs or has spent it', () => {
  assert.strictEqual(GB.figureOf(goal(), T0), '6s');
  assert.strictEqual(GB.figureOf(goal({ tokenBudget: 50000 }), T0), '12.3K / 50K');
  assert.strictEqual(GB.figureOf(goal({ tokenBudget: 50000, status: 'budgetLimited' }), T0), '12.3K / 50K');
  assert.strictEqual(GB.figureOf(goal({ tokenBudget: 50000, status: 'paused' }), T0), '6s');
});

test('the bar shows the first line of the objective, Clear and Pause or Resume as the goal offers them, and Edit always', () => {
  const b = GB.barOf(goal(), T0);
  assert.deepStrictEqual([b.label, b.objective, b.tooltip, b.figure, b.ticking, b.buttons],
    ['Pursuing goal', 'Keep the import tests green', 'Keep the import tests green\nand tidy up', '6s', true, ['clear', 'pause', 'edit']]);
  assert.deepStrictEqual(GB.barOf(goal({ status: 'paused', actions: ['resume', 'clear'] }), T0).buttons, ['clear', 'resume', 'edit']);
  assert.strictEqual(GB.barOf(goal({ status: 'complete', actions: ['clear'] }), T0), null, 'an achieved goal has no bar, as Codex clears it');
  assert.strictEqual(GB.barOf(goal({ tokenBudget: 100 }), T0).ticking, false, 'tokens do not tick');
  assert.deepStrictEqual([GB.barOf(null, T0), GB.barOf({ objective: 'x' }, T0), GB.barOf('active', T0)], [null, null, null]);
});

test("each of Codex's five bars: its words, the figure, and Resume only where Codex lets the goal go on", () => {
  const bars = [
    goal({ actions: ['pause', 'clear'], tokenBudget: 5000000, tokensUsed: 2000 }),
    goal({ status: 'paused', actions: ['resume', 'clear'], timeUsedSeconds: 1 }),
    goal({ status: 'blocked', actions: ['resume', 'clear'], timeUsedSeconds: 4 }),
    goal({ status: 'budgetLimited', actions: ['clear'], tokenBudget: 4000, tokensUsed: 5600 }),
    goal({ status: 'usageLimited', actions: ['resume', 'clear'], timeUsedSeconds: 75 }),
  ].map((g) => GB.barOf(g, T0)).map((b) => [b.label, b.figure, b.buttons]);
  assert.deepStrictEqual(bars, [
    ['Pursuing goal', '2K / 5M', ['clear', 'pause', 'edit']],
    ['Paused goal', '1s', ['clear', 'resume', 'edit']],
    ['Goal stalled', '4s', ['clear', 'resume', 'edit']],
    ['Goal limited', '5.6K / 4K', ['clear', 'edit']],
    ['Goal usage limited', '1m 15s', ['clear', 'resume', 'edit']],
  ]);
  assert.deepStrictEqual(GB.barOf(goal({ status: 'budgetLimited', actions: ['resume', 'clear'] }), T0).buttons, ['clear', 'edit'],
    'a goal that spent its budget offers no Resume even from an engine that lists it');
  assert.deepStrictEqual(GB.barOf(goal({ status: 'paused', actions: ['pause', 'clear'] }), T0).buttons, ['clear', 'edit'], 'Pause only while active');
  assert.deepStrictEqual(GB.RESUMABLE, ['paused', 'blocked', 'usageLimited']);
});

/* Just enough of a document for the bar. */
function fakeDoc() {
  const byId = new Map();
  const make = (tag) => {
    const el = {
      tagName: tag.toUpperCase(), children: [], parent: null, attrs: {}, dataset: {}, listeners: {}, hidden: false, disabled: false, title: '', className: '', type: '',
      _text: '',
      get textContent() { return this._text + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); },
      set textContent(v) { this._text = String(v); this.children = []; },
      set id(v) { byId.set(v, this); },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      append(...xs) { for (const x of xs) this.appendChild(x); },
      appendChild(x) { if (x && typeof x === 'object') x.parent = this; this.children.push(x); return x; },
      remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); },
      addEventListener(type, fn) { this.listeners[type] = fn; },
      closest(sel) { let e = this; while (e) { if (sel.startsWith('button') && e.tagName === 'BUTTON' && e.dataset.goal) return e; e = e.parent; } return null; },
    };
    return el;
  };
  const doc = { head: make('head'), documentElement: make('html'), createElement: make, getElementById: (id) => byId.get(id) || null };
  return doc;
}
const buttonsOf = (bar) => bar.el.children[2].children.filter((c) => typeof c === 'object');

test('the bar in the page: hidden without a goal, its buttons and its words ask the extension or open Edit, and all wait for the answer', () => {
  const doc = fakeDoc();
  const asked = [];
  let edits = 0;
  const bar = GB.create(doc, { now: () => T0 + 1000, onAction: (a) => asked.push(a), onEdit: () => { edits += 1; } });
  assert.strictEqual(bar.el.hidden, true);
  assert.strictEqual(doc.head.children.length, 1, 'its style goes in once');
  GB.create(doc, {});
  GB.ensureStyle(doc);
  assert.strictEqual(doc.head.children.length, 1);
  assert.match(doc.head.children[0].textContent, /\.goal-achieved \{/, 'the style holds the achieved line\'s too');
  assert.match(doc.head.children[0].textContent, /\.goal-bar \.goal-text \{ flex: 1 1 0;/, 'the words and the figure after them fill the row up to the buttons, as Codex\'s panel\'s do');
  assert.match(doc.head.children[0].textContent, /\.goal-bar \.goal-buttons \{ display: flex; gap: 4px; margin-left: auto;/, 'and the buttons keep to the right');
  bar.update(goal({ status: 'paused', actions: ['resume', 'clear'] }));
  assert.strictEqual(bar.el.hidden, false);
  assert.strictEqual(bar.el.textContent, 'Paused goal Keep the import tests green• 6s');
  const [clear, resume, edit] = buttonsOf(bar);
  assert.deepStrictEqual([clear.title, resume.title, edit.title, resume.className, resume.innerHTML], ['Clear goal', 'Resume goal', 'Edit goal', '', GB.MARKS.resume]);
  const click = (btn) => bar.el.children[2].listeners.click({ target: btn });
  click(resume);
  assert.deepStrictEqual(asked, ['resume']);
  assert.strictEqual(buttonsOf(bar)[0].disabled, true, 'waiting for the extension');
  click(buttonsOf(bar)[0]);
  assert.deepStrictEqual(asked, ['resume'], 'not asked twice');
  assert.deepStrictEqual([buttonsOf(bar)[1].className, buttonsOf(bar)[1].innerHTML], ['codicon codicon-loading codicon-modifier-spin', ''], 'the one pressed turns');
  click(buttonsOf(bar)[2]);
  const words = bar.el.children[1];
  words.listeners.click({ target: words });
  assert.strictEqual(edits, 0, 'Edit waits too, and so does a click on the goal\'s words');
  bar.done();
  assert.deepStrictEqual([buttonsOf(bar)[1].className, buttonsOf(bar)[1].innerHTML], ['', GB.MARKS.resume]);
  words.listeners.click({ target: words });
  assert.strictEqual(edits, 1, 'a click on the goal\'s words opens Edit goal, as on Codex\'s own bar');
  click(buttonsOf(bar)[2]);
  assert.strictEqual(edits, 2);
  click(buttonsOf(bar)[0]);
  assert.deepStrictEqual(asked, ['resume', 'clear']);
  bar.update(null);
  assert.strictEqual(bar.el.hidden, true);
  bar.dispose();
});

test('the page loads goal-bar.js before chat.js, draws the map\'s goal above the plan bar, and its buttons go where the map\'s goal card\'s do', () => {
  const fs = require('fs');
  const path = require('path');
  const { ChatPanel } = require('../../src/ui/chat-panel');
  const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
  const ROOT = path.join(__dirname, '..', '..');
  const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
  const conv = { id: 'thr-1', engine: 'codex', on() { return () => {}; }, send() {}, abort() {}, setModel: async () => {} };
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel: createFakePanel(), extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond() {} });
  const html = chat.panel.webview.html;
  chat.dispose();
  assert.match(html, /media\/page-extras\.js"><\/script>\n<script src="[^"]*media\/goal-bar\.js"><\/script>/);
  assert.ok(html.indexOf('media/goal-bar.js') < html.indexOf('media/chat.js'));
  assert.match(PAGE, /applyGoal\(agentMap && agentMap\.goal \? agentMap\.goal : null\);/);
  assert.match(PAGE, /dock\.insertBefore\(goalBar\.el, planBar \? planBar\.el : menuEl\);/);
  assert.match(PAGE, /onAction: \(action\) => api\.postMessage\(\{ type: 'mapAction', key: 'goal', action \}\)/);
  assert.match(PAGE, /onEdit: \(\) => api\.postMessage\(\{ type: 'pageCommand', name: 'goal', text: '' \}\)/);
  assert.match(PAGE, /if \(goalBar && m\.key === 'goal'\) goalBar\.done\(\);/);
});

test('Goal achieved in stands 6px after the reply\'s buttons, its rule, icon and words 6px apart, and the bar\'s state word is not bold', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'media', 'goal-bar.js'), 'utf8');
  const rule = (sel) => { const i = src.indexOf(`${sel} {`); return i < 0 ? '' : src.slice(i, src.indexOf('}', i) + 1); };
  assert.match(rule('.goal-achieved'), /gap: 6px; margin-left: 6px;/);
  assert.ok(!/margin-right/.test(rule('.goal-achieved-rule')), 'no room of its own after the rule');
  assert.equal(rule('.goal-bar .goal-label'), '.goal-bar .goal-label { color: var(--vscode-foreground); }', 'a shade brighter than the objective, not bold');
});
