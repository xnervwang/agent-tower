// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rows of a Claude Code page's model menu and their order, as in the Claude Code panel's menu
 * (media/claude-model-more.js; chat.js renderModelMenu, moreRows, claudeModelRow, activateModelRow). A row whose name
 * or line says it is an alias goes after the others. The rows the program marks overflow fold into a More models row,
 * but only while at least two enabled rows stay on each side, and the checked row and the row the settings name never
 * fold; the More models row opens to show them after it. The models the account cannot use, as the program lists
 * them, come last and are locked: marked disabled, with a lock where the check goes, and picking one does nothing.
 * The host sends the locked rows and the settings' model with a Claude Code conversation's list only
 * (chat-panel.js postModels).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');
const MM = require('../../media/claude-model-more.js');
const MN = require('../../media/claude-model-name.js');
const C = require('../../media/composer.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const PAGE = chatText.script();
const SHEET = fs.readFileSync(path.join(MEDIA, 'claude-model-more.css'), 'utf8');
const FILES = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'ui', 'page-files.js'), 'utf8');

const row = (value, name, description, more = {}) => ({ id: `claude/${value}`, name, ...(description ? { description } : {}), ...more });
/* A list as a program could give it with the panel's protocol: an alias's row early, three rows marked overflow (one of
   them disabled), and two models the account cannot use, one of them marked overflow too. */
