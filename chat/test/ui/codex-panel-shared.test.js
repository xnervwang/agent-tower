// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation's page shares with the other agents' pages, drawn as the Claude Code panel draws it, and
 * the notifications Codex's own page shows:
 *   Jump to bottom      the same button on every agent's page (media/chat.js paintToBottom, media/chat.css): shown once
 *                       the log leaves its end, a dot and "Jump to bottom: new messages" while rows came in below; hidden
 *                       while what it stands on starts less than 100px under the log's top, as the panel hides its own
 *   notifications       the notes of a Codex page in the toasts' place of its prompts (media/codex-mcp-reauth.js), one
 *                       place for the page, the newest first, each at a level as Codex's page draws its toasts
 *   Extension settings  the "/" menu's Settings section on a Codex page, as on the panel (media/composer.js, index.js)
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { colour, resolve } = require('./palette');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const PAGE = chatText.script();
const CSS = chatText.style();
const REAUTH_CSS = read('media', 'codex-mcp-reauth.css');

/* The part of chat.js between `from` and `to`, which must both be there. */
function partOf(from, to) {
  const a = PAGE.indexOf(from);
  assert.ok(a >= 0, from);
  const b = PAGE.indexOf(to, a);
  assert.ok(b > a, to);
  return PAGE.slice(a, b);
}

/* ---- Jump to bottom ---- */

class ClassList {
  constructor() { this.set = new Set(); }
  toggle(c, on) { const want = on === undefined ? !this.set.has(c) : !!on; if (want) this.set.add(c); else this.set.delete(c); return want; }
  contains(c) { return this.set.has(c); }
  add(c) { this.set.add(c); }
}
/* The button's part of chat.js run on a page of `agent` whose log is `away` px from its end, in a page `height` px high
   whose log starts `logTop` px under its top, the button's sheet placing its foot `bottom` px over the page's foot. */
function jumpPage(agent, away, { height = 800, logTop = 40, bottom = 160 } = {}) {
  const button = { title: '', hidden: false, attrs: {}, children: [], classList: new ClassList(),
    setAttribute(k, v) { this.attrs[k] = String(v); }, appendChild(c) { this.children.push(c); }, addEventListener() {} };
  const log = { scrollHeight: 2000, clientHeight: 500, scrollTop: 1500 - away, getBoundingClientRect: () => ({ top: logTop }) };
  const atBottom = () => log.scrollHeight - log.scrollTop - log.clientHeight <= 1;
  const el = (tag, cls) => ({ tagName: tag, className: cls, children: [], appendChild(c) { this.children.push(c); } });
  const src = partOf("  const toBottom = $('toBottom');", '  if (toBottom) toBottom.addEventListener(');
  const make = new Function('$', 'AGENT', 'el', 'log', 'atBottom', 'window', 'getComputedStyle', `let stick = false;\n${src}\nreturn { paintToBottom, noteBelow };`);
  const page = { innerHeight: height };
  const style = (e) => (e === button ? { bottom: `${page.bottom}px` } : {});
  page.bottom = bottom;
  const part = make((id) => (id === 'toBottom' ? button : null), agent, el, log, atBottom, page, style);
  return { button, log, page, ...part };
}

for (const agent of ['Codex', 'Claude Code']) {
  test(`on a ${agent} page the jump button shows once the log leaves its end, with the panel's dot and name while rows came in below`, () => {
    const p = jumpPage(agent, 60);
    assert.deepEqual(p.button.children, [], 'the arrow alone, no dots of its own');
    p.paintToBottom();
    assert.equal(p.button.hidden, false, 'shown 60px from the end, as the panel shows it once its end is out of sight');
    assert.equal(p.button.classList.contains('has-new'), false);
    assert.equal(p.button.title, 'Jump to bottom');
    p.noteBelow();
    assert.equal(p.button.classList.contains('has-new'), true, 'a dot for rows that came in below');
    assert.equal(p.button.title, 'Jump to bottom: new messages');
    p.log.scrollTop = 1500;
    p.paintToBottom();
    assert.deepEqual([p.button.hidden, p.button.classList.contains('has-new'), p.button.title], [true, false, 'Jump to bottom'], 'gone at the end, and its mark with it');
  });
}

