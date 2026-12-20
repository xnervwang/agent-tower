// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rest of a Claude Code conversation's command menu as Claude Code's panel draws it in its new look, and its model
 * list's rows:
 *   Effort         the Model section's second row (media/composer.js CLAUDE_ACTIONS): the level in use after its name and
 *                  the levels as a slider at its right (media/chat.js panelRow, effortSteps); a level pressed or dragged
 *                  to is taken and a pick of the row takes the next level, the menu left open (takeEffort, accept);
 *                  Left and Right move the level once Up or Down has lit the row; its tooltip the panel's words
 *   slider         the levels of the model list and of the Effort row as one slider (media/effort-slider.js): named
 *                  Effort, its value the level's place and name, a press, a drag, the arrow keys, Home and End; the
 *                  model list's Left and Right with the model in use lit move it too, and a slider with the focus keeps
 *                  it as it is drawn anew
 *   Switch model   the model alone at its right, the effort being the Effort row's
 *   Settings       its first row named Extension settings with nothing beside it, found by General config too
 *   menu height    the command menu and the list of files as the panel's: half the view, at least 24em and at most
 *                  32em, within the room above the box
 *   model list     the model in use in the weight of the others, the line under each name at .85em
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');
const ES = require('../../media/effort-slider.js');
const { el, fire } = require('./codex-fake-page');
/* Where a file is in the order the chat page loads its files (src/ui/page-files.js). */
const { at: pageAt } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

/* The part of chat.js from `from` up to `to`, which must both be there. */
function partOf(from, to) {
  const a = PAGE.indexOf(from);
  assert.ok(a >= 0, from);
  const b = PAGE.indexOf(to, a + from.length);
  assert.ok(b > a, to);
  return PAGE.slice(a, b);
}

const PAGE_CMDS = [
  { name: 'model', description: 'Choose the model', section: 'Model', trail: 'Opus 5.5' },
  { name: 'effort', description: 'Set how hard the model tries', section: 'Model', over: true },
  { name: 'ultracode', label: 'Ultracode', description: 'Run dynamic workflows on every task (this session only)', toggle: false, section: 'Model' },
  { name: 'switch-models', label: 'Switch models when a message is flagged', description: '', toggle: true, section: 'Model' },
  { name: 'extension-settings', description: 'Open extension settings' },
  { name: 'focus', label: 'Focus view', toggle: false, description: 'Show only your messages' },
];
const AGENT_CMDS = [{ name: 'effort', description: "The program's" }, { name: 'compact', description: 'Clear conversation history but keep a summary in context' }];
const items = (q, agentName = 'Claude Code', page = PAGE_CMDS) => C.slashItems(AGENT_CMDS, page, q, { agentName });
const shown = (q, agentName, page) => items(q, agentName, page).map((c) => `${c.section}:${c.action ? c.label : `/${c.name}`}`);

/* Claude Code's levels, as its program offers them, the conversation at Medium. */
const LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'].map((v) => ({ value: v, name: v === 'xhigh' ? 'Extra high' : v[0].toUpperCase() + v.slice(1) }));
const VALUES = LEVELS.map((v) => v.value);
const effort = (value = 'medium', extra = {}) => ({ values: LEVELS, value, name: (LEVELS.find((v) => v.value === value) || {}).name || '', fixed: '', ...extra });

/* A document whose listeners a test fires by hand. */
function fakeDoc(active = null) {
  const on = {};
  return {
    on, activeElement: active,
    addEventListener: (t, fn) => { (on[t] = on[t] || []).push(fn); },
    removeEventListener: (t, fn) => { on[t] = (on[t] || []).filter((f) => f !== fn); },
    fire: (t, ev) => { for (const fn of (on[t] || []).slice()) fn(ev); },
  };
}

/* ---------- Effort in the Model section ---------- */

test("the Model section has Effort second, after Switch model, beside the program's /effort", () => {
  const model = items('').filter((c) => c.section === 'Model');
  assert.deepEqual(model.map((c) => c.label), ['Switch model', 'Effort', 'Ultracode', 'Switch models when a message is flagged']);
  const row = model[1];
  assert.deepEqual([row.action, row.name, row.page, row.panel, row.note], ['effort-level', 'effort', true, true, undefined],
    "the panel's Effort row, which is the page's /effort, with nothing beside its name");
  assert.equal(shown('').includes('Slash Commands:/effort'), true, "the program's /effort among the slash commands, as the panel lists it");
  const typed = items('effort');
  assert.deepEqual([typed[0].section, typed[0].name, typed[0].page], ['Slash Commands', 'effort', false], "the program's, typed in full, first");
  const at = typed.findIndex((c) => c.label === 'Effort');
  assert.deepEqual([typed[at].section, typed[at].label], ['Model', 'Effort'], 'found by its name');
  assert.deepEqual(C.slashEnter({ items: typed, index: -1, query: 'effort', moved: false }), { pick: at }, '/effort and Enter with no row lit takes the row');
  assert.ok(shown('how hard').includes('Model:Effort'), 'and by what it does');
});

