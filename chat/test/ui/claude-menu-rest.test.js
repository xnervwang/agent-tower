// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rest of a Claude Code conversation's command menu as Claude Code's panel draws it in its new look, and its model
 * list's rows:
 *   Effort         the Model section's second row (media/composer.js CLAUDE_ACTIONS): the level in use after its name and
 *                  the levels as a slider at its right (media/chat.js panelRow, effortSteps); a level pressed is taken
 *                  and a pick of the row takes the next level, the menu left open (takeEffort, accept)
 *   Switch model   the model alone at its right, the effort being the Effort row's
 *   Settings       its first row named Extension settings with nothing beside it, found by General config too
 *   menu height    as the panel's: half the view, at least 24em and at most 32em, within the room above the box
 *   model list     the model in use in the weight of the others, the line under each name at .85em
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');
const { el, fire } = require('./codex-fake-page');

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
  { name: 'effort', description: 'Choose the effort', section: 'Model', over: true },
  { name: 'ultracode', label: 'Ultracode', description: 'Run dynamic workflows on every task (this session only)', toggle: false, section: 'Model' },
  { name: 'switch-models', label: 'Switch models when a message is flagged', description: '', toggle: true, section: 'Model' },
  { name: 'extension-settings', description: "Open Agent Tower's settings" },
  { name: 'focus', label: 'Focus view', toggle: false, description: 'Show only your messages' },
];
const AGENT_CMDS = [{ name: 'effort', description: "The program's" }, { name: 'compact', description: 'Clear conversation history but keep a summary in context' }];
const items = (q, agentName = 'Claude Code', page = PAGE_CMDS) => C.slashItems(AGENT_CMDS, page, q, { agentName });
const shown = (q, agentName, page) => items(q, agentName, page).map((c) => `${c.section}:${c.action ? c.label : `/${c.name}`}`);

/* Claude Code's levels, as its program offers them, the conversation at Medium. */
const LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'].map((v) => ({ value: v, name: v[0].toUpperCase() + v.slice(1) }));
const effort = (value = 'medium', extra = {}) => ({ values: LEVELS, value, name: LEVELS.find((v) => v.value === value).name, fixed: '', ...extra });

/* ---------- Effort in the Model section ---------- */

test("the Model section has Effort second, after Switch model, in place of the program's /effort", () => {
  const model = items('').filter((c) => c.section === 'Model');
  assert.deepEqual(model.map((c) => c.label), ['Switch model', 'Effort', 'Ultracode', 'Switch models when a message is flagged']);
  const row = model[1];
  assert.deepEqual([row.action, row.name, row.page, row.panel, row.note], ['effort-level', 'effort', true, true, undefined],
    "the panel's Effort row, which is the page's /effort, with nothing beside its name");
  assert.equal(shown('').includes('Slash Commands:/effort'), false, 'no /effort among the slash commands');
  const typed = items('effort');
  assert.deepEqual([typed[0].section, typed[0].label], ['Model', 'Effort'], 'found by its name');
  assert.deepEqual(C.slashEnter({ items: typed, index: -1, query: 'effort', moved: false }), { pick: 0 }, '/effort and Enter takes the row');
  assert.ok(shown('how hard').includes('Model:Effort'), 'and by what it does');
});

test('no Effort row while the page offers no /effort, and an OpenCode page keeps a /effort of its own a slash command', () => {
  const without = PAGE_CMDS.filter((c) => c.name !== 'effort');
  assert.deepEqual(items('', 'Claude Code', without).filter((c) => c.section === 'Model').map((c) => c.label),
    ['Switch model', 'Ultracode', 'Switch models when a message is flagged'], 'a model that takes no effort has no Effort row, as on the panel');
  const oc = items('effort', 'OpenCode', [{ name: 'effort', description: 'Choose the effort' }]);
  assert.deepEqual(oc.map((c) => [c.section, c.name, !!c.action]), [['Slash Commands', 'effort', false]]);
});

test("the Effort row's levels are the model list's: one button each, the one in use lit, those up to it filled", () => {
  const src = partOf('  function effortSteps(e) {', '\n  /* A Codex page');
  // eslint-disable-next-line no-new-func
  const effortSteps = new Function('el', `${src}\nreturn effortSteps;`)(el);
  const steps = effortSteps(effort('medium'));
  assert.equal(steps.className, 'model-effort-steps');
  assert.deepEqual(steps.children.map((b) => [b.dataset.effort, b.className, b.getAttribute('aria-pressed')]), [
    ['low', 'effort-step filled', 'false'], ['medium', 'effort-step current filled', 'true'], ['high', 'effort-step', 'false'],
    ['xhigh', 'effort-step', 'false'], ['max', 'effort-step', 'false']]);
  const fixed = effortSteps(effort('high', { fixed: 'Set by CLAUDE_CODE_EFFORT_LEVEL' }));
  assert.ok(fixed.children.every((b) => b.title === 'Set by CLAUDE_CODE_EFFORT_LEVEL'), 'an effort an environment variable fixes says so');
  assert.match(PAGE, /effortBox\.replaceChildren\(label, effortSteps\(e\), \.\.\.\(Array\.isArray\(e\.after\) \? e\.after : \[\]\)\);/, 'the model list draws the same levels');
});

