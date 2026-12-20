// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the rows of a Claude Code page's model menu: each row's name, line and check mark match the Claude Code
 * panel's menu (media/claude-model-name.js menuRow, menuWords, unlisted; chat.js claudeModelRow, familyEl,
 * menuCurrent). A Bedrock profile's row shows the profile's id; when a family's own row is named by an ARN, it shows
 * the family instead. The row's line shows the profile's id in place of the ARN, and its tooltip is its model in full,
 * which Up and Down also show when they light the row (claude-page-tip.js). A line's head that is not the model's name
 * is drawn in the menu's ink. When another row shows the same line as Default, Default's line is cut to its head. A
 * list price from the program is struck out before the price, and while the conversation runs an unlisted model, no row
 * is checked. The lists are the program's for each setup, with a made-up account and made-up profiles.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');
const MN = require('../../media/claude-model-name.js');
const C = require('../../media/composer.js');
const PT = require('../../media/claude-page-tip.js');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const PAGE = chatText.script();
const LOOK = fs.readFileSync(path.join(MEDIA, 'claude-look.css'), 'utf8');

const ARN = 'arn:aws:bedrock:us-east-1:111122223333:application-inference-profile/abcd1234';
const ARN2 = 'arn:aws:bedrock:us-east-1:111122223333:application-inference-profile/wxyz5678';
const ARN3 = 'arn:aws:bedrock:us-east-1:111122223333:application-inference-profile/mnop9012';
const PROVISIONED = 'arn:aws:bedrock:us-west-2:111122223333:provisioned-model/qrst3456';
const row = (value, name, description, resolvedModel, more = {}) => ({ id: `claude/${value}`, name, ...(description ? { description } : {}), ...(resolvedModel ? { resolvedModel } : {}), ...more });
/* The program's list with Opus and Sonnet set to profiles (ANTHROPIC_DEFAULT_OPUS_MODEL, ANTHROPIC_DEFAULT_SONNET_MODEL
   with the 1M mark), a custom option for a third profile and a named custom option for a provisioned model. */
const LIST = [
  row('default', 'Default', `Use the default model (currently ${ARN})`, ARN),
  row('sonnet', `${ARN2}[1m]`, 'Custom Sonnet model (1M context)', `${ARN2}[1m]`),
  row('us.anthropic.claude-fable-5-2', 'Fable', 'Fable 5.2 \u00b7 For your toughest challenges', 'us.anthropic.claude-fable-5-2'),
  row('opus', ARN, 'Custom Opus model', ARN),
  row('haiku', 'Haiku', 'Haiku 4.5 \u00b7 Fastest for quick answers', 'us.anthropic.claude-haiku-4-5-20251001-v1:0'),
  row(ARN3, ARN3, `Custom model (${ARN3})`, ARN3),
  row(`${PROVISIONED}[1m]`, 'Team model', `Shared by the team (${PROVISIONED})`, `${PROVISIONED}[1m]`),
];

test('a row of a Bedrock profile is named by the profile\'s id or its family, with the id in its line and its model in full for its tooltip', () => {
  const [def, sonnet, fable, opus, , custom, named] = LIST.map(MN.menuRow);
  assert.deepEqual(def, { name: 'Default', description: 'Use the default model (currently abcd1234)', address: ARN }, 'Default keeps its name; the ARN in its line is the id');
  assert.deepEqual(sonnet, { name: 'Sonnet', description: 'Custom Sonnet model (1M context) (wxyz5678)', address: `${ARN2}[1m]` }, 'a family\'s row by its family, the id after its line');
  assert.deepEqual(opus, { name: 'Opus', description: 'Custom Opus model (abcd1234)', address: ARN });
  assert.deepEqual(custom, { name: 'mnop9012', description: 'Custom model (mnop9012)', address: ARN3 }, 'a custom option by its id');
  assert.deepEqual(named, { name: 'Team model', description: 'Shared by the team (qrst3456)', address: `${PROVISIONED}[1m]` }, 'a named one keeps its name');
  assert.deepEqual(fable, { name: 'Fable', description: 'Fable 5.2 \u00b7 For your toughest challenges', address: '' }, 'no profile: as it is');
  assert.deepEqual(MN.menuRow(row('opus', 'Opus Prod', 'Custom Opus model', ARN)), { name: 'Opus Prod', description: 'Custom Opus model', address: '' },
    'a profile\'s row that nothing changes has no tooltip');
  const two = MN.menuRow(row(`${ARN}`, ARN, 'Custom model', ARN));
  assert.equal(two.name, 'abcd1234', 'the menu names a row by the id whatever other row has its ARN');
});