for (const agent of ['Codex', 'Claude Code', 'OpenCode']) {
  test(`on ${agent === 'OpenCode' ? 'an' : 'a'} ${agent} page the jump button is hidden while what it stands on starts less than 100px under the log's top, as the Claude Code panel's new look hides its own`, () => {
    /* A page 219px high whose log starts 31px down: the button's foot 116px over the page's foot (the bar 132px high,
       its 24px strip, 8px), so the box it stands 8px over starts 80px under the log's top. */
    const p = jumpPage(agent, 300, { height: 219, logTop: 31, bottom: 116 });
    p.paintToBottom();
    assert.equal(p.button.hidden, true, 'in a page this short it stands over the few lines the log shows, or over its header');
    p.noteBelow();
    assert.deepEqual([p.button.hidden, p.button.classList.contains('has-new')], [true, false], 'rows coming in below do not show it either');
    /* The window grown: the box 100px under the log's top, the least the panel shows its button over. */
    p.page.innerHeight = 239;
    p.paintToBottom();
    assert.deepEqual([p.button.hidden, p.button.classList.contains('has-new')], [false, true], 'shown at 100px, with its dot');
    p.page.innerHeight = 238.5;
    p.paintToBottom();
    assert.equal(p.button.hidden, true, 'and hidden half a pixel short of it');
    /* A request card held over the box lifts the button by its height (claude-card-gap.css): what it stands on is the card. */
    const held = jumpPage(agent, 300, { height: 359, logTop: 35, bottom: 116 + 240 });
    held.paintToBottom();
    assert.equal(held.button.hidden, true, 'over a card taller than the log\'s part of the page it is hidden, not drawn over the page\'s header');
    const tall = jumpPage(agent, 300, { height: 833, logTop: 35, bottom: 116 + 240 });
    tall.paintToBottom();
    assert.equal(tall.button.hidden, false, 'with room over the card it shows');
  });
}