test('no Effort row while the page offers no /effort, and an OpenCode page keeps a /effort of its own a slash command', () => {
  const without = PAGE_CMDS.filter((c) => c.name !== 'effort');
  assert.deepEqual(items('', 'Claude Code', without).filter((c) => c.section === 'Model').map((c) => c.label),
    ['Switch model', 'Ultracode', 'Switch models when a message is flagged'], 'a model that takes no effort has no Effort row, as on the panel');
  const oc = items('effort', 'OpenCode', [{ name: 'effort', description: 'Choose the effort' }]);
  assert.deepEqual(oc.map((c) => [c.section, c.name, !!c.action]), [['Slash Commands', 'effort', false]]);
});

/* The page's effortSteps, on a Claude Code page (with the slider) or another (without), the model list's pick recorded. */
function effortStepsOf(withSlider) {
  const src = partOf('  function effortSteps(e, pick = pickEffort) {', '\n  /* A Codex page');
  const picked = [];
  // eslint-disable-next-line no-new-func
  const effortSteps = new Function('el', 'ES', 'pickEffort', 'document', `${src}\nreturn effortSteps;`)(el, withSlider ? ES : null, (v) => picked.push(v), fakeDoc());
  return { effortSteps, picked };
}

test("another agent's page has a button for each level, the one in use lit, those up to it filled", () => {
  const { effortSteps } = effortStepsOf(false);
  const steps = effortSteps(effort('medium'));
  assert.equal(steps.className, 'model-effort-steps');
  assert.equal(steps.getAttribute('role'), null);
  assert.deepEqual(steps.children.map((b) => [b.tagName, b.dataset.effort, b.className, b.getAttribute('aria-pressed')]), [
    ['BUTTON', 'low', 'effort-step filled', 'false'], ['BUTTON', 'medium', 'effort-step current filled', 'true'], ['BUTTON', 'high', 'effort-step', 'false'],
    ['BUTTON', 'xhigh', 'effort-step', 'false'], ['BUTTON', 'max', 'effort-step', 'false']]);
  const fixed = effortSteps(effort('high', { fixed: 'Set by CLAUDE_CODE_EFFORT_LEVEL' }));
  assert.ok(fixed.children.every((b) => b.title === 'Set by CLAUDE_CODE_EFFORT_LEVEL'), 'an effort an environment variable fixes says so');
});

test("a Claude Code page's levels are the marks of one slider, which takes them for the model list or for what asks", () => {
  const { effortSteps, picked } = effortStepsOf(true);
  const steps = effortSteps(effort('medium'));
  assert.deepEqual([steps.className, steps.getAttribute('role'), steps.getAttribute('aria-valuetext')], ['model-effort-steps', 'slider', 'Medium']);
  assert.deepEqual(steps.children.map((m) => [m.tagName, m.dataset.effort, m.className]), [['SPAN', 'low', 'effort-step filled'],
    ['SPAN', 'medium', 'effort-step current filled'], ['SPAN', 'high', 'effort-step'], ['SPAN', 'xhigh', 'effort-step'], ['SPAN', 'max', 'effort-step']],
    'marks with no focus or names of their own, the slider being the one control');
  fire(steps, 'keydown', { key: 'ArrowRight' });
  assert.deepEqual(picked, ['high'], "the model list's pick by default");
  const asked = [];
  fire(effortSteps(effort('medium'), (v) => asked.push(v)), 'keydown', { key: 'ArrowLeft' });
  assert.deepEqual([asked, picked], [['low'], ['high']], 'the Effort row gives its own');
  assert.match(PAGE, /const steps = effortSteps\(e\);\n\s*effortBox\.replaceChildren\(label, steps, \.\.\.\(Array\.isArray\(e\.after\) \? e\.after : \[\]\)\);/, 'the model list draws the same levels');
  assert.match(PAGE, /const ES = LOOK === 'panel' && window\.EffortSlider \? window\.EffortSlider : null;/, 'on a Claude Code or OpenCode page, not a Codex one');
});