test('a line is split as the panel\'s menu splits it: a head that is the model\'s name becomes the row\'s name, any other head stands apart, and Default\'s line is its head alone when another row has the same line', () => {
  assert.deepEqual(MN.menuWords('us.anthropic.claude-fable-5-2', 'Fable', 'Fable 5.2 \u00b7 For your toughest challenges'), { name: 'Fable 5.2', head: '', parts: ['For your toughest challenges'] });
  assert.deepEqual(MN.menuWords('default', 'Default (recommended)', 'Use the default model (currently Opus 5.5) \u00b7 $4/$20 per Mtok'),
    { name: 'Default (recommended)', head: 'Use the default model (currently Opus 5.5)', parts: [' \u00b7 $4/$20 per Mtok'] });
  assert.deepEqual(MN.menuWords('default', 'Default', 'Opus 5.5 \u00b7 For complex work', { shared: true }), { name: 'Default', head: '', parts: ['Opus 5.5'] });
  assert.deepEqual(MN.menuWords('default', 'Default', 'Opus 5.5 \u00b7 For complex work').head, 'Opus 5.5', 'a line of its own: the head apart');
  assert.deepEqual(MN.menuWords('research', 'Research profile', 'Opus 5.5 \u00b7 To change it, select opus for opus plan mode').parts, [' \u00b7 To change it, select opus plan mode']);
  assert.deepEqual(MN.menuWords('max', 'Max', 'Costs $3 \u00b7 per million'), { name: 'Max', head: '', parts: ['Costs $3 \u00b7 per million'] }, 'a head with a price is no head');
  assert.deepEqual(MN.menuWords('sonnet', 'Sonnet 4.6 (1M context)', 'Sonnet 4.6 for long sessions'), { name: 'Sonnet 4.6 (1M context)', head: '', parts: ['Sonnet 4.6 for long sessions'] });
  assert.deepEqual(MN.menuWords('opus', 'Opus', 'Opus 5.5 \u00b7 For complex work \u00b7 $4/$20 per Mtok', { promo: '$5/$25' }).parts,
    ['For complex work \u00b7 ', { struck: '$5/$25' }, ' $4/$20 per Mtok'], 'the list price struck out before the price');
  assert.deepEqual(MN.menuWords('opus', 'Opus', 'For complex work', { promo: '$5/$25' }).parts, ['For complex work'], 'no price in the line: nothing struck');
});

test('once the list comes from the program, the menu checks no row while the conversation runs a model missing from it', () => {
  assert.equal(MN.unlisted(LIST, 'claude/arn:aws:bedrock:us-east-1:111122223333:application-inference-profile/zzzz0000'), true, 'an unlisted profile');
  assert.equal(MN.unlisted(LIST, 'claude/claude-opus-4-1-20250805'), true, 'an unlisted model id');
  assert.equal(MN.unlisted(LIST, `claude/${ARN3}`), false, 'a row of it');
  assert.equal(MN.unlisted(LIST, `claude/${ARN}`), false, 'the model a row resolves to');
  assert.equal(MN.unlisted(LIST, 'claude/claude-fable-5-2'), false, 'the same model by another id');
  assert.equal(MN.unlisted(LIST, 'claude/haiku'), false, 'a row by its value');
  assert.equal(MN.unlisted(LIST, 'claude/opus-gateway-large'), false, 'an id with a family\'s name that names no model of it');
  assert.equal(MN.unlisted([row('default', 'Default'), row('opus', 'Opus')], 'claude/claude-opus-4-1'), false, 'not before the list is the program\'s');
  assert.equal(MN.unlisted(LIST, ''), false);
});