test("the jump button's look is the panel's on every agent's page: 28px round, 8px over the message box, its dot ringed in the page's background", () => {
  assert.ok(!/CX_TO_BOTTOM|tb-dots?/.test(PAGE), 'chat.js gives no page a button of its own');
  const selectors = [...CSS.matchAll(/(^|\n)([^{}\n/][^{}]*)\{/g)].map((m) => m[2].trim());
  assert.deepEqual(selectors.filter((s) => s.includes('#toBottom') && /data-(?:agent|look)\b/.test(s)).sort(),
    ['body[data-agent="Antigravity"] #toBottom.has-new::after', 'body[data-agent="OpenCode"] #toBottom.has-new::after', 'body[data-look="codex"] #toBottom.has-new::after'],
    'no rule of one agent\'s page but the OpenCode page\'s blue dot, the Antigravity page\'s magenta one and the Codex page\'s green one');
  const only = (sel) => resolve((new RegExp(`\\n${sel.replace(/[[\]().#:"]/g, '\\$&')} \\{\\n\\s*background: ([^;]+);\\n\\}`).exec(CSS) || [])[1]);
  assert.equal(only('body[data-look="codex"] #toBottom.has-new::after'), colour('codex', 'icon'));
  assert.equal(only('body[data-agent="OpenCode"] #toBottom.has-new::after'), colour('opencode', 'icon'));
  assert.equal(only('body[data-agent="Antigravity"] #toBottom.has-new::after'), colour('antigravity', 'icon'));
  assert.ok(!selectors.some((s) => /\.tb-dot/.test(s)));
  const rule = (sel) => { const at = CSS.indexOf(`\n${sel} {\n`); assert.ok(at >= 0, sel); return CSS.slice(at, CSS.indexOf('\n}', at)); };
  const b = rule('body #toBottom');
  for (const decl of ['left: 50%;', 'bottom: calc(var(--float-h, var(--fade)) - var(--fade) + 8px);', 'width: 28px;', 'height: 28px;', 'transform: translateX(-50%);']) assert.ok(b.includes(decl), decl);
  const dot = rule('body #toBottom.has-new::after');
  for (const decl of ['width: 7px;', 'height: 7px;', 'top: -1px;', 'right: -1px;', 'box-shadow: 0 0 0 2px var(--page-bg);']) assert.ok(dot.includes(decl), decl);
  assert.equal(resolve((/\n\s*background: ([^;]+);/.exec(dot) || [])[1]), colour('claude-code', 'icon'), 'its dot in the icon\'s orange');
  /* Codex's own sheets; codex-chat.css is chat.css's rules for a Codex page alone, read above with chat.css. */
  for (const f of fs.readdirSync(path.join(ROOT, 'media')).filter((n) => /^codex-.*\.css$/.test(n) && !chatText.files('style').includes(n))) {
    assert.ok(!read('media', f).includes('#toBottom'), `${f} leaves it as it is`);
  }
});

/* ---- notifications ---- */

class Node {
  constructor(tag, cls, text, doc) {
    Object.assign(this, { tagName: String(tag).toUpperCase(), className: cls || '', children: [], parentNode: null, dataset: {}, hidden: false,
      attrs: {}, listeners: {}, ownText: text == null ? '' : String(text), title: '', type: '', tabIndex: 0, disabled: false, doc });
    const self = this;
    const has = (c) => self.className.split(/\s+/).includes(c);
    this.classList = { contains: has, add: (c) => { if (!has(c)) self.className = `${self.className} ${c}`.trim(); } };
  }
  get textContent() { return this.ownText + this.children.map((c) => c.textContent).join(''); }
  append(...n) { for (const c of n) { if (c.parentNode) c.remove(); c.parentNode = this; this.children.push(c); } }
  prepend(...n) { for (const c of n.reverse()) { if (c.parentNode) c.remove(); c.parentNode = this; this.children.unshift(c); } }
  replaceChildren(...n) { for (const c of this.children) c.parentNode = null; this.children = []; this.append(...n); }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((x) => x !== this); this.parentNode = null; }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  fire(t, e = {}) { for (const fn of this.listeners[t] || []) fn({ preventDefault() {}, ...e }); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k]; }
  focus() { this.doc.activeElement = this; }
  click() { for (const fn of this.listeners.click || []) fn({}); }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n.tagName === 'BODY'; }
  all(test, out = []) { if (test(this)) out.push(this); for (const c of this.children) c.all(test, out); return out; }
  querySelector(sel) { assert.equal(sel, 'button'); return this.all((n) => n !== this && n.tagName === 'BUTTON')[0] || null; }
}
/* A Codex page with what its notes go through: chat.js's showNote, run with media/codex-mcp-reauth.js loaded. */
function notesPage() {
  const doc = { activeElement: null, listeners: {}, createTextNode: (t) => new Node('#text', '', t) };
  doc.body = new Node('body', '', '', doc);
  doc.addEventListener = (t, fn) => { (doc.listeners[t] = doc.listeners[t] || []).push(fn); };
  doc.key = (e) => { for (const fn of doc.listeners.keydown || []) fn({ preventDefault() {}, ...e }); };
  const later = [];
  const el = (tag, cls, text) => new Node(tag, cls, text, doc);
  const icon = (name) => new Node('i', `codicon codicon-${name}`, '', doc);
  const reauth = require('../../media/codex-mcp-reauth.js');
  /* As the page loads it: every part that asks for the toasts' place gets the page's one. */
  const page = { CodexMcpReauth: { ...reauth, notify: (deps, text, level) => reauth.notify({ ...deps, document: doc, setTimeout: (fn, ms) => later.push([fn, ms]) }, text, level) } };
  const src = partOf('  function showNote(text', '\n  }\n') + '\n  }\n';
  const noteEl = { textContent: '', hidden: true };
  const showNote = new Function('AGENT', 'window', 'el', 'icon', 'noteEl', `let noteTimer = null;\n${src}\nreturn showNote;`)('Codex', page, el, icon, noteEl);
  const stacks = () => doc.body.all((n) => n.className === 'cx-toasts');
  const toasts = () => stacks()[0].children.map((n) => [n.className.replace(/^cx-toast\s*/, ''), n.textContent, n.hidden]);
  const prompts = reauth.create({ api: { postMessage() {} }, el, icon, document: doc, setTimeout: (fn, ms) => later.push([fn, ms]) });
  return { doc, later, showNote, stacks, toasts, prompts, noteEl, reauth };
}