/* ---------- the slider ---------- */

/* A slider of `e` over a row from x 100 to 175, the levels it takes recorded. */
function slider(e = effort('medium')) {
  const doc = fakeDoc();
  const picked = [];
  const box = el('div', 'model-effort-steps');
  box.getBoundingClientRect = () => ({ left: 100, top: 0, width: 75, height: 14, right: 175, bottom: 14 });
  ES.attach(box, e, { pick: (v) => picked.push(v), doc });
  return { box, doc, picked };
}

test('the levels are one slider named Effort, its value the place and name of the level in use, as the panel names it', () => {
  const { box } = slider();
  assert.deepEqual(['role', 'aria-label', 'aria-valuemin', 'aria-valuemax', 'aria-valuenow', 'aria-valuetext'].map((a) => box.getAttribute(a)),
    ['slider', 'Effort', '1', '5', '2', 'Medium']);
  assert.deepEqual([box.tabIndex, box.title], [0, 'Click or drag to set effort level'], 'reachable with Tab, with the panel\'s tooltip drawn by the page');
  assert.equal(slider(effort('xhigh')).box.getAttribute('aria-valuetext'), 'Extra high');
  assert.equal(slider(effort('high', { fixed: 'Set by CLAUDE_CODE_EFFORT_LEVEL' })).box.title, 'Set by CLAUDE_CODE_EFFORT_LEVEL', 'an effort a variable fixes says so');
  const none = slider({ values: LEVELS, value: 'unknown', name: '', fixed: '' }).box;
  assert.deepEqual([none.getAttribute('aria-valuenow'), none.getAttribute('aria-valuetext')], ['1', 'Low'], 'no level in use: at the first, as the panel has it');
});