test('each model of a Claude Code list is a row of its own, including the same model in another geography', () => {
  const list = [row('us.anthropic.claude-opus-5-5', 'Opus', 'Opus 5.5 \u00b7 For complex work and everyday tasks'), row('eu.anthropic.claude-opus-5-5', 'Opus 5.5 (EU)', 'Custom model (eu.anthropic.claude-opus-5-5)')];
  const apart = C.modelFamilies(list, () => 'Anthropic', { ordered: true, apart: true })[0].families;
  assert.deepEqual(apart.map((f) => [f.key, f.name, f.variants.length]), [['claude/us.anthropic.claude-opus-5-5', 'Opus', 1], ['claude/eu.anthropic.claude-opus-5-5', 'Opus 5.5 (EU)', 1]]);
  assert.equal(C.modelFamilies(list, () => 'Anthropic', { ordered: true })[0].families.length, 1, 'another agent\'s page keeps the geographies of a model on one row');
  assert.match(PAGE, /C\.modelFamilies\(listed\.before, groupOf, \{ ordered: AGENT === 'Claude Code', apart: AGENT === 'Claude Code' \}\)/);
});

/* ---- the page's rows, drawn on a small DOM ---- */
class Text { constructor(t) { this.nodeType = 3; this.textContent = String(t); } }
class El {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.nodeType = 1; this.kids = []; this.dataset = {}; this.attrs = {}; this.className = ''; this.title = '';
    this.classList = { contains: (c) => this.className.split(/\s+/).includes(c), add: (c) => { this.className = `${this.className} ${c}`.trim(); } }; }
  set textContent(t) { this.kids = t === '' ? [] : [new Text(t)]; }
  get textContent() { return this.kids.map((k) => k.textContent).join(''); }
  append(...k) { for (const x of k) this.kids.push(typeof x === 'string' ? new Text(x) : x); }
  prepend(...k) { this.kids.unshift(...k); }
  setAttribute(n, v) { this.attrs[n] = String(v); }
  getAttribute(n) { return Object.prototype.hasOwnProperty.call(this.attrs, n) ? this.attrs[n] : null; }
  querySelector(sel) { const c = sel.slice(1); for (const k of this.kids) { if (k.nodeType !== 1) continue; if (k.classList.contains(c)) return k; const f = k.querySelector(sel); if (f) return f; } return null; }
}
const grab = (from, to) => { const at = PAGE.indexOf(from); assert.ok(at >= 0, `chat.js has ${from.trim()}`); return PAGE.slice(at, PAGE.indexOf(to, at + from.length)); };
function menu(list, current, selection = 'claude/default') {
  /* RM, an OpenCode page's Recent models, is the OpenCode page part's (opencode-chat.js): none on a Claude Code page. */
  const ctx = { AGENT: 'Claude Code', LOOK: 'panel', C, MN, RM: null, models: { list, selection }, modelSel: { dataset: { current } }, modelOpen: new Set(),
    el: (tag, cls, text) => { const e = new El(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; },
    icon: () => new El('i'), drawnCheck: () => { const e = new El('svg'); e.className = 'model-check'; return e; } };
  vm.createContext(ctx);
  vm.runInContext(`${grab('  const menuCurrent = () => {', '\n\n')}\n${grab('  function modelRow(', '  /* The check of the model')}\n${grab('  function claudeModelRow(', '  function familyEl(')}
${grab('  function familyEl(', '  function renderModelMenu() {')}
function draw() { const current = menuCurrent(); return C.modelFamilies(models.list, () => 'Anthropic', { ordered: true, apart: true })[0].families.map((f) => familyEl(f, current, '').kids[0]); }`, ctx);
  const words = (e) => e.kids.map((k) => (k.nodeType === 3 ? k.textContent : k.tagName === 'S' ? `<s>${words(k)}</s>` : k.dataset.head !== undefined ? `[${words(k)}]` : words(k))).join('');
  return ctx.draw().map((r) => ({ name: r.querySelector('.menu-name').textContent, line: words(r.querySelector('.menu-desc')), tip: r.title,
    described: r.getAttribute('aria-description'), keys: r.dataset.tipOnKeys !== undefined, checked: r.classList.contains('current') }));
}

test('the page draws each row with its name, its line and the tooltip of a profile\'s model, and checks the row in use', () => {
  const rows = menu(LIST, `claude/${ARN}`);
  assert.deepEqual(rows.map((r) => r.name), ['Default', 'Sonnet', 'Fable 5.2', 'Opus', 'Haiku 4.5', 'mnop9012', 'Team model']);
  assert.deepEqual(rows[0], { name: 'Default', line: 'Use the default model (currently abcd1234)', tip: ARN, described: ARN, keys: true, checked: true });
  assert.deepEqual(rows[1], { name: 'Sonnet', line: 'Custom Sonnet model (1M context) (wxyz5678)', tip: `${ARN2}[1m]`, described: `${ARN2}[1m]`, keys: true, checked: false });
  assert.deepEqual(rows[2], { name: 'Fable 5.2', line: 'For your toughest challenges', tip: '', described: null, keys: false, checked: false }, 'no profile: no tooltip');
  const api = menu([
    row('default', 'Default (recommended)', 'Use the default model (currently Opus 5.5) \u00b7 $4/$20 per Mtok', 'claude-opus-5-5', { promoListPrice: '$5/$25' }),
    row('opus', 'Opus', 'Opus 5.5 \u00b7 For complex work and everyday tasks \u00b7 $4/$20 per Mtok', 'claude-opus-5-5'),
  ], 'claude/claude-opus-5-5');
  assert.equal(api[0].line, '[Use the default model (currently Opus 5.5)] \u00b7 <s>$5/$25</s> $4/$20 per Mtok', 'the head apart, the list price struck out');
  assert.equal(api[1].line, 'For complex work and everyday tasks \u00b7 $4/$20 per Mtok');
  assert.equal(api[0].checked, true, 'Default, the conversation\'s choice');
  const unlisted = menu(LIST, 'claude/claude-opus-4-1-20250805');
  assert.deepEqual(unlisted.filter((r) => r.checked), [], 'nothing is checked for an unlisted model');
  assert.equal(menu(LIST, `claude/${ARN3}`, `claude/${ARN3}`).find((r) => r.checked).name, 'mnop9012', 'a profile picked: its row');
});

test('the head of a model\'s line is in the menu\'s ink', () => {
  assert.match(LOOK, /body\[data-look="panel"\] #modelMenu \.menu-desc > \[data-head\] \{\n\s*color: var\(--cc-menu-ink\);\n\}/);
});

/* A stand-in page for the tip module: a model button that holds the keys and names the lit row. */
function tipPage() {
  const listeners = {};
  const timers = [];
  const ids = new Map();
  function node(tag, attrs = {}) {
    const a = new Map(Object.entries(attrs));
    const n = {
      tagName: tag, children: [], parentElement: null, parentNode: null, hidden: false, style: {}, className: '', textContent: '', innerText: '', dataset: {},
      offsetWidth: 0, offsetHeight: 0, rect: { left: 0, top: 0, right: 0, bottom: 0 }, classList: { contains: () => false },
      get isConnected() { for (let x = n; x; x = x.parentElement) if (x === body) return true; return false; },
      getAttribute: (k) => (a.has(k) ? a.get(k) : null), setAttribute: (k, v) => { a.set(k, String(v)); if (k === 'id') ids.set(String(v), n); }, removeAttribute: (k) => a.delete(k), hasAttribute: (k) => a.has(k),
      append(...cs) { for (const c of cs) { c.parentElement = n; c.parentNode = n; n.children.push(c); } },
      matches: (sel) => sel.split(',').some((s) => { const t = s.trim(); const at = /^\[([a-z-]+)(?:="([^"]*)")?\]$/.exec(t); return at ? a.has(at[1]) && (at[2] === undefined || a.get(at[1]) === at[2]) : t === tag; }),
      closest(sel) { for (let x = n; x; x = x.parentElement) if (x.matches(sel)) return x; return null; },
      querySelectorAll: () => [], getBoundingClientRect: () => n.rect,
    };
    for (const [k, v] of a) if (k === 'id') ids.set(v, n);
    return n;
  }
  const body = node('body');
  body.dataset.agent = 'Claude Code';
  const doc = { body, documentElement: node('html'), activeElement: null, createElement: (t) => node(t), getElementById: (id) => ids.get(id) || null,
    addEventListener: (k, f) => { (listeners[k] ||= []).push(f); }, querySelector: () => null, querySelectorAll: () => [], hasFocus: () => true };
  const win = { innerWidth: 700, innerHeight: 900, getComputedStyle: () => ({ overflow: 'visible', position: 'static' }),
    setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].f = null; },
    setInterval: () => 0, clearInterval: () => {}, addEventListener: () => {} };
  PT.install(doc, win);
  const fire = (k, e) => { for (const f of listeners[k] || []) f(e); };
  const run = () => { const t = timers.filter((x) => x.f).at(-1); if (!t) return undefined; const f = t.f; t.f = null; f(); return t.ms; };
  const list = node('div', { role: 'listbox' });
  const button = node('button', { role: 'combobox' });
  body.append(button, list);
  const option = (id, attrs) => { const o = node('div', { role: 'option', id, ...attrs }); o.rect = { left: 10, top: 100, right: 300, bottom: 130 }; list.append(o); return o; };
  const tip = () => body.children.find((c) => c.className === PT.TIP_CLASS);
  return { doc, button, option, fire, run, tip };
}

test('Up or Down lighting a profile\'s row shows its model in full, as the panel does; a row with no such tip shows none', () => {
  const p = tipPage();
  p.option('row-0', { title: 'Fable 5.2' });
  p.option('row-1', { title: ARN, 'data-tip-on-keys': '' });
  p.doc.activeElement = p.button;
  p.button.setAttribute('aria-activedescendant', 'row-1');
  p.fire('keydown', { key: 'ArrowDown' });
  p.fire('keyup', { key: 'ArrowDown' });
  assert.equal(p.run(), PT.SLOW, 'its tip, after the usual wait');
  assert.equal(p.tip().hidden, false);
  assert.equal(p.tip().textContent, ARN);
  p.fire('keydown', { key: 'ArrowUp' });
  assert.equal(p.tip().hidden, true, 'the next key puts it away');
  p.button.setAttribute('aria-activedescendant', 'row-0');
  p.fire('keyup', { key: 'ArrowUp' });
  assert.equal(p.run(), undefined, 'Up and Down show no tooltip on a row that has none');
  p.button.setAttribute('aria-activedescendant', 'row-1');
  p.fire('keyup', { key: 'ArrowLeft' });
  p.fire('keyup', { key: 'ArrowDown', isComposing: true });
  assert.equal(p.run(), undefined, 'only Up and Down, not while composing');
});

test('the engine and the host pass a row\'s list price from the program on to the page', () => {
  const { modelInfo } = require('../../../src/engines/claude/index.js');
  assert.equal(modelInfo({ value: 'opus', displayName: 'Opus', description: 'x', promoListPrice: '$5/$25' }, true).promoListPrice, '$5/$25');
  assert.equal('promoListPrice' in modelInfo({ value: 'opus', displayName: 'Opus', description: 'x' }, true), false, 'no list price when the program sends none');
  const HOST = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'ui', 'chat-panel.js'), 'utf8');
  assert.match(HOST, /\.\.\.\(typeof m\.promoListPrice === 'string' && m\.promoListPrice\.trim\(\) \? \{ promoListPrice: m\.promoListPrice\.trim\(\)\.slice\(0, 40\) \} : \{\}\),\n/);
});