test("a Codex page's notes are its toasts: one place at the top for the page and its prompts, the newest first, each at its level", () => {
  const p = notesPage();
  p.showNote('Your message wasn’t sent. It’s back in the message box.');
  p.showNote('Compact is disabled while a chat is in progress');
  p.showNote('Copied working directory');
  assert.deepEqual(p.toasts().map((t) => t.slice(0, 2)), [['success', 'Copied working directory'], ['danger', 'Compact is disabled while a chat is in progress'],
    ['info', 'Your message wasn’t sent. It’s back in the message box.']], 'as Codex\'s page gives these words their levels, the newest on top');
  assert.equal(p.noteEl.hidden, true, 'not the line over the box the other pages use');
  const [ok, red, plain] = p.stacks()[0].children;
  assert.deepEqual([ok, red, plain].map((t) => t.all((n) => /codicon-/.test(n.className)).map((n) => n.className.split('codicon-')[1])), [['pass', 'close'], ['info', 'close'], ['info', 'close']]);
  assert.deepEqual([ok, red, plain].map((t) => t.getAttribute('role')), ['status', 'alert', 'status']);
  p.prompts.onMessage({ type: 'codexMcpReauth', servers: ['docs'] });
  assert.equal(p.stacks().length, 1, 'the prompts are in the same place');
  assert.deepEqual(p.toasts().map((t) => [t[0], t[2]]), [['warning', false], ['success', false], ['danger', false], ['info', true]], 'three show; the oldest waits under them');
  p.stacks()[0].children[0].all((n) => /cx-toast-x/.test(n.className))[0].click();
  assert.deepEqual(p.toasts().map((t) => [t[0], t[2]]), [['success', false], ['danger', false], ['info', false]], 'and shows once one over it goes');
  const s = p.stacks()[0];
  assert.deepEqual([s.tagName, s.getAttribute('role'), s.getAttribute('aria-label')], ['SECTION', 'region', 'Notifications alt+T']);
  p.doc.key({ altKey: true, code: 'KeyT', key: '†' });
  assert.equal(p.doc.activeElement, s.children[0].all((n) => n.tagName === 'BUTTON')[0], 'Alt+T puts the focus in them');
});

test('a note stays five seconds whatever its level; the pointer on the toasts holds all but a green one', () => {
  const p = notesPage();
  p.showNote('Failed to save goal objective');
  p.showNote('Copied conversation as Markdown');
  assert.deepEqual(p.later.map((t) => t[1]), [5000, 5000]);
  const s = p.stacks()[0];
  s.fire('mouseenter');
  for (const [fn] of p.later.splice(0)) fn();
  assert.deepEqual(p.toasts().map((t) => t[0]), ['danger'], 'the green one goes, the red one waits');
  s.fire('mouseleave');
  p.later.pop()[0]();
  assert.deepEqual(p.stacks()[0].children, []);
  p.showNote('Nothing is running in the background in this session.', 'warning');
  assert.deepEqual(p.toasts().map((t) => t[0]), ['warning'], 'a level given is the one shown');
});