test('a key moves the level as the panel\'s slider takes it: one level, the first or the last, nothing with a modifier', () => {
  const k = (key, value = 'medium', mods = {}) => ES.keyLevel({ key, ...mods }, VALUES, value);
  assert.deepEqual([k('ArrowRight'), k('ArrowLeft'), k('Home'), k('End')], ['high', 'low', 'low', 'max']);
  assert.deepEqual([k('ArrowRight', 'max'), k('ArrowLeft', 'low')], [null, null], 'taken, with no level past either end');
  assert.deepEqual([k('ArrowRight', ''), k('ArrowLeft', '')], ['low', 'low'], 'from no level in use, the first');
  for (const mod of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey']) assert.equal(k('ArrowRight', 'medium', { [mod]: true }), undefined, mod);
  assert.deepEqual([k('ArrowUp'), k('Enter'), k(' ')], [undefined, undefined, undefined], 'others left to the page');
});

test('a pointer is at the level nearest it, the levels spread from one end of the row to the other, an end past either side', () => {
  assert.deepEqual([0, 9, 10, 14, 15, 37, 74, 75, -20, 300].map((x) => ES.levelAt(100 + x, 100, 75, 5)), [0, 0, 1, 1, 1, 2, 4, 4, 0, 4]);
  assert.deepEqual([ES.levelAt(150, 100, 0, 5), ES.levelAt(150, 100, 75, 1)], [0, 0]);
});

test('a press takes the level under the pointer and a drag each level it crosses, over the page until the button is let go', () => {
  const s = slider();
  const down = fire(s.box, 'pointerdown', { button: 0, pointerId: 7, clientX: 140 });
  assert.deepEqual([s.picked, down.stopped], [['high'], true]);
  s.doc.fire('pointermove', { pointerId: 7, clientX: 144 });
  s.doc.fire('pointermove', { pointerId: 7, clientX: 170 });
  s.doc.fire('pointermove', { pointerId: 9, clientX: 101 });
  s.doc.fire('pointermove', { pointerId: 7, clientX: 120 });
  assert.deepEqual(s.picked, ['high', 'max', 'medium'], 'once each, back to where it began too; another pointer moves nothing');
  s.doc.fire('pointerup', { pointerId: 7 });
  s.doc.fire('pointermove', { pointerId: 7, clientX: 100 });
  assert.deepEqual([s.picked.length, (s.doc.on.pointermove || []).length, (s.doc.on.pointerup || []).length], [3, 0, 0], 'none once it is let go');
  const right = slider();
  fire(right.box, 'pointerdown', { button: 2, pointerId: 1, clientX: 170 });
  assert.deepEqual(right.picked, [], 'not with another button');
  const same = slider();
  fire(same.box, 'pointerdown', { button: 0, pointerId: 1, clientX: 116 });
  assert.deepEqual(same.picked, [], 'the level in use changes nothing');
  const md = fire(s.box, 'mousedown');
  assert.deepEqual([md.prevented, md.stopped], [true, true], 'the focus stays where it is and the menu row it is in is not picked');
  assert.equal(fire(s.box, 'click').stopped, true);
});

test('keys on the slider move its level and stay off the menu around it', () => {
  const s = slider();
  const r = fire(s.box, 'keydown', { key: 'ArrowRight' });
  assert.deepEqual([s.picked, r.prevented, r.stopped], [['high'], true, true]);
  fire(s.box, 'keydown', { key: 'ArrowRight' });
  fire(s.box, 'keydown', { key: 'Home' });
  assert.deepEqual(s.picked, ['high', 'xhigh', 'low']);
  const end = slider(effort('max'));
  const past = fire(end.box, 'keydown', { key: 'ArrowRight' });
  assert.deepEqual([end.picked, past.prevented], [[], true], 'taken, with nothing past the last');
  const shift = fire(s.box, 'keydown', { key: 'ArrowRight', shiftKey: true });
  const up = fire(s.box, 'keydown', { key: 'ArrowUp' });
  assert.deepEqual([shift.prevented, shift.stopped, up.prevented, up.stopped], [false, false, false, false], 'left to the page');
});

test('a slider that had the focus has it again once drawn anew; the effort box\'s other parts and the rest of the page give it none', () => {
  const src = partOf('  function renderEffort() {', "\n  /* A Claude Code or OpenCode page's levels are one slider");
  /* The page's el, whose elements take words among their children as the page's do. */
  const words = (tag, cls, text) => {
    const e = el(tag, cls, text);
    const add = e.append.bind(e);
    e.append = (...kids) => add(...kids.map((k) => (typeof k === 'string' ? el('span', '', k) : k)));
    return e;
  };
  const run = (which, es = ES) => {
    const effortBox = el('div', 'model-effort-box');
    const old = el('div', 'model-effort-steps');
    old.setAttribute('role', 'slider');
    const other = el('button', 'model-effort-label');
    effortBox.append(other, old);
    const made = el('div', 'model-effort-steps');
    let focused = 0;
    made.focus = () => { focused += 1; };
    const doc = { activeElement: { slider: old, label: other, none: null }[which] };
    // eslint-disable-next-line no-new-func
    new Function('effortShown', 'effortBox', 'el', 'document', 'ES', 'effortSteps', 'AGENT', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${src}\nreturn renderEffort;`)(() => effort('high'), effortBox, words, doc, es, () => made, 'Claude Code')();
    return { focused, kids: effortBox.children.map((c) => c.className) };
  };
  assert.deepEqual(run('slider'), { focused: 1, kids: ['model-effort-label', 'model-effort-steps'] });
  assert.equal(run('label').focused, 0);
  assert.equal(run('none').focused, 0);
  assert.equal(run('slider', null).focused, 0, 'another page');
});

test('the page loads the slider before chat.js, and /effort opens the model list with the slider focused', () => {
  assert.ok(pageAt('effort-slider.js') > 0 && pageAt('effort-slider.js') < pageAt('chat.js'));
  assert.match(PAGE, /effortBox\.querySelector\('\[role="slider"\]'\) \|\| effortBox\.querySelector\('\.effort-step\.current'\)/);
});

/* ---------- Left and Right on the lit row ---------- */

/* The command menu's keys past the box's own, with `list` its rows and the effort `now`. */
function slashKeysOf(list, now = effort('medium'), es = ES) {
  const src = `${partOf('  function stepEffortByKey(e, pick) {', "\n  modelFilter.addEventListener('keydown', modelKeys);")}\n${partOf('  let effortKeyed = null;', "\n  input.addEventListener('click'")}`;
  const input = el('textarea', '');
  const got = { taken: [], said: [] };
  // eslint-disable-next-line no-new-func
  const f = new Function('ES', 'input', 'effortShown', 'takeEffort', 'sayToReader', 'first', `let menu = first;\n${src}\nreturn { set: (m) => { menu = m; } };`)(
    es, input, () => now, (v) => got.taken.push(v), (w) => got.said.push(w), { kind: 'slash', items: list, index: -1, token: { query: '' } });
  const lit = (index, query = '') => f.set({ kind: 'slash', items: list, index, token: { query } });
  const key = (k, extra = {}) => fire(input, 'keydown', { key: k, ...extra });
  return { got, lit, key };
}

test("Left and Right move the Effort row's level once Up or Down lit the row, saying the level; not with the row lit otherwise", () => {
  const list = items('');
  const effortAt = list.findIndex((c) => c.action === 'effort-level');
  const s = slashKeysOf(list);
  s.lit(effortAt);
  s.key('ArrowDown');
  const r = s.key('ArrowRight');
  assert.deepEqual([s.got.taken, s.got.said, r.prevented], [['high'], ['Effort High'], true]);
  s.lit(effortAt);
  s.key('ArrowLeft');
  assert.deepEqual(s.got.taken, ['high', 'low'], 'the row drawn anew with the level is still the one the keys lit');
  const typed = slashKeysOf(list);
  typed.lit(effortAt, 'effort');
  const caret = typed.key('ArrowRight');
  assert.deepEqual([typed.got.taken, caret.prevented], [[], false], 'lit by the words typed: the caret moves');
  const pointer = slashKeysOf(list);
  pointer.lit(effortAt - 1);
  pointer.key('ArrowDown');
  pointer.lit(effortAt);
  assert.deepEqual([pointer.key('ArrowRight').prevented, pointer.got.taken], [false, []], 'the keys lit another row');
  const words = slashKeysOf(list);
  words.lit(effortAt);
  words.key('ArrowUp');
  words.lit(effortAt, 'e');
  assert.deepEqual([words.key('ArrowRight').prevented, words.got.taken], [false, []], 'words typed since');
  const other = slashKeysOf(list);
  other.lit(effortAt - 1);
  other.key('ArrowDown');
  assert.deepEqual([other.key('ArrowRight').prevented, other.got.taken], [false, []], 'another row lit');
  const top = slashKeysOf(list, effort('max'));
  top.lit(effortAt);
  top.key('ArrowDown');
  assert.deepEqual([top.key('ArrowRight').prevented, top.got.taken, top.got.said], [true, [], []], 'past the last level: taken, nothing moved');
  const mod = slashKeysOf(list);
  mod.lit(effortAt);
  mod.key('ArrowDown');
  assert.deepEqual([mod.key('ArrowRight', { shiftKey: true }).prevented, mod.key('ArrowRight', { isComposing: true }).prevented, mod.got.taken], [false, false, []]);
  const elsewhere = slashKeysOf(list, effort('medium'), null);
  elsewhere.lit(effortAt);
  elsewhere.key('ArrowDown');
  assert.deepEqual([elsewhere.key('ArrowRight').prevented, elsewhere.got.taken], [false, []], 'another agent\'s page');
  assert.ok(PAGE.indexOf('  let effortKeyed = null;') > PAGE.indexOf("  input.addEventListener('keydown', (e) => {\n    const composing"),
    'after the box\'s own keys, which light the rows');
});

/* The model list's keys, with `rows` its rows, the `index`th lit. */
function modelKeysOf(rows, index, { now = effort('medium'), es = ES, hidden = false, filtered = false } = {}) {
  const src = `${partOf('  const modelKeys = (e) => {', '\n  /* The level a key takes')}\n${partOf('  function stepEffortByKey(e, pick) {', "\n  modelFilter.addEventListener('keydown', modelKeys);")}`;
  const got = { picked: [], said: [], toggled: [] };
  // eslint-disable-next-line no-new-func
  const modelKeys = new Function('modelRows', 'modelIndex', 'markModel', 'activateModelRow', 'closeModels', 'modelFilter', 'toggleFamily', 'ES', 'effortBox', 'effortShown', 'pickEffort', 'sayToReader',
    `${src}\nreturn modelKeys;`)(() => rows, index, () => {}, () => {}, () => {}, { value: '', hidden: !filtered }, (f, open) => got.toggled.push([f, open]), es, { hidden }, () => now,
    (v) => got.picked.push(v), (w) => got.said.push(w));
  const key = (k, extra = {}) => { const ev = { key: k, prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; }, ...extra }; modelKeys(ev); return ev; };
  return { got, key };
}

test('in the model list Left and Right with the model in use lit move the effort, as the panel passes them to its slider', () => {
  const row = (cls, data = {}) => { const r = el('div', `menu-item model-row${cls}`); Object.assign(r.dataset, data); return r; };
  const rows = [row(' described', { action: 'default' }), row(' described current', { modelId: 'claude-opus-5-5' }), row(' described', { modelId: 'claude-sonnet-5-5' })];
  const m = modelKeysOf(rows, 1);
  const r = m.key('ArrowRight');
  assert.deepEqual([m.got.picked, m.got.said, r.prevented], [['high'], ['Effort High'], true]);
  m.key('Home');
  assert.deepEqual(m.got.picked, ['high'], 'Home and End are not passed on, as on the panel');
  const other = modelKeysOf(rows, 2);
  assert.deepEqual([other.key('ArrowLeft').prevented, other.got.picked], [false, []], 'another model lit');
  assert.deepEqual(modelKeysOf([], 0).key('ArrowLeft').prevented, true, 'no row lit');
  const fam = modelKeysOf([row(' multi current', { family: 'opus' })], 0);
  fam.key('ArrowRight');
  assert.deepEqual([fam.got.toggled, fam.got.picked], [[['opus', true]], []], 'a family row lit unfolds, as before');
  assert.deepEqual(modelKeysOf(rows, 1, { hidden: true }).key('ArrowRight').prevented, false, 'no effort shown');
  assert.deepEqual(modelKeysOf(rows, 1, { es: null }).key('ArrowRight').prevented, false, 'a Codex page');
  const boxed = modelKeysOf(rows, 1, { filtered: true });
  assert.deepEqual([boxed.key('ArrowRight').prevented, boxed.got.picked], [false, []], 'a list with a filter box (an OpenCode page\'s): the caret moves');
  const top = modelKeysOf(rows, 1, { now: effort('max') });
  assert.deepEqual([top.key('ArrowRight').prevented, top.got.picked], [true, []]);
});

/* The page's panelRow and effortSteps, with the menu `menu` and the effort `now`, the levels the row takes recorded. */
function panelRowOf(menu, now) {
  const src = `${partOf('  function effortSteps(e, pick = pickEffort) {', '\n  /* A Codex page')}\n${partOf('  function panelRow(it, i) {', '\n  function renderMenu() {')}`;
  const matchName = (lead, name) => el('span', 'menu-name', `${lead}${name}`);
  const matchDesc = (name, words) => el('span', 'menu-desc', words || '');
  const taken = [];
  // eslint-disable-next-line no-new-func
  const panelRow = new Function('el', 'menu', 'matchName', 'matchDesc', 'effortShown', 'ES', 'pickEffort', 'takeEffort', 'document', `${src}\nreturn panelRow;`)(
    el, menu, matchName, matchDesc, () => now, ES, () => { throw new Error("the model list's pick"); }, (v) => taken.push(v), fakeDoc());
  return { panelRow, taken };
}

test("the Effort row has the level in use after its name and the levels as a slider at the right, with the panel's tooltip", () => {
  const list = items('');
  const at = list.findIndex((c) => c.action === 'effort-level');
  const menu = { items: list, index: -1, token: { query: '' } };
  const { panelRow, taken } = panelRowOf(menu, effort('medium'));
  const [row, more] = panelRow(list[at], at);
  assert.equal(more, undefined, 'no heading: it follows Switch model in the same section');
  assert.ok(row.classList.contains('menu-effort'));
  assert.deepEqual(row.children.map((c) => c.className), ['menu-name', 'model-effort-steps'], 'its name, then its slider; no words beside it');
  const name = row.children[0];
  assert.deepEqual([name._text, name.children.map((c) => [c.className, c.textContent])], ['Effort', [['menu-effort-now', '(Medium)']]]);
  const steps = row.children[1];
  assert.deepEqual([steps.getAttribute('role'), steps.children.map((b) => b.dataset.effort)], ['slider', ['low', 'medium', 'high', 'xhigh', 'max']]);
  assert.deepEqual([row.dataset.index, row.title], [String(at), 'Set how hard the model tries']);
  fire(steps, 'keydown', { key: 'End' });
  assert.deepEqual(taken, ['max'], 'the row takes its level so that the menu stays open (takeEffort)');
  const [plain] = panelRowOf(menu, null).panelRow(list[at], at);
  assert.deepEqual(plain.children.map((c) => c.className), ['menu-name', 'menu-desc'], 'drawn as any action while the conversation gives no effort');
  assert.match(PAGE, /own\(\{ name: 'effort', description: 'Set how hard the model tries', icon: 'dashboard', section: 'Model', over: true,/, "the page's /effort in the panel's words");
  assert.match(CSS, /\n\.menu-effort-now \{\n {2}margin-left: 4px;\n {2}color: var\(--muted\);\n\}/, 'the level 4px after the name, in the quiet colour, as the panel writes it');
  assert.match(CSS, /\n\.menu-item\.menu-effort \.model-effort-steps \{\n {2}flex: none;\n {2}margin-left: auto;\n\}/, 'the slider at the right end of the row');
  assert.match(CSS, /\n\.model-effort-steps\[role="slider"\] \{\n {2}cursor: pointer;\n {2}touch-action: none;\n\}/, 'a drag by touch moves the level, not the page');
});

/* The page's takeEffort and the menu's mousedown, with the effort `now`, for a page whose levels are buttons. */
function menuOf(now) {
  const src = partOf('  function takeEffort(value) {', "\n  slashBtn.addEventListener('mousedown'");
  const got = { picked: [], accepted: [], awaited: 0 };
  const menuEl = el('div', 'menu');
  // eslint-disable-next-line no-new-func
  const f = new Function('effortShown', 'pickEffort', 'menuEl', 'awaitClick', 'accept', `let keepSlashOpen = false;\n${src}\nreturn { takeEffort, kept: () => keepSlashOpen };`)(
    () => now, (v) => got.picked.push(v), menuEl, () => { got.awaited += 1; }, (i) => got.accepted.push(i));
  const row = el('div', 'menu-item slash panel page menu-effort');
  row.dataset.index = '4';
  const name = el('span', 'menu-name', 'Effort');
  const steps = el('div', 'model-effort-steps');
  for (const v of LEVELS) { const b = el('button', 'effort-step', v.name); b.dataset.effort = v.value; steps.append(b); }
  row.append(name, steps);
  menuEl.append(row);
  const press = (target) => fire(menuEl, 'mousedown', { target });
  return { ...f, got, row, name, step: (v) => steps.children.find((b) => b.dataset.effort === v), press };
}

test('a level pressed among buttons is taken and the menu stays open; the row pressed elsewhere is picked as any row', () => {
  const m = menuOf(effort('medium'));
  const ev = m.press(m.step('high'));
  assert.deepEqual([m.got.picked, m.got.accepted, m.got.awaited, ev.prevented, m.kept()], [['high'], [], 0, true, true],
    'the level, with the box keeping the focus, and the menu open for the options it brings');
  const same = menuOf(effort('medium'));
  same.press(same.step('medium'));
  assert.deepEqual([same.got.picked, same.kept()], [[], false], 'the level in use changes nothing');
  const other = menuOf(effort('medium'));
  const onName = other.press(other.name);
  assert.deepEqual([other.got.picked, other.got.accepted, other.got.awaited, onName.prevented], [[], [4], 1, true]);
  const none = menuOf(null);
  none.takeEffort('high');
  assert.deepEqual([none.got.picked, none.kept()], [[], false], 'nothing while the conversation gives no effort');
});

test('an Effort row drawn behind the level a drag took catches up on each options message, not only the first', () => {
  const src = partOf('  function effortRowBehind() {', "\n  menuEl.addEventListener('mousedown'");
  const behind = (shownLevel, now, es = ES) => {
    const menuEl = { querySelector: (sel) => (sel === '.menu-effort .effort-step.current' && shownLevel ? { dataset: { effort: shownLevel } } : null) };
    // eslint-disable-next-line no-new-func
    return new Function('ES', 'menuEl', 'effortShown', `${src}\nreturn effortRowBehind();`)(es, menuEl, () => now);
  };
  assert.deepEqual([behind('xhigh', effort('max')), behind('max', effort('max')), behind(null, effort('max')), behind('xhigh', null), behind('xhigh', effort('max'), null)],
    [true, false, false, false, false], "a drag's later levels catch up; nothing without an Effort row, an effort or the slider");
  assert.match(PAGE, /if \(keepSlashOpen && menu && menu\.kind === 'slash'\) updateMenu\(\);\n(\s*\/\*[^*]*\*\/\n)?\s*else if \(menu && menu\.kind === 'slash' && effortRowBehind\(\)\) updateMenu\(\);\n\s*keepSlashOpen = false;/,
    'on the options the conversation sends');
});

test('the Effort row picked moves to the next level, round to the lowest, and leaves the menu open', () => {
  const src = partOf("    /* Claude Code's Effort row moves to the next level", "    /* A switch of Claude Code's command menu");
  const run = (it, now) => {
    const taken = [];
    // eslint-disable-next-line no-new-func
    const out = new Function('menu', 'it', 'effortShown', 'takeEffort', 'C', `${src}\nreturn 'went on';`)({ kind: 'slash' }, it, () => now, (v) => taken.push(v), C);
    return { out, taken };
  };
  const row = { name: 'effort', page: true, action: 'effort-level' };
  assert.deepEqual(run(row, effort('medium')), { out: undefined, taken: ['high'] });
  assert.deepEqual(run(row, effort('max')), { out: undefined, taken: ['low'] });
  assert.deepEqual(run(row, null), { out: undefined, taken: [''] }, 'takeEffort leaves it with no effort');
  assert.deepEqual(run({ name: 'model', page: true, action: 'model' }, effort()), { out: 'went on', taken: [] }, 'any other row is picked as before');
  assert.ok(PAGE.indexOf("it.action === 'effort-level') {\n      const now = effortShown();") < PAGE.indexOf("if (menu.kind === 'slash' && it.page && typeof it.toggle === 'boolean') {"),
    'in accept, with the switches');
});

/* ---------- Switch model ---------- */

test("Switch model ends with the model name the panel's menu shows on a Claude Code page, and with the pill's words on an OpenCode page", () => {
  const src = partOf("    if (LOOK === 'panel') {\n      const model = list.find((c) => c.name === 'model');", "\n    /* A section's commands come last");
  const trail = (agent) => {
    const modelSel = el('button', '');
    modelSel.append(el('span', 'model-name', 'Opus 5.5'), el('span', 'model-effort', ' Medium'), el('span', 'model-ultracode', ' · Ultracode'));
    const list = [{ name: 'model' }, { name: 'focus' }];
    // eslint-disable-next-line no-new-func
    new Function('AGENT', 'list', 'modelSel', 'view', 'MN', 'switchModelTrail', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n` + src)(agent, list, modelSel, { focus: false }, agent === 'Claude Code' ? {} : null, () => 'Default');
    return list[0].trail;
  };
  assert.equal(trail('Claude Code'), 'Default', "the name of the row the model menu checks (switchModelTrail), not the button's words");
  assert.equal(trail('OpenCode'), 'Opus 5.5 Medium · Ultracode', 'an OpenCode page, which has no Effort row, as before');
});

/* ---------- Settings ---------- */

test("the Settings section's first row is Extension settings with nothing beside it, found by General config too", () => {
  assert.deepEqual(shown('').filter((x) => x.startsWith('Settings:')), ['Settings:Extension settings', 'Settings:Focus view']);
  const row = items('').find((c) => c.action === 'general-config');
  assert.deepEqual([row.label, row.note, row.name, row.page], ['Extension settings', undefined, 'extension-settings', true]);
  for (const q of ['general', 'General config', 'extension']) {
    assert.ok(items(q).some((c) => c.action === 'general-config' && c.label === 'Extension settings'), q);
  }
  const cx = C.slashItems([], [{ name: 'extension-settings', description: "Open Agent Tower's settings" }], 'general', { agentName: 'Codex' });
  assert.deepEqual(cx.map((c) => [c.section, c.label, c.note]), [['Settings', 'Extension settings', undefined]], 'a Codex page as before');
});

/* ---------- the menus' height and the model list's rows ---------- */

test("the command menu and list of files are as high as Claude Code's panel's on every agent's page; other lists keep 260px", () => {
  assert.match(CSS, /\n#menu:is\(\[data-kind="slash"\], \[data-kind="at"\]\) \{\n {2}max-height: min\(max\(24em, 50vh\), 32em, max\(3em, 100vh - 180px\)\);\n\}/);
  assert.doesNotMatch(CSS, /body\[data-agent="Claude Code"\] #menu:is\(\[data-kind="slash"\], \[data-kind="at"\]\) \{\n {2}max-height/, 'not for a Claude Code page alone');
  assert.match(CSS, /\n#menu \{\n {2}max-height: 260px;/, "the menu's other lists as before");
});

test("a Claude Code page's model list names the model in use in the weight of the others, the line under each name at .85em", () => {
  assert.match(CSS, /\nbody\[data-agent="Claude Code"\] #modelMenu \.menu-item\.current \.menu-name \{\n {2}font-weight: 400;\n\}/);
  assert.match(CSS, /\nbody\[data-agent="Claude Code"\] #modelMenu \.menu-item\.model-row \.menu-desc \{\n {2}font-size: \.85em;\n\}/);
  assert.match(CSS, /\n\.menu-item\.current \.menu-name \{\n {2}font-weight: 600;\n\}/, "the other agents' lists as before");
});