const LIST = [
  row('default', 'Default (recommended)', 'Use the default model (currently Opus 5.5)', { resolvedModel: 'claude-opus-5-5' }),
  row('opusplan', 'Opus Plan Mode', 'Opus in plan mode, else Sonnet \u00b7 an alias of opus and sonnet'),
  row('opus', 'Opus', 'Opus 5.5 \u00b7 For complex work', { resolvedModel: 'claude-opus-5-5' }),
  row('sonnet', 'Sonnet', 'Sonnet 5.5 \u00b7 Most efficient for simpler tasks', { resolvedModel: 'claude-sonnet-5-5' }),
  row('claude-opus-4-1', 'Opus 4.1', 'Opus 4.1 \u00b7 Legacy', { overflow: true }),
  row('claude-sonnet-4-6', 'Sonnet 4.6', 'Sonnet 4.6 \u00b7 Legacy', { overflow: true }),
  row('claude-haiku-4-5', 'Haiku 4.5', 'Haiku 4.5 \u00b7 Legacy', { overflow: true, disabled: true }),
  row('fable', 'Fable', 'Fable 5.2 \u00b7 Not on this plan', { unavailable: true, resolvedModel: 'claude-fable-5-2' }),
  row('claude-opus-4', 'Opus 4', 'Opus 4 \u00b7 Not on this plan', { unavailable: true, overflow: true }),
];
const ids = (rows) => rows.map((m) => m.id.replace(/^claude\//, ''));

test('aliases go after the other models and the models the account cannot use after them, each in the program\'s order', () => {
  assert.deepEqual(ids(MM.menuOrder(LIST)), ['default', 'opus', 'sonnet', 'claude-opus-4-1', 'claude-sonnet-4-6', 'claude-haiku-4-5', 'opusplan', 'fable', 'claude-opus-4']);
  const words = (name, description) => MM.menuOrder([row('a', name, description), row('b', 'Plain', 'A model')]).map((m) => m.name);
  assert.deepEqual(words('Aliases', ''), ['Plain', 'Aliases'], 'the word in the name, any case');
  assert.deepEqual(words('Team', 'Points at an alias'), ['Plain', 'Team'], 'the word in the line');
  assert.deepEqual(words('Aliasing', 'realiased'), ['Aliasing', 'Plain'], 'not within another word');
  assert.deepEqual(MM.menuOrder([row('x', 'X', 'an alias', { unavailable: true }), row('y', 'Y', '')]).map((m) => m.name), ['Y', 'X'], 'a locked alias stays with the locked rows');
});

test('the rows marked overflow fold only when at least two enabled rows stay on each side; the checked and the saved rows never fold', () => {
  const rows = MM.menuOrder(LIST);
  assert.deepEqual([...MM.foldOf(rows, ['claude/default', 'claude/default'])], ['claude/claude-opus-4-1', 'claude/claude-sonnet-4-6', 'claude/claude-haiku-4-5', 'claude/claude-opus-4']);
  assert.deepEqual([...MM.foldOf(rows, ['claude/claude-sonnet-4-6', 'claude/default'])], ['claude/claude-opus-4-1', 'claude/claude-haiku-4-5', 'claude/claude-opus-4'],
    'the row checked stays where it is');
  assert.deepEqual([...MM.foldOf(rows, ['claude/claude-sonnet-4-6', 'claude/claude-opus-4-1'])], [],
    'nothing folds when the checked and the saved rows leave only two, one of them disabled');
  const few = [row('a', 'A', ''), row('b', 'B', '', { overflow: true }), row('c', 'C', '', { overflow: true })];
  assert.deepEqual([...MM.foldOf(few, [])], [], 'one row left over the fold: none folds');
  assert.deepEqual([...MM.foldOf([...few, row('d', 'D', '')], [])], ['claude/b', 'claude/c']);
  assert.deepEqual([...MM.foldOf(MM.menuOrder(LIST).filter((m) => !m.overflow), [])], [], 'nothing marked: none');
});

test('the More models row has the folded rows after it while it is open, none while it is shut', () => {
  const rows = MM.menuOrder(LIST);
  const folded = MM.foldOf(rows, ['claude/default']);
  const shut = MM.shownOf(rows, folded, false);
  assert.deepEqual([ids(shut.before), shut.more, shut.after], [['default', 'opus', 'sonnet', 'opusplan', 'fable'], true, []]);
  const open = MM.shownOf(rows, folded, true);
  assert.deepEqual([ids(open.before), open.more, ids(open.after)], [['default', 'opus', 'sonnet', 'opusplan', 'fable'], true, ['claude-opus-4-1', 'claude-sonnet-4-6', 'claude-haiku-4-5', 'claude-opus-4']]);
  assert.deepEqual(MM.shownOf(rows, new Set(), true), { before: rows, more: false, after: [] }, 'nothing folded: no More models row');
  assert.deepEqual(MM.shownOf(rows, null, false), { before: rows, more: false, after: [] }, 'before the fold is worked out');
  assert.deepEqual([MM.MORE_NAME, MM.moreLabel(false), MM.moreLabel(true)], ['More models', 'More models, collapsed', 'More models, expanded']);
});

test('once opened, the list scrolls the More models row near its top with the row above it in sight, and a screen reader that does not read the lit row aloud is told', () => {
  assert.equal(MM.openScroll({ listHeight: 300, above: 40, moreTop: 420, listTop: 100 }), 420 - 100 - 46, 'a list over five rows high keeps the row over it and 6px');
  assert.equal(MM.openScroll({ listHeight: 150, above: 40, moreTop: 420, listTop: 100 }), 420 - 100 - 16, 'a lower one puts it 16px under the top');
  assert.equal(MM.OPEN_LEAST, '15em');
  assert.deepEqual([MM.tellsReader('Linux x86_64', true), MM.tellsReader('Linux x86_64', false), MM.tellsReader('MacIntel', true), MM.tellsReader('Win32', true)], [false, true, true, true]);
});

/* ---- the page's rows, drawn on a small DOM ---- */
class Text { constructor(t) { this.nodeType = 3; this.textContent = String(t); } }
class El {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.nodeType = 1; this.kids = []; this.dataset = {}; this.attrs = {}; this.className = ''; this.title = ''; this.style = {};
    this.classList = { contains: (c) => this.className.split(/\s+/).includes(c), add: (c) => { this.className = `${this.className} ${c}`.trim(); } }; }
  set textContent(t) { this.kids = t === '' ? [] : [new Text(t)]; }
  get textContent() { return this.kids.map((k) => k.textContent).join(''); }
  append(...k) { for (const x of k) this.kids.push(typeof x === 'string' ? new Text(x) : x); }
  prepend(...k) { this.kids.unshift(...k); }
  replaceChildren(...k) { this.kids = []; this.append(...k); }
  setAttribute(n, v) { this.attrs[n] = String(v); if (n === 'class') this.className = String(v); }
  getAttribute(n) { return Object.prototype.hasOwnProperty.call(this.attrs, n) ? this.attrs[n] : null; }
  querySelector(sel) { const c = sel.slice(1); for (const k of this.kids) { if (k.nodeType !== 1) continue; if (k.classList.contains(c)) return k; const f = k.querySelector(sel); if (f) return f; } return null; }
}
const doc = { createElementNS: (ns, tag) => new El(tag) };
const grab = (from, to) => { const at = PAGE.indexOf(from); assert.ok(at >= 0, `chat.js has ${from.trim()}`); const end = PAGE.indexOf(to, at + from.length); assert.ok(end > at, `chat.js has ${to.trim()} after it`); return PAGE.slice(at, end); };
const CODE = `var modelFold = null; var modelFoldOpen = false;
${grab('  const menuCurrent = () => {', '\n\n')}
${grab('  function modelRow(', '  /* The check of the model')}
${grab('  function claudeModelRow(', '  function familyEl(')}
${grab('  function familyEl(', '  function renderModelMenu() {')}
${grab('  function renderModelMenu() {', '  /* On a Claude Code or OpenCode page the keys go on')}
function rows() { return modelList.kids.flatMap((g) => g.kids).map((k) => (k.classList.contains('model-more') ? k : k.kids[0])); }`;
function page(list, current, { selection = 'claude/default', saved = 'claude/default' } = {}) {
  const modelList = new El('div');
  /* RM, an OpenCode page's Recent models, is the OpenCode page part's (opencode-chat.js): none on a Claude Code page. */
  const ctx = { AGENT: 'Claude Code', LOOK: 'panel', C, MN, MM, RM: null, CH: null, caps: {}, models: { list, selection, saved, error: '', free: false }, modelSel: { dataset: { current } }, modelOpen: new Set(),
    modelFilter: { value: '', hidden: true }, modelActions: new El('div'), modelMenu: { hidden: false }, modelList, titled: (r) => r,
    renderEffort: () => {}, renderSwitches: () => {}, markModel: () => {},
    el: (tag, cls, text) => { const e = new El(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; },
    icon: () => new El('i'), drawnCheck: () => { const e = new El('svg'); e.className = 'model-check'; return e; }, drawnLock: () => MM.lockIcon(doc) };
  vm.createContext(ctx);
  vm.runInContext(CODE, ctx);
  const draw = () => { vm.runInContext('renderModelMenu()', ctx); return vm.runInContext('rows()', ctx).map((r) => (r.classList.contains('model-more')
    ? { more: r.textContent, label: r.getAttribute('aria-label'), state: r.dataset.moreModels, role: r.getAttribute('role') }
    : { name: r.querySelector('.menu-name').textContent, checked: r.classList.contains('current'), locked: r.classList.contains('model-locked'),
      disabled: r.getAttribute('aria-disabled'), sign: r.kids.filter((k) => k.nodeType === 1 && /model-(check|lock)/.test(k.className)).map((k) => k.className) })); };
  return { draw, ctx, open: (v) => { vm.runInContext(`modelFoldOpen = ${v ? 'true' : 'false'}`, ctx); } };
}

test('the page lists the rows in the panel\'s order, folds the rows marked overflow after More models and opens it to show them', () => {
  const p = page(LIST, 'claude/claude-opus-5-5');
  const shut = p.draw();
  assert.deepEqual(shut.map((r) => r.name || r.more), ['Default (recommended)', 'Opus 5.5', 'Sonnet 5.5', 'Opus Plan Mode', 'Fable 5.2', 'More models']);
  assert.deepEqual(shut[5], { more: 'More models', label: 'More models, collapsed', state: 'shut', role: 'option' });
  assert.equal(shut[0].checked, true, 'Default, the choice, checked');
  p.open(true);
  const open = p.draw();
  assert.deepEqual(open.map((r) => r.name || r.more), ['Default (recommended)', 'Opus 5.5', 'Sonnet 5.5', 'Opus Plan Mode', 'Fable 5.2', 'More models', 'Opus 4.1', 'Sonnet 4.6', 'Haiku 4.5', 'Opus 4']);
  assert.deepEqual([open[5].label, open[5].state], ['More models, expanded', 'open']);
  p.ctx.modelMenu.hidden = true;
  vm.runInContext('modelFold = null', p.ctx);
  assert.equal(p.draw().some((r) => r.more), false, 'no fold is worked out while the menu is shut');
});

test('drawn on the page, the menu keeps the checked and the saved rows out of More models, and has no More models row when too few rows would fold', () => {
  const picked = page(LIST, 'claude/claude-sonnet-4-6', { selection: 'claude/claude-sonnet-4-6', saved: 'claude/claude-opus-4-1' }).draw();
  assert.deepEqual(picked.map((r) => r.name || r.more), ['Default (recommended)', 'Opus 5.5', 'Sonnet 5.5', 'Opus 4.1', 'Sonnet 4.6', 'Haiku 4.5', 'Opus Plan Mode', 'Fable 5.2', 'Opus 4'],
    'Sonnet 4.6 and Opus 4.1 stay out, which leaves Opus 4 and the disabled Haiku 4.5: nothing folds');
  const one = page(LIST, 'claude/claude-sonnet-4-6', { selection: 'claude/claude-sonnet-4-6' }).draw();
  assert.deepEqual(one.map((r) => r.name || r.more), ['Default (recommended)', 'Opus 5.5', 'Sonnet 5.5', 'Sonnet 4.6', 'Opus Plan Mode', 'Fable 5.2', 'More models'],
    'the checked row keeps its place and its check, while Opus 4.1, Haiku 4.5 and Opus 4 fold');
  assert.equal(one.find((r) => r.name === 'Sonnet 4.6').checked, true);
});

test('a model the account cannot use is locked: disabled, with a lock where a check goes, or the check while it is the one in use', () => {
  const rows = page(LIST, 'claude/claude-opus-5-5').draw();
  assert.deepEqual(rows.find((r) => r.name === 'Fable 5.2'), { name: 'Fable 5.2', checked: false, locked: true, disabled: 'true', sign: ['model-lock'] });
  assert.deepEqual(rows.find((r) => r.name === 'Opus 5.5'), { name: 'Opus 5.5', checked: false, locked: false, disabled: null, sign: [] }, 'a model on offer: neither');
  const inUse = page(LIST, 'claude/fable', { selection: 'claude/fable' }).draw();
  assert.deepEqual(inUse.find((r) => r.name === 'Fable 5.2'), { name: 'Fable 5.2', checked: true, locked: true, disabled: 'true', sign: ['model-check'] }, 'the one in use: the check');
  const lock = MM.lockIcon(doc);
  assert.deepEqual([lock.className, lock.attrs.viewBox, lock.attrs['aria-hidden'], lock.kids.map((k) => k.tagName)], ['model-lock', '2 2 16 16', 'true', ['PATH', 'PATH', 'CIRCLE', 'LINE']]);
});

test('the keys stop on the More models row and on a locked row; picking More models opens or folds it, and a locked row ignores the pick', () => {
  assert.match(PAGE, /const ROWS = MF \? '\.model-action, \.model-new-fixed, \.model-recent-row, \.model-row, \.model-more, \.model-variant, \.model-effort-label, \.model-switch' : '\.model-action, \.model-new-fixed, \.model-recent-row, \.model-row, \.model-more, \.model-variant';/);
  assert.match(PAGE, /function activateModelRow\(row\) \{\n\s*if \(!row\) return;\n(\s*\/\*[^]*?\*\/\n)?\s*if \(row\.classList\.contains\('model-more'\)\) \{ toggleMore\(\); return; \}\n\s*if \(row\.classList\.contains\('model-locked'\)\) return;/);
  assert.match(PAGE, /if \(MM\) foldAgain\(\);\n\s*modelMenu\.hidden = false;/, 'the fold is worked out again as the menu opens');
  assert.match(PAGE, /modelMenu\.hidden = true;\n\s*if \(MM\) foldAgain\(\);/, 'and let go as it closes');
  assert.match(PAGE, /const MM = MN && window\.ClaudeModelMore \? window\.ClaudeModelMore : null;/, 'on a Claude Code page only');
});

test('the page loads the module and its style sheet, which gives the More models row and the locked rows the panel\'s look', () => {
  assert.ok(FILES.indexOf("['media', 'claude-model-more.js']") > FILES.indexOf("['media', 'claude-model-name.js']"));
  assert.ok(FILES.indexOf("['media', 'claude-model-more.css']") > FILES.indexOf("['media', 'claude-menu-inks.css']"));
  assert.match(SHEET, /\.menu-item\.model-more:not\(\.active\) \{\n\s*color: var\(--cc-menu-quiet\);/);
  assert.match(SHEET, /\.menu-item\.model-more\[data-more-models="open"\]::after \{\n\s*rotate: -90deg;/);
  assert.match(SHEET, /\.model-locked :is\(\.menu-name, \.menu-desc > \[data-head\], \.model-lock, \.model-check\) \{\n\s*color: var\(--locked-ink, var\(--cc-menu-quiet\)\);/);
  assert.ok(SHEET.split('\n').every((l) => !/^body\[data-look="panel"\]/.test(l)), 'every rule a Claude Code page\'s alone');
});

/* The host's list for the page: a stand-in for the panel with the fields postModels() reads. */
function posted(engine, { locked = [], saved = 'claude/default' } = {}) {
  const sent = [];
  const self = { models: [{ id: 'claude/default', name: 'Default' }, { id: 'claude/claude-opus-4-1', name: 'Opus 4.1', overflow: true, disabled: true }], modelsError: '', state: { model: null },
    conversation: { engine, modelSelection: () => 'claude/default', unavailableModels: () => locked, savedModel: () => saved }, post: (m) => sent.push(m), pickResolves: () => {} };
  ChatPanel.prototype.postModels.call(self);
  return sent[0];
}

test('the host sends a Claude Code conversation\'s locked models after its list, with the model its settings name, and no other agent\'s', () => {
  const m = posted('claude', { locked: [{ id: 'claude/fable', name: 'Fable', description: 'Not on this plan' }, { id: 'claude/default', name: 'Default' }], saved: 'claude/claude-opus-4-1' });
  assert.deepEqual(m.models.map((x) => [x.id, !!x.overflow, !!x.disabled, !!x.unavailable]),
    [['claude/default', false, false, false], ['claude/claude-opus-4-1', true, true, false], ['claude/fable', false, false, true]], 'a locked model the list has already is not sent twice');
  assert.equal(m.saved, 'claude/claude-opus-4-1');
  const other = posted('opencode', { locked: [{ id: 'claude/fable', name: 'Fable' }] });
  assert.deepEqual([other.models.length, 'saved' in other], [2, false], 'another agent\'s page: neither');
});