/* The page's panelRow and effortSteps, with the menu `menu` and the effort `now`. */
function panelRowOf(menu, now) {
  const src = `${partOf('  function effortSteps(e) {', '\n  /* A Codex page')}\n${partOf('  function panelRow(it, i) {', '\n  function renderMenu() {')}`;
  const matchName = (lead, name) => el('span', 'menu-name', `${lead}${name}`);
  const matchDesc = (name, words) => el('span', 'menu-desc', words || '');
  // eslint-disable-next-line no-new-func
  return new Function('el', 'menu', 'matchName', 'matchDesc', 'effortShown', `${src}\nreturn panelRow;`)(el, menu, matchName, matchDesc, () => now);
}

test("the Effort row has the level in use after its name and the levels as a slider at the right, as the panel's", () => {
  const list = items('');
  const at = list.findIndex((c) => c.action === 'effort-level');
  const menu = { items: list, index: -1, token: { query: '' } };
  const [row, more] = panelRowOf(menu, effort('medium'))(list[at], at);
  assert.equal(more, undefined, 'no heading: it follows Switch model in the same section');
  assert.ok(row.classList.contains('menu-effort'));
  assert.deepEqual(row.children.map((c) => c.className), ['menu-name', 'model-effort-steps'], 'its name, then its slider; no words beside it');
  const name = row.children[0];
  assert.deepEqual([name._text, name.children.map((c) => [c.className, c.textContent])], ['Effort', [['menu-effort-now', '(Medium)']]]);
  assert.deepEqual(row.children[1].children.map((b) => b.dataset.effort), ['low', 'medium', 'high', 'xhigh', 'max']);
  assert.equal(row.dataset.index, String(at));
  const [plain] = panelRowOf(menu, null)(list[at], at);
  assert.deepEqual(plain.children.map((c) => c.className), ['menu-name', 'menu-desc'], 'drawn as any action while the conversation gives no effort');
  assert.match(CSS, /\n\.menu-effort-now \{\n {2}margin-left: 4px;\n {2}color: var\(--muted\);\n\}/, 'the level 4px after the name, in the quiet colour, as the panel writes it');
  assert.match(CSS, /\n\.menu-item\.menu-effort \.model-effort-steps \{\n {2}flex: none;\n {2}margin-left: auto;\n\}/, 'the slider at the right end of the row');
});

/* The page's takeEffort and the menu's mousedown, with the effort `now`. */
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

test('a level pressed on the Effort row is taken and the menu stays open; the row pressed elsewhere is picked as any row', () => {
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

test("Switch model has the model alone at its right on a Claude Code page, the pill's words on an OpenCode one", () => {
  const src = partOf("    if (AGENT !== 'Codex') {\n      const model = list.find((c) => c.name === 'model');", "\n    /* A section's commands come last");
  const trail = (agent, ultra) => {
    const modelSel = el('button', '');
    modelSel.append(el('span', 'model-name', 'Opus 5.5'), el('span', 'model-effort', ' Medium'), ...(ultra ? [el('span', 'model-ultracode', ' · Ultracode')] : []));
    const list = [{ name: 'model' }, { name: 'focus' }];
    // eslint-disable-next-line no-new-func
    new Function('AGENT', 'list', 'modelSel', 'view', src)(agent, list, modelSel, { focus: false });
    return list[0].trail;
  };
  assert.equal(trail('Claude Code'), 'Opus 5.5', 'the model, its effort being the Effort row');
  assert.equal(trail('Claude Code', true), 'Opus 5.5', 'nor Ultracode, which has its own row');
  assert.equal(trail('OpenCode'), 'Opus 5.5 Medium', "an OpenCode page, which has no Effort row, as before");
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

/* ---------- the menu's height and the model list's rows ---------- */

test("a Claude Code page's command menu is as high as the panel's; the other pages' and lists keep theirs", () => {
  assert.match(CSS, /\nbody\[data-agent="Claude Code"\] #menu\[data-kind="slash"\] \{\n {2}max-height: min\(max\(24em, 50vh\), 32em, max\(3em, 100vh - 180px\)\);\n\}/);
  assert.match(CSS, /\n#menu \{\n {2}max-height: 260px;/, 'the @ list and the other agents\' menus as before');
});

test("a Claude Code page's model list names the model in use in the weight of the others, the line under each name at .85em", () => {
  assert.match(CSS, /\nbody\[data-agent="Claude Code"\] #modelMenu \.menu-item\.current \.menu-name \{\n {2}font-weight: 400;\n\}/);
  assert.match(CSS, /\nbody\[data-agent="Claude Code"\] #modelMenu \.menu-item\.model-row \.menu-desc \{\n {2}font-size: \.85em;\n\}/);
  assert.match(CSS, /\n\.menu-item\.current \.menu-name \{\n {2}font-weight: 600;\n\}/, "the other agents' lists as before");
});
