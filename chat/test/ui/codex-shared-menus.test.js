// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The "/" menu and the model popup of a Codex conversation's page, drawn as a Claude Code page draws them after the new
 * look of the Claude Code panel, with what is Codex's own kept in them (media/composer.js, media/chat.js,
 * media/codex-chrome.js and their styles):
 *   the "/" menu     the commands that do what an action of that panel does under its sections, by its names (Codex's
 *                    words for Codex's own things: AGENTS.md, what Status shows); every other command under a section
 *                    named Codex where the panel has its slash commands, drawn as Codex's composer draws its rows, their
 *                    lists of their own kept; the words typed matched as Codex's matcher matches them
 *   the model popup  "Model" over the list, Codex's models in its order by its names (Default, the recommended set,
 *                    first, the experimental ones under Experiments), then Effort and the stops of Codex's slider by
 *                    Codex's names with Persistent after them, then Codex's speed control in a row of its own; the
 *                    keys a Claude Code page's list takes
 * A page of elements enough for codex-chrome.js create() drives the parts it gives chat.js.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');
const CH = require('../../media/codex-chrome.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const PAGE_JS = chatText.script();
const CSS = chatText.style();
const CX_CSS = read('media', 'codex-chrome.css');

/* ---- the "/" menu ---- */

const how = { agentName: 'Codex', titleOf: CH.slashTitle };
/* Codex's commands, and the page's as the host lists them for a Codex conversation, in its order. */
const AGENT = [{ name: 'compact', description: 'Summarize the conversation to free context' },
  { name: 'review', description: 'Review uncommitted changes or compare against a branch' }];
const PAGE = [{ name: 'new', description: 'Start a blank chat in the same workspace', icon: 'add' },
  { name: 'history', description: 'Open another conversation of this folder', icon: 'history' },
  { name: 'fork', description: 'Continue this session in a copy of it', icon: 'repo-forked', args: true },
  { name: 'goal', description: 'Set a goal to keep pursuing', icon: 'target', args: true },
  { name: 'status', description: 'Show chat ID, context usage, and rate limits', icon: 'pulse' },
  { name: 'feedback', description: 'Send feedback about this chat', icon: 'feedback' },
  { name: 'reasoning', description: 'Change the reasoning effort', icon: 'lightbulb' },
  { name: 'mcp', description: 'Show MCP server status', icon: 'server' },
  { name: 'settings', description: 'Open Codex Settings: MCP servers, hooks, plugins, instructions and memories', icon: 'settings-gear' },
  { name: 'instructions', description: "Open this folder's AGENTS.md, made empty if there is none", icon: 'book' },
  { name: 'docs', description: "Open Agent Tower's help", icon: 'question' },
  { name: 'copy', description: 'Copy the last response to clipboard (/copy 2 for the one before)', icon: 'copy', args: true, over: true },
  { name: 'export', description: 'Save this conversation as Markdown, to the file named after it or one you pick', icon: 'save', args: true, over: true },
  { name: 'plan', description: 'Turn plan mode on', icon: 'checklist' }, { name: 'ide', description: 'Include context from your IDE', icon: 'code' }];
const shown = (q) => C.slashItems(AGENT, PAGE, q, how).map((c) => `${c.section}:${c.action ? c.label : c.name}`);

test("with no words the commands that do what the panel's actions do are under its sections, Codex's own under Codex where its slash commands are", () => {
  /* Codex's own by their titles, as Codex lists its commands with no words (codex-panel-slashfuzzy.test.js): Branch
     chat, Code review, Compact, Feedback, Goal, IDE context, MCP, Plan mode, Reasoning, then those shown by their
     /command. */
  assert.deepEqual(shown(''), ['Session:Export session', 'Customize:Instructions',
    'Codex:fork', 'Codex:review', 'Codex:compact', 'Codex:feedback', 'Codex:goal', 'Codex:ide', 'Codex:mcp', 'Codex:plan', 'Codex:reasoning', 'Codex:copy', 'Codex:settings',
    'Support:Status', 'Support:View help docs']);
  assert.deepEqual(C.CODEX_SHARED, ['new', 'history', 'export', 'instructions', 'extension-settings', 'status', 'docs', 'terminal']);
  assert.equal(C.CODEX_SECTION, 'Codex');
  const items = C.slashItems(AGENT, PAGE, '', how);
  assert.ok(items.filter((c) => c.section !== 'Codex').every((c) => c.panel && c.page), "the panel's sections drawn as the panel's rows");
  assert.ok(items.filter((c) => c.section === 'Codex').every((c) => !c.panel), "Codex's own drawn as Codex's composer draws them");
  const by = (label) => items.find((c) => c.label === label);
  assert.deepEqual([by('Instructions').note, by('Status').note, by('Export session').note], ['AGENTS.md files', 'Chat ID, context, rate limits', 'Copy or save as text'],
    "the words beside them in Codex's words for Codex's own things");
  assert.deepEqual([by('Status').name, by('Export session').name, by('View help docs').name], ['status', 'export', 'docs'], 'each runs the page command it was');
});

test('New and Resume session wait for words, as on the panel; words find an action by its name there and by its Codex title and command', () => {
  assert.deepEqual(shown('new'), ['Session:New session']);
  assert.deepEqual(shown('resume'), ['Session:Resume session']);
  assert.deepEqual(shown('history'), ['Session:Resume session'], "by the command's own name");
  assert.equal(shown('chat')[0], 'Session:New session', "by its title on Codex's page, New chat");
  assert.deepEqual(C.slashEnter({ items: C.slashItems(AGENT, PAGE, 'new', how), index: 0, query: 'new' }), { pick: 0 }, '/new and Enter opens a new conversation');
  assert.deepEqual(shown('gooal'), ['Codex:goal'], "Codex's matcher for its own");
  assert.deepEqual(shown('comp'), ['Codex:compact']);
});

test('with words the sections come in the order of their best command, as the panel orders them', () => {
  assert.deepEqual(shown('st'), ['Support:Status', 'Session:Resume session', 'Customize:Instructions']);
  assert.equal(C.slashLit(C.slashItems(AGENT, PAGE, 'st', how), 'st', { agentName: 'Codex' }), true, "the first row lit, as Codex's menu lights it");
});

test("the page draws the Codex section's name as the panel's sections, over Codex's rows with their icons, titles and lists", () => {
  assert.match(PAGE_JS, /if \(menu\.kind === 'slash' && it\.section && \(i === 0 \|\| menu\.items\[i - 1\]\.section !== it\.section\)\) rows\.push\(el\('div', `model-group-label panel-section\$\{i > 0 \? ' after' : ''\}`, sectionWords\(it\.section\)\)\);/);
  assert.match(PAGE_JS, /if \(it\.panel\) \{ rows\.push\(\.\.\.panelRow\(it, i\)\); return; \}/, 'the shared sections are the panel\'s rows');
  assert.match(PAGE_JS, /if \(CH\) CH\.slashRow\(it, row\);/, "Codex's rows keep Codex's words and their ›");
  assert.match(PAGE_JS, /if \(menu\.kind === 'slash' && CH && CH\.slashPick\(it\)\) \{/, 'and their lists of their own');
});

/* ---- the model popup: a page of elements enough for create() ---- */

function matchOne(e, sel) {
  const m = /^([a-z]+)?(#[\w-]+)?((?:\.[\w-]+)*)$/i.exec(sel.trim());
  if (!m || e.nodeType !== 1) return false;
  if (m[1] && e.tagName !== m[1].toUpperCase()) return false;
  if (m[2] && e.id !== m[2].slice(1)) return false;
  for (const c of (m[3] || '').split('.').filter(Boolean)) if (!e.classList.contains(c)) return false;
  return true;
}
const matches = (e, sel) => sel.split(',').some((s) => matchOne(e, s));
class Text {
  constructor(t) { this.nodeType = 3; this.textContent = String(t); this.parentNode = null; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
}
class El {
  constructor(tag, doc) {
    Object.assign(this, { tagName: tag.toUpperCase(), ownerDocument: doc, nodeType: 1, children: [], parentNode: null, attrs: {}, dataset: {}, listeners: {},
      className: '', hidden: false, disabled: false, type: '', id: '', value: '', title: '', _html: '' });
    this.style = { setProperty() {} };
  }
  get classList() {
    const set = () => new Set(this.className.split(/\s+/).filter(Boolean));
    const put = (s) => { this.className = [...s].join(' '); };
    return { add: (...c) => { const s = set(); c.forEach((x) => s.add(x)); put(s); }, remove: (...c) => { const s = set(); c.forEach((x) => s.delete(x)); put(s); },
      toggle: (c, on) => { const s = set(); const want = on === undefined ? !s.has(c) : !!on; if (want) s.add(c); else s.delete(c); put(s); return want; },
      contains: (c) => set().has(c) };
  }
  adopt(x) { const n = typeof x === 'string' ? new Text(x) : x; if (n.parentNode) n.parentNode.removeChild(n); n.parentNode = this; return n; }
  append(...xs) { for (const x of xs) if (x != null) this.children.push(this.adopt(x)); }
  appendChild(x) { this.append(x); return x; }
  prepend(...xs) { this.children.unshift(...xs.filter((x) => x != null).map((x) => this.adopt(x))); }
  insertBefore(n, ref) { const k = this.adopt(n); const i = ref ? this.children.indexOf(ref) : -1; if (i < 0) this.children.push(k); else this.children.splice(i, 0, k); return n; }
  removeChild(n) { const i = this.children.indexOf(n); if (i >= 0) this.children.splice(i, 1); n.parentNode = null; return n; }
  replaceChildren(...xs) { for (const c of [...this.children]) c.parentNode = null; this.children = []; this.append(...xs); }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === this.ownerDocument.body; }
  contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
  get textContent() { return this.children.map((c) => c.textContent).join(''); }
  set textContent(t) { this.replaceChildren(); if (t !== '' && t != null) this.append(String(t)); }
  set innerHTML(h) { this.replaceChildren(); this._html = String(h); }
  get innerHTML() { return this._html; }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'id') this.id = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  hasAttribute(k) { return k in this.attrs; }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
  fire(type, more = {}) {
    const ev = { type, target: this, currentTarget: this, stopped: false, preventDefault() {}, stopPropagation() { ev.stopped = true; }, stopImmediatePropagation() { ev.stopped = true; }, ...more };
    for (const fn of this.listeners[type] || []) fn(ev);
    return ev;
  }
  click() { return this.fire('click', { detail: 1 }); }
  all() { const out = []; const walk = (n) => { for (const c of n.children) if (c.nodeType === 1) { out.push(c); walk(c); } }; walk(this); return out; }
  querySelectorAll(sel) { return this.all().filter((e) => matches(e, sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  matches(sel) { return matches(this, sel); }
  closest(sel) { for (let n = this; n && n.nodeType === 1; n = n.parentNode) if (matches(n, sel)) return n; return null; }
  getBoundingClientRect() { return { left: 100, top: 400, right: 220, bottom: 422, width: 120, height: 22 }; }
  get offsetWidth() { return 160; }
  get offsetHeight() { return 40; }
  focus() { this.ownerDocument.activeElement = this; }
}

function page() {
  const doc = { listeners: {}, activeElement: null };
  doc.createElement = (t) => new El(t, doc);
  doc.body = new El('body', doc);
  doc.getElementById = (id) => doc.body.all().find((e) => e.id === id) || null;
  doc.addEventListener = (type, fn) => { (doc.listeners[type] = doc.listeners[type] || []).push(fn); };
  const win = { listeners: {}, innerWidth: 1000, innerHeight: 800, setTimeout: () => 0, clearTimeout() {} };
  win.addEventListener = (type, fn) => { (win.listeners[type] = win.listeners[type] || []).push(fn); };
  const mk = (tag, id) => { const e = new El(tag, doc); if (id) e.id = id; return e; };
  const form = mk('form', 'form');
  const model = mk('button', 'model');
  form.append(model, mk('textarea', 'input'));
  doc.body.append(form);
  const el = (tag, cls, text) => { const e = new El(tag, doc); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => el('i', `codicon codicon-${name}`);
  const sent = [];
  let repainted = 0;
  const saved = { document: global.document, window: global.window, setTimeout: global.setTimeout };
  global.document = doc;
  global.window = win;
  global.setTimeout = () => 0;
  const chrome = CH.create({ api: { postMessage: (m) => sent.push(m) }, el, icon, form, showNote: () => {}, head: () => ({ status: 'idle' }), caps: () => ({}),
    items: () => [], effort: () => '', hostCommands: () => [], closeCtxBox: () => {}, markdown: () => '', addImageFile: () => {}, repaintModel: () => { repainted++; } });
  const hear = (data) => { for (const fn of win.listeners.message || []) fn({ data }); if (chrome.handles(data.type)) chrome.onMessage(data); };
  return { doc, chrome, sent, hear, model, repainted: () => repainted, restore: () => Object.assign(global, saved) };
}
const withPage = (fn) => { const p = page(); try { return fn(p); } finally { p.restore(); } };
const MODELS = [{ id: 'codex/gpt-5.6-sol', name: 'GPT-5.6-Sol', efforts: ['low', 'medium', 'high', 'xhigh', 'ultra'] },
  { id: 'codex/gpt-5.6-terra', name: 'GPT-5.6-Terra', efforts: ['low', 'medium', 'high', 'xhigh'] },
  { id: 'codex/gpt-5.5', name: 'GPT-5.5', efforts: ['low', 'medium', 'high', 'xhigh', 'persistent'] },
  { id: 'codex/codex_experiment:astra', name: 'Astra', efforts: ['medium'] }];
const SET = ['gpt-5.6-terra:low', 'gpt-5.6-sol:low', 'gpt-5.6-sol:medium', 'gpt-5.6-sol:high', 'gpt-5.6-sol:xhigh', 'gpt-5.6-sol:ultra'];
const effortOf = (value, values) => ({ value, values: values.map((v) => ({ value: v, name: v })), name: value, fixed: '' });

test("the list is Codex's: Default over its models by Codex's names, the experimental ones under Experiments, Codex's words where it could not list them", () => withPage((p) => {
  p.hear({ type: 'models', models: MODELS });
  p.hear({ type: 'cxChromeDefault', set: SET, model: 'gpt-5.6-sol', effort: 'medium', names: { 'gpt-5.6-sol': 'GPT-5.6-Sol', 'gpt-5.6-terra': 'GPT-5.6-Terra' } });
  p.model.dataset.current = 'codex/gpt-5.6-sol';
  p.chrome.paintModel(p.model, { current: 'codex/gpt-5.6-sol', known: MODELS[0], effort: { value: 'medium' } });
  const rows = (opts) => p.chrome.listRows({ list: MODELS, current: 'codex/gpt-5.6-sol', ...opts }).map((r) => [r.kind, r.name, !!r.checked]);
  assert.deepEqual(rows(), [['default', 'Default', true], ['model', '5.6 Sol', false], ['model', '5.6 Terra', false], ['model', '5.5', false],
    ['group', 'Experiments', false], ['model', 'Astra', false]], 'a pair of the set, the choice not explicit: Default checked');
  assert.equal(p.chrome.listRows({ list: MODELS, current: 'codex/gpt-5.6-sol' })[0].line, 'Recommended set of models');
  assert.deepEqual(rows({ error: 'spawn ENOENT' }).slice(0, 2), [['unavailable', 'Could not load models', false], ['retry', 'Retry loading models', false]]);
  /* A model picked, the one in use too, makes the choice explicit. */
  assert.equal(p.chrome.pickRow({ modelId: 'codex/gpt-5.6-sol' }), true);
  assert.deepEqual(p.sent.filter((m) => m.type === 'setModel'), [], 'the model in use is not asked for again');
  assert.deepEqual(rows().slice(0, 2), [['default', 'Default', false], ['model', '5.6 Sol', true]]);
  assert.equal(p.chrome.pickRow({ modelId: 'codex/gpt-5.5' }), true);
  assert.deepEqual(p.sent.pop(), { type: 'setModel', id: 'codex/gpt-5.5' });
  p.model.dataset.current = 'codex/gpt-5.5';
  /* Default goes back to Codex's default model at its default effort, as Codex's Reset to default does. */
  assert.equal(p.chrome.pickRow({ action: 'default' }), true);
  assert.deepEqual(p.sent.pop(), { type: 'setModel', id: 'codex/gpt-5.6-sol' });
  assert.equal(p.chrome.pickRow({ action: 'reload' }), false, "a row of the page's own is the page's");
}));

test("the efforts' row has the stops of Codex's slider by Codex's names, and Persistent after them, apart", () => withPage((p) => {
  p.model.dataset.current = 'codex/gpt-5.5';
  const row = p.chrome.effortRow(effortOf('high', ['minimal', 'low', 'medium', 'high', 'xhigh', 'persistent']));
  assert.deepEqual(row.values.map((v) => [v.value, v.name]), [['low', 'Light'], ['medium', 'Medium'], ['high', 'High'], ['xhigh', 'Extra High']],
    'the efforts Codex\'s model controls offer, Minimal not while it is not the one in use');
  assert.deepEqual([row.value, row.name], ['high', 'High']);
  const [persistent] = row.after;
  assert.ok(persistent && persistent.classList.contains('cx-effort-persistent'), "Codex's Persistent button");
  assert.deepEqual([persistent.getAttribute('aria-label'), persistent.getAttribute('aria-pressed'), persistent.innerHTML], ['Persistent', 'false', CH.PERSISTENT_MARK]);
  assert.ok(persistent.click().stopped, "its click is its own, not a step's of the page");
  assert.deepEqual(p.sent.pop(), { type: 'setOption', id: 'effort', value: 'persistent' });
  const on = p.chrome.effortRow(effortOf('persistent', ['low', 'medium', 'high', 'xhigh', 'persistent']));
  assert.deepEqual([on.name, on.after[0].getAttribute('aria-pressed'), on.after[0].classList.contains('current')], ['Persistent', 'true', true]);
  on.after[0].click();
  assert.deepEqual(p.sent.pop(), { type: 'setOption', id: 'effort', value: 'high' }, 'and back to the effort it came from');
  p.chrome.pickEffort('low');
  assert.deepEqual(p.sent.pop(), { type: 'setOption', id: 'effort', value: 'low' }, 'a step');
  assert.equal(p.chrome.effortRow(null), null);
}));

test('a model Codex does not list has the efforts Codex gives it, picked through the host', () => withPage((p) => {
  p.model.dataset.current = 'codex/custom-model';
  const given = CH.givenOption('high', null);
  const row = p.chrome.effortRow(given);
  assert.deepEqual(row.values.map((v) => v.name), ['Light', 'Medium', 'High', 'Extra High']);
  p.chrome.pickEffort('medium');
  assert.deepEqual(p.sent.pop(), { type: 'cxChromeEffortPick', value: 'medium' });
}));

test("Codex's speed control is in a row of its own under the efforts, with the speed in use", () => withPage((p) => {
  assert.equal(p.chrome.speedRow(), null, 'none without speeds');
  p.hear({ type: 'codexSpeeds', available: true, selected: null, tiers: [{ id: 'priority', name: 'Fast', description: '1.5x speed' }] });
  assert.ok(p.repainted() > 0, 'the popup drawn again as the speeds come');
  const row = p.chrome.speedRow();
  assert.ok(row.classList.contains('model-speed'));
  assert.equal(row.querySelector('.model-speed-words').textContent, 'Speed (Standard)');
  const control = row.querySelector('.cx-mp-speed');
  assert.ok(control, "Codex's control");
  control.click();
  assert.deepEqual(p.sent.pop(), { type: 'codexSpeed', tier: 'priority' });
  p.hear({ type: 'codexSpeeds', available: true, selected: 'priority', tiers: [{ id: 'priority', name: 'Fast', description: '1.5x speed' }] });
  assert.equal(p.chrome.speedRow().querySelector('.model-speed-words').textContent, 'Speed (Fast)');
}));

test('chat.js draws a Codex page\'s popup as every agent\'s: Model over the list, no filter, its keys, the efforts and speed from codex-chrome.js', () => {
  assert.match(PAGE_JS, /\n {2}const modelTitle = el\('div', 'model-menu-title', 'Model'\);\n {2}const titled = \(rows\) => \(modelFilter\.hidden \? \[modelTitle, \.\.\.rows\] : rows\);/,
    '"Model" over every page\'s list, heading the list where there is no box to filter it');
  assert.match(PAGE_JS, /if \(AGENT === 'Claude Code' \|\| AGENT === 'Codex'\) \{ modelFilter\.hidden = true; modelMenu\.tabIndex = -1; \}/, 'no filter, the menu takes the keys');
  assert.match(PAGE_JS, /modelList\.replaceChildren\(\.\.\.titled\(CH\.listRows\(\{ list: models\.list, current, error: models\.error \}\)\.map\(own\)\)\);/);
  assert.match(PAGE_JS, /const effortShown = \(\) => \{ const e = effortNow\(\); return CH \? CH\.effortRow\(e\) : e; \};/);
  assert.match(PAGE_JS, /const pickEffort = \(value\) => \(CH \? CH\.pickEffort\(value\) : api\.postMessage\(\{ type: 'setOption', id: 'effort', value \}\)\);/);
  assert.match(PAGE_JS, /const speed = CH \? CH\.speedRow\(\) : null;/);
  assert.match(PAGE_JS, /\} else if \(CH\) \{\n[^\n]*\n\s+CH\.pickRow\(\{ action: row\.dataset\.action \|\| '', modelId: row\.dataset\.modelId \|\| '', current: row\.classList\.contains\('current'\) \}\);/,
    "a row of Codex's list picked as on Codex's page");
  assert.match(PAGE_JS, /\n {4}\(MF \? keyHolder\(\) : modelFilter\.hidden \? modelMenu : modelFilter\)\.focus\(\);\n {2}\}/,
    'the menu takes the focus on a Codex page; another page\'s model button or filter box keeps it (model-menu-focus.js)');
  assert.match(PAGE_JS, /const MF = LOOK === 'panel' && window\.ModelMenuFocus \? window\.ModelMenuFocus : null;/, 'none of that on a Codex page');
  assert.doesNotMatch(PAGE_JS, /CH\.paintModels|CH\.paintEffort|CH\.modelsOpened|CX\.speedRows/, "no popup of Codex's own on a conversation's page");
  const own = read('media', 'codex-chrome.js');
  assert.doesNotMatch(own, /pickerShell\(menuEl|const shell = /, "codex-chrome.js builds Codex's two views for the home page alone");
});

test("the popup's style is the panel's on every page; Codex's slider and its box are the home page's alone", () => {
  assert.doesNotMatch(CSS, /body\[data-look="panel"\] (#modelMenu|\.model-effort)/, 'no page left out of the new look');
  assert.match(CSS, /\n#modelMenu \{\n {2}box-sizing: border-box;\n {2}width: min\(100%, 376px\);/);
  assert.match(CSS, /\n\.model-effort-steps \.effort-step\.current::after \{/);
  assert.doesNotMatch(CX_CSS, /#modelMenu/, "the conversation page's list is not Codex's box");
  assert.doesNotMatch(CX_CSS, /\n\.cx-effort-track \{|\n\.cx-effort-name \{|\n\.cx-effort-row \{/, "nor has it Codex's slider");
  assert.match(CX_CSS, /\n\.model-speed > \.cx-mp-speed \{\n {2}position: static;/, "Codex's speed control in its row");
  assert.match(CX_CSS, /\n\.cx-effort-persistent \{[^}]*width: 18px;[^}]*height: 18px;/, 'Persistent as high as the steps');
});