test("the toasts' look is Codex's alone: a neutral note on the widget's surface, the warning colour only for a warning", () => {
  const selectors = [...CSS.matchAll(/(^|\n)([^{}\n/][^{}]*)\{/g)].map((m) => m[2].trim());
  assert.deepEqual(selectors.filter((s) => /\.cx-toast/.test(s)), [], 'no second set of rules in chat.css');
  const rule = (sel) => { const at = REAUTH_CSS.indexOf(`\n${sel} {`); assert.ok(at >= 0, sel); return REAUTH_CSS.slice(at, REAUTH_CSS.indexOf('}', at)); };
  assert.doesNotMatch(rule('.cx-toast'), /charts-orange/);
  assert.match(rule('.cx-toast'), /background: var\(--vscode-editorWidget-background/);
  assert.match(rule('.cx-toast.warning'), /--cx-toast-base: var\(--vscode-charts-orange/);
  assert.match(REAUTH_CSS, /\n\.cx-toast\[hidden\] \{ display: none; \}/);
  assert.ok(!/function toast\(|TOASTS_MAX|TOAST_MS/.test(PAGE), 'chat.js keeps no toasts of its own');
});

/* ---- Extension settings ---- */

const C = require('../../media/composer.js');
const CH = require('../../media/codex-chrome.js');
const how = { agentName: 'Codex', titleOf: CH.slashTitle };
const AGENT_CMDS = [{ name: 'compact', description: 'Summarize the conversation to free context' }];
/* The page's commands as the host lists them for a Codex conversation. */
const PAGE_CMDS = [{ name: 'new', description: 'Start a blank chat in the same workspace', icon: 'add' },
  { name: 'history', description: 'Open another conversation of this folder', icon: 'history' },
  { name: 'goal', description: 'Set a goal to keep pursuing', icon: 'target', args: true },
  { name: 'mcp', description: 'Show MCP server status', icon: 'server' },
  { name: 'instructions', description: "Open this folder's AGENTS.md, made empty if there is none", icon: 'book' },
  { name: 'extension-settings', description: "Open Agent Tower's settings", icon: 'gear' },
  { name: 'docs', description: "Open Agent Tower's help", icon: 'question' }];
const shown = (q) => C.slashItems(AGENT_CMDS, PAGE_CMDS, q, how).map((c) => `${c.section}:${c.action ? c.label : c.name}`);

test("a Codex page's \"/\" menu has the panel's Settings section with Extension settings, found by General config too", () => {
  assert.ok(shown('').includes('Settings:Extension settings'), shown('').join(', '));
  assert.equal(shown('general')[0], 'Settings:Extension settings');
  assert.equal(shown('ext')[0], 'Settings:Extension settings');
  const row = (agentName) => C.slashItems(AGENT_CMDS, PAGE_CMDS, 'general', { ...how, agentName }).find((c) => c.label === 'Extension settings');
  const fields = (c) => [c.name, c.action, c.section, c.label, c.description, c.page];
  assert.deepEqual(fields(row('Codex')), ['extension-settings', 'general-config', 'Settings', 'Extension settings', "Open Agent Tower's settings", true], 'the panel\'s row, which runs the page command');
  assert.equal(row('Codex').note, undefined, 'nothing beside it on a Codex page');
  const claudeRow = C.slashItems(AGENT_CMDS, PAGE_CMDS, 'general', { ...how, agentName: 'Claude Code' }).find((c) => c.action === 'general-config');
  assert.deepEqual([claudeRow.label, claudeRow.note], ['Extension settings', undefined], 'a Claude Code page names it as Claude Code\'s panel shows it');
});

test('the host lists /extension-settings for every agent\'s conversation', () => {
  const INDEX = read('index.js');
  const list = INDEX.slice(INDEX.indexOf('pageCommands: () => {'), INDEX.indexOf('runPageCommand: (name, text) => {'));
  const line = list.split('\n').find((l) => l.includes("name: 'extension-settings'"));
  assert.ok(line, 'listed');
  assert.match(line, /^\s*list\.push\(\{ name: 'extension-settings'/, 'with no condition on the agent');
});
