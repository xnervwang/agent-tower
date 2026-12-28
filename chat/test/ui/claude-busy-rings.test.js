// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code page's dialogs mark as working while a change they asked for is in progress. Claude Code 2.1.352's
 * new look draws a turning ring before each such mark (data-working, media/claude-look.css). The marks are the button
 * that names its action while it runs (Saving…, Adding…, Removing…, Deleting…, Installing…, a server's Reconnecting…),
 * the label of a switch being changed, instead of Saving… after it, and an option's check mark while that option is
 * being picked, instead of a turning icon. Permission rules' two buttons keep the width of their words at rest
 * (data-at-rest), the row marked busy (data-busy). The Slash commands dialog shows Loading skills… as its foot
 * (data-foot).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const X = require('../../media/claude-extras.js');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const read = (f) => fs.readFileSync(path.join(MEDIA, f), 'utf8');

/* ---------- a document just large enough for the dialogs ---------- */

function makeDocument() {
  const docListeners = { capture: {}, bubble: {} };
  class Node {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase();
      this.childNodes = [];
      this.parentNode = null;
      this.attrs = {};
      this.dataset = {};
      this.listeners = {};
      this.className = '';
      this.hidden = false;
      this.title = '';
      this.disabled = false;
      this.value = '';
      this.style = {};
      this._text = '';
      const self = this;
      this.classList = {
        contains: (c) => self.className.split(/\s+/).includes(c),
        add: (c) => { if (!self.classList.contains(c)) self.className = `${self.className} ${c}`.trim(); },
        remove: (c) => { self.className = self.className.split(/\s+/).filter((x) => x && x !== c).join(' '); },
        toggle: (c, on) => { const want = on === undefined ? !self.classList.contains(c) : !!on; if (want) self.classList.add(c); else self.classList.remove(c); return want; },
      };
    }
    get children() { return this.childNodes.filter((c) => c.tagName !== '#TEXT'); }
    get textContent() { return this.tagName === '#TEXT' ? this._text : this._text + this.childNodes.map((c) => c.textContent).join(''); }
    set textContent(v) { this.childNodes = []; this._text = String(v); }
    append(...nodes) { for (const n of nodes) { const c = typeof n === 'string' ? doc.createTextNode(n) : n; if (c.parentNode) c.remove(); c.parentNode = this; this.childNodes.push(c); } }
    appendChild(n) { this.append(n); return n; }
    insertBefore(n, ref) { if (n.parentNode) n.remove(); const i = this.childNodes.indexOf(ref); n.parentNode = this; this.childNodes.splice(i < 0 ? this.childNodes.length : i, 0, n); return n; }
    after(...nodes) { const p = this.parentNode; let i = p.childNodes.indexOf(this) + 1; for (const n of nodes) { if (n.parentNode) n.remove(); n.parentNode = p; p.childNodes.splice(i++, 0, n); } }
    remove() { if (!this.parentNode) return; const p = this.parentNode; p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; }
    replaceChildren(...nodes) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this._text = ''; this.append(...nodes); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    removeAttribute(k) { delete this.attrs[k]; }
    addEventListener(k, fn) { (this.listeners[k] = this.listeners[k] || []).push(fn); }
    removeEventListener() {}
    focus() { doc.activeElement = this; }
    setSelectionRange() {}
    contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
    all(t, out = []) { for (const c of this.childNodes) { if (t(c)) out.push(c); c.all(t, out); } return out; }
    matcher(sel) { return sel.startsWith('.') ? (n) => n.classList && n.classList.contains(sel.slice(1)) : (n) => n.tagName === sel.toUpperCase(); }
    querySelectorAll(sel) { return this.all(this.matcher(sel)); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    fire(type, extra = {}) {
      const ev = Object.assign({ type, target: this, stopped: false, defaultPrevented: false, stopPropagation() { this.stopped = true; }, preventDefault() { this.defaultPrevented = true; } }, extra);
      for (const fn of docListeners.capture[type] || []) fn(ev);
      for (let n = this; n && !ev.stopped; n = n.parentNode) for (const fn of n.listeners[type] || []) fn(ev);
      if (!ev.stopped) for (const fn of docListeners.bubble[type] || []) fn(ev);
      return ev;
    }
  }
  const doc = {
    createElement: (t) => new Node(t),
    createElementNS: (ns, t) => new Node(t),
    createTextNode: (t) => { const n = new Node('#text'); n._text = String(t); return n; },
    addEventListener: (k, fn, capture) => { const m = capture ? docListeners.capture : docListeners.bubble; (m[k] = m[k] || []).push(fn); },
    removeEventListener: (k, fn, capture) => { const m = capture ? docListeners.capture : docListeners.bubble; m[k] = (m[k] || []).filter((x) => x !== fn); },
    activeElement: null,
  };
  doc.body = new Node('body');
  return doc;
}

function page() {
  const doc = makeDocument();
  global.document = doc;
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => el('i', `codicon codicon-${name}`);
  const tools = el('div');
  const spacer = el('span', 'spacer');
  tools.append(spacer);
  const dock = el('div');
  const form = el('form');
  dock.append(form);
  doc.body.append(dock);
  doc.body.dataset.cwd = '/w';
  const posted = [];
  const cl = X.create({ api: { postMessage: (x) => posted.push(x) }, el, icon, tools, spacer, dock, form, input: el('textarea'), modelBtn: el('button'), now: () => Date.now(),
    mode: () => 'default', openLink: () => {}, notice: () => {} });
  return { doc, cl, posted };
}
/* The part with a dialog open and filled: what it posted for each change, and the host's answer to the latest. */
function openWith(kind, data) {
  const p = page();
  p.cl.onMessage({ type: 'claudeOpenDialog', kind });
  p.cl.onMessage({ type: 'claudeDialog', kind, seq: 1, state: 'ready', data });
  const box = () => p.doc.body.querySelector('.cl-dialog-box');
  const ops = () => p.posted.filter((m) => m.type === 'claudeOp');
  const answer = (fields) => { const last = ops().slice(-1)[0]; p.cl.onMessage({ type: 'claudeOpDone', seq: last.seq, kind: last.kind, ...fields }); };
  return { ...p, box, ops, answer };
}
const settle = () => new Promise((r) => setImmediate(r));
const by = (root, cls) => root.querySelector(`.${cls}`);
const isWorking = (n) => !!n && n.getAttribute('data-working') === '';
const ringed = (root) => root.all((n) => isWorking(n)).map((n) => n.textContent || `<${n.className}>`);

const SANDBOX = {
  supported: true, enabled: false, enabledInSettings: false, mode: 'disabled', noSandboxAllowed: true, autoAllowAvailable: true, unsandboxedFallback: false,
  excludedCommands: ['npm run test:*'], dependencies: { errors: [], warnings: [] },
  restrictions: { denyRead: ['~/.ssh'], allowRead: [], allowWrite: [], denyWrite: [], allowedDomains: [], deniedDomains: [], networkManaged: false, unixSockets: [], ignoredGlobPatterns: [], ignoredUnixSockets: [] },
  edits: { modes: [{ value: 'auto-allow', label: 'Sandbox commands, with auto-allow', description: 'A' }, { value: 'regular', label: 'Sandbox commands, with regular permissions', description: 'R' },
    { value: 'disabled', label: 'No sandbox', description: 'Commands run outside the sandbox' }], current: 'disabled', reason: '', notice: '',
  locked: { mode: '', allowUnsandboxedCommands: '', excludeCommand: '' } },
};
const RULES = { canEdit: true, originalCwd: '/w', workspaceDirectories: [], errors: [],
  rules: [{ behavior: 'allow', source: 'userSettings', sourceLabel: 'user settings', rule: 'WebFetch', description: { prefix: 'Fetch any ', emphasis: 'web page' }, editability: 'persistent', readOnly: '', removable: true }],
  offInAutoMode: [] };
const NOW = Date.UTC(2026, 11, 14);
const MEMORY = { files: [{ kind: 'project', path: '/w/CLAUDE.md', label: 'CLAUDE.md', description: 'Project', exists: false, shownDescription: 'Create ./CLAUDE.md' }],
  folders: [], memories: [{ name: 'style', path: '/m/style.md', description: 'How to write', type: 'feedback', modifiedMs: NOW, deletable: true }],
  autoMemory: { enabled: true, toggleable: true, status: 'on', folderState: 'used' }, autoDream: { shown: false }, chatMemory: null };
const HOOKS = { canEdit: true, notices: [], policy: {}, errors: [],
  events: [{ name: 'PreToolUse', summary: 'Before a tool runs', supportsMatcher: true, hookCount: 1 }],
  eventCatalog: [{ name: 'PreToolUse', summary: 'Before a tool runs', supportsMatcher: true }],
  hooks: [{ event: 'PreToolUse', matcher: 'Bash', source: 'localSettings', sourceBadge: 'Local', sourceLabel: 'Local settings (.claude/settings.local.json)', type: 'command', displayText: 'echo hi', commandText: 'echo hi',
    contentLabel: 'Command', editable: { matcher: 'Bash', config: { type: 'command', command: 'echo hi' } }, editableHere: true, readOnly: '' }] };
const PLUGINS = { installed: [{ id: 'wp@cc', name: 'wp', marketplace: 'cc', version: '1.0.0', scope: 'user', enabled: true }],
  available: [{ id: 'sp@dir', name: 'superpowers', description: 'Skills library', marketplace: 'dir', installCount: 1234 }], marketplaces: [{ name: 'cc', source: 'directory', path: '/m' }] };

/* ---------- buttons ---------- */

test('Permission rules\' Add rule and Remove rule show Adding… and Removing… after the ring, keep their resting width, and mark the row busy', async () => {
  const p = openWith('permissions', RULES);
  p.box().querySelectorAll('.cl-rule-add').find((b) => b.getAttribute('aria-label') === 'Add rule to Allow').fire('click');
  const input = by(p.box(), 'cl-rule-input');
  input.value = 'Bash(git *)';
  input.fire('input');
  const buttons = () => by(p.box(), 'cl-rule-buttons');
  assert.equal(buttons().getAttribute('data-busy'), null, 'not busy at rest');
  assert.deepEqual(ringed(p.box()), [], 'nothing marked at rest');
  buttons().querySelectorAll('button')[0].fire('click');
  const add = buttons().querySelectorAll('button')[0];
  assert.equal(add.textContent, 'Adding…');
  const rest = add.children[0];
  assert.ok(!!rest && rest.getAttribute('data-at-rest') === 'Add rule' && rest.children.length === 1 && isWorking(rest.children[0]) && rest.children[0].textContent === 'Adding…',
    'Adding… after the ring, as wide as Add rule was');
  assert.equal(buttons().getAttribute('data-busy'), '', 'the row of buttons is busy');
  p.answer({ ok: true, data: { ...RULES, rules: [...RULES.rules, { ...RULES.rules[0], rule: 'Bash(git *)', description: null }] } });
  await settle();
  assert.deepEqual(ringed(p.box()), [], 'once it is done nothing is marked');
  p.box().querySelectorAll('.cl-rule-remove')[0].fire('click');
  assert.equal(buttons().querySelectorAll('button')[0].textContent, 'Remove rule');
  assert.equal(buttons().getAttribute('data-busy'), null);
  buttons().querySelectorAll('button')[0].fire('click');
  const rm = buttons().querySelectorAll('button')[0];
  assert.ok(rm.children[0] && rm.children[0].getAttribute('data-at-rest') === 'Remove rule' && isWorking(rm.children[0].children[0]) && rm.textContent === 'Removing…', 'Removing…, as wide as Remove rule');
  assert.equal(buttons().getAttribute('data-busy'), '');
});

test('in Sandbox, the mode being picked has the ring in place of its check mark, and so do the fallback\'s label while it changes and Exclude while it saves', async () => {
  const p = openWith('sandbox', SANDBOX);
  const option = (v) => p.box().querySelectorAll('.cl-option').find((o) => o.dataset.option === v);
  option('regular').fire('click');
  const mark = by(option('regular'), 'cl-option-mark');
  assert.ok(isWorking(mark) && mark.childNodes.length === 0, 'the ring in the place of the check mark, with no turning icon');
  assert.equal(by(option('regular'), 'codicon-loading'), null);
  assert.equal(isWorking(by(option('disabled'), 'cl-option-mark')), false, 'the current mode keeps its check mark');
  p.answer({ ok: true, data: { ...SANDBOX, mode: 'regular', edits: { ...SANDBOX.edits, current: 'regular' } } });
  await settle();
  assert.deepEqual(ringed(p.box()), []);
  by(p.box(), 'cl-switch').fire('click');
  assert.ok(isWorking(by(p.box(), 'cl-switch-label')), 'the fallback\'s label while it is changed');
  p.answer({ ok: true, data: { ...SANDBOX, unsandboxedFallback: true } });
  await settle();
  assert.deepEqual(ringed(p.box()), []);
  const input = by(p.box(), 'cl-input');
  input.value = 'make build:*';
  input.fire('input');
  by(p.box(), 'cl-add-row').fire('submit', { preventDefault() {} });
  const exclude = by(p.box(), 'cl-add-row').querySelectorAll('button')[0];
  assert.ok(isWorking(exclude) && exclude.textContent === 'Exclude' && exclude.disabled, 'Exclude keeps its label and gets the ring while it saves');
});

test('in Memory, a switch being changed gets the ring on its label instead of Saving… after it; a memory\'s Save and Delete memory show Saving… and Deleting… after the ring', async () => {
  const p = openWith('memory', MEMORY);
  const toggle = () => p.box().querySelectorAll('.cl-memory-row').find((r) => r.classList.contains('toggle'));
  by(toggle(), 'cl-switch').fire('click');
  assert.ok(isWorking(by(toggle(), 'cl-memory-label')), 'the switch\'s label while it is saved');
  assert.equal(by(toggle(), 'cl-plugin-busy'), null, 'no words Saving… after it');
  assert.equal(by(toggle(), 'cl-memory-label').textContent, 'Auto-memory');
  p.answer({ ok: true, data: { ...MEMORY, autoMemory: { ...MEMORY.autoMemory, enabled: false, status: 'off' } } });
  await settle();
  assert.deepEqual(ringed(p.box()), []);
  p.box().querySelectorAll('.cl-memory-row').find((b) => b.textContent.startsWith('style')).fire('click');
  p.answer({ ok: true, data: { content: 'one\n', version: 'v1', editable: true } });
  await settle();
  by(p.box(), 'cl-memory-actions').querySelectorAll('button')[0].fire('click');
  const area = by(p.box(), 'cl-memory-text');
  area.value = 'one\ntwo\n';
  area.fire('input');
  by(p.box(), 'cl-memory-save').fire('click');
  assert.ok(isWorking(by(p.box(), 'cl-memory-save')) && by(p.box(), 'cl-memory-save').textContent === 'Saving…', 'Save shows Saving…');
  p.answer({ ok: true, data: { content: 'one\ntwo\n', version: 'v2' } });
  await settle();
  by(p.box(), 'cl-memory-actions').querySelectorAll('button').find((b) => b.textContent === 'Delete').fire('click');
  by(p.box(), 'cl-confirm-row').querySelectorAll('button')[0].fire('click');
  const yes = by(p.box(), 'cl-confirm-row').querySelectorAll('button')[0];
  assert.ok(isWorking(yes) && yes.textContent === 'Deleting…', 'Delete memory shows Deleting…');
  assert.deepEqual(ringed(p.box()), ['Deleting…'], 'and nothing else is marked');
});

test('Hooks\' Save hook says Saving… after the ring and cannot be pressed again, and Remove hook says Removing…', async () => {
  const p = openWith('hooks', HOOKS);
  p.box().querySelectorAll('.cl-hook-row')[0].fire('click');
  const command = p.box().querySelectorAll('textarea').find((i) => i.id === 'cl-hook-field-command');
  command.value = 'echo bye';
  command.fire('input');
  by(p.box(), 'cl-memory-actions').querySelectorAll('button')[0].fire('click');
  const save = by(p.box(), 'cl-memory-actions').querySelectorAll('button')[0];
  assert.ok(isWorking(save) && save.textContent === 'Saving…' && save.disabled === true, 'Saving… after the ring, the button off while it saves, as the panel\'s');
  p.answer({ ok: false, error: { message: 'boom', code: 'failed' } });
  await settle();
  assert.equal(by(p.box(), 'cl-memory-actions').querySelectorAll('button')[0].disabled, false, 'on again once it is done');
  by(p.box(), 'cl-memory-actions').querySelectorAll('button').find((b) => b.textContent === 'Remove').fire('click');
  by(p.box(), 'cl-confirm-row').querySelectorAll('button')[0].fire('click');
  const yes = by(p.box(), 'cl-confirm-row').querySelectorAll('button')[0];
  assert.ok(isWorking(yes) && yes.textContent === 'Removing…', 'and Remove hook shows Removing…');
});

test('a plugin shows Installing… after the ring while it installs, and its install count is hidden until it is done', async () => {
  const p = openWith('plugins', PLUGINS);
  const row = () => p.box().querySelectorAll('.cl-plugin').find((li) => li.dataset.availableId === 'sp@dir');
  assert.equal(by(row(), 'cl-plugin-installs').textContent, '1.2k installs');
  by(row(), 'cl-action').fire('click');
  row().querySelectorAll('.cl-option')[0].fire('click');
  const b = by(row(), 'cl-action');
  assert.ok(isWorking(b) && b.textContent === 'Installing…', 'Installing… after the ring');
  assert.equal(by(row(), 'cl-plugin-installs'), null, 'the install count is hidden while it installs, as in the panel');
});

test('the other busy buttons and marks of these dialogs, and the agent map\'s Stopping…, get the ring in the same places as in the panel', () => {
  const extras = read('claude-extras.js');
  const chrome = read('claude-chrome.js');
  const slash = read('claude-slash-dialog.js');
  const chat = chatText.script();
  assert.match(extras, /const b = button\(`cl-action\$\{a\.primary \? ' primary' : ''\}\$\{a\.removes \? ' removes' : ''\}`, mine \? a\.busyLabel : a\.label, \(\) => mcpDo\(v, s, a\.action\)\);\n\s*if \(mine\) working\(b\);/, 'an MCP server\'s button while it does its action');
  assert.match(extras, /const yes = button\('cl-action removes', removing \? 'Removing…' : 'Remove server', \(\) => mcpDo\(v, s, 'remove'\)\);\n\s*if \(removing\) working\(yes\);/, 'MCP\'s Remove server');
  assert.match(extras, /const go = button\('cl-action primary', f\.busy \? 'Adding…' : 'Add server', \(\) => mcpSubmit\(f\)\);\n\s*if \(f\.busy\) working\(go\);/, 'Add server');
  assert.match(extras, /const save = button\('cl-action primary', o\.saving \? 'Saving…' : 'Save configuration', \(\) => \{ if \(!missing\(\)\) saveOptions\(o\); \}\);\n\s*if \(o\.saving\) working\(save\);/, 'a plugin\'s Save configuration');
  assert.match(extras, /const add = button\('cl-action', p\.adding \? 'Adding…' : 'Add', \(\) => addMarket\(\)\);\n\s*if \(p\.adding\) working\(add\);/, 'a marketplace\'s Add');
  assert.match(extras, /const go = button\('cl-action primary', !last \? 'Next' : st\.state === 'exists' \? 'Replace' : saving \? 'Saving…' : 'Save', next\);\n\s*if \(saving\) working\(go\);/, 'the output style form\'s Save');
  assert.match(chrome, /const label = el\('span', 'cl-switch-label', WORDS\.enabledByDefault\);\n\s*if \(dialog\.busy === 'setting'\) label\.setAttribute\('data-working', ''\);/, 'Claude in Chrome\'s Enabled by default while it is changed');
  assert.match(chrome, /else if \(dialog\.selecting === b\.deviceId\) mark\.setAttribute\('data-working', ''\);/, 'the browser being picked, the ring in the place of its check mark');
  assert.doesNotMatch(chrome, /mark\.append\(icon\('loading'\)\)/, 'no turning icon there');
  assert.match(slash, /if \(busy\) working\(b\);/, 'a skill\'s state while it is saved');
  assert.match(chat, /if \(b\.dataset\.busy\) \{ b\.textContent = b\.dataset\.busy; b\.setAttribute\('data-working', ''\); \}/, 'a Stop agent button redrawn while its agent stops');
  assert.match(chat, /if \(stop\.dataset\.busy\) stop\.setAttribute\('data-working', ''\);\n\s*if \(stop\.dataset\.busy\) stop\.textContent = stop\.dataset\.busy;/, 'a Stop button that was pressed');
  assert.match(chat, /if \(stopping\.has\(e\.key\)\) \{ stop\.textContent = 'Stopping…'; stop\.setAttribute\('data-working', ''\); \}/, 'a background task\'s Stop while it stops');
});

test('the Slash commands dialog shows Loading skills… as its foot and keeps that line while the list above it redraws; a skill\'s state being saved has the ring', () => {
  const SD = require('../../media/claude-slash-dialog.js');
  const doc = makeDocument();
  global.document = doc;
  const heard = [];
  global.window = { addEventListener: (k, fn) => { if (k === 'message') heard.push(fn); }, innerWidth: 800, innerHeight: 600 };
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const posted = [];
  const d = SD.create({ el, icon: (name) => el('i', `codicon codicon-${name}`), post: (m) => posted.push(m), commands: () => [{ name: 'compact', description: 'Free up context' }], pick: () => {} });
  try {
    d.open();
    const box = () => doc.body.querySelector('.cl-dialog-box');
    const foot = () => box().querySelectorAll('.cl-help').find((n) => n.textContent === 'Loading skills…') || null;
    const first = foot();
    assert.ok(!!first && isWorking(first) && first.getAttribute('data-foot') === '', 'Loading skills… after the ring, the dialog\'s foot');
    const filter = box().querySelector('.cl-search');
    filter.value = 'c';
    filter.fire('input');
    assert.equal(foot(), first, 'redrawn as words are typed, the dialog keeps the same foot line and does not add it again');
    assert.equal(box().querySelector('.cl-dialog-content').childNodes.slice(-1)[0], first, 'still at the foot');
    filter.value = '';
    filter.fire('input');
    const ask = posted.find((m) => m.type === 'claudeDialog' && m.kind === 'skills');
    for (const fn of heard) fn({ data: { type: 'claudeDialog', kind: 'skills', seq: ask.seq, state: 'ready', data: { skills: [{ name: 'review', displayName: 'review', description: 'Review', source: 'project', tokens: 80, state: 'on', advertised: true }] } } });
    assert.equal(foot(), null, 'gone once the skills arrive');
    const state = () => box().querySelectorAll('.cl-skill-state').find((n) => n.tagName === 'BUTTON');
    state().fire('click');
    box().querySelectorAll('.cl-menu-item')[3].fire('click');
    assert.ok(isWorking(state()) && state().textContent === 'Saving…' && state().disabled, 'a skill\'s state shows Saving…');
  } finally { delete global.window; }
});

test('made with skills: false, for a page whose agent has no Claude Code skills, the Slash commands dialog lists the commands alone and asks the host for nothing', () => {
  const SD = require('../../media/claude-slash-dialog.js');
  const doc = makeDocument();
  global.document = doc;
  const heard = [];
  global.window = { addEventListener: (k, fn) => { if (k === 'message') heard.push(fn); }, innerWidth: 800, innerHeight: 600 };
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const posted = [];
  const d = SD.create({ el, icon: (name) => el('i', `codicon codicon-${name}`), post: (m) => posted.push(m),
    commands: () => [{ name: 'review', description: 'Review changes' }, { name: 'compact', description: 'Compact the session' }], pick: () => {}, skills: false });
  try {
    d.open();
    const box = () => doc.body.querySelector('.cl-dialog-box');
    const names = () => box().querySelectorAll('.cl-skill-name').map((n) => n.textContent);
    assert.deepEqual(names(), ['/compact', '/review'], 'the commands, by name');
    assert.equal(box().querySelectorAll('.cl-help').filter((n) => n.textContent === 'Loading skills…').length, 0, 'no Loading skills…');
    assert.deepEqual(posted, [], 'nothing asked of the host');
    d.close();
    d.open({ skillsFirst: true });
    assert.deepEqual(posted, [], 'opened as /skills opens it, nothing asked either');
    assert.equal(box().querySelectorAll('.cl-slash-heading').length, 0, 'and no Skills heading');
    for (const fn of heard) fn({ data: { type: 'claudeDialog', kind: 'skills', seq: SD.SEQ_FROM + 2, state: 'ready', data: { skills: [{ name: 'deploy', displayName: 'deploy', description: 'Deploy', source: 'project', tokens: 80, state: 'on', advertised: true }] } } });
    assert.deepEqual(names(), ['/compact', '/review'], 'skills sent to it all the same are not listed');
  } finally { delete global.window; }
});

/* ---------- the height a dialog keeps ---------- */

test('once a dialog has been drawn with nothing loading, it keeps that height when it loads again', () => {
  const R = [];
  const M = [];
  class RO { constructor(fn) { this.fn = fn; this.seen = []; R.push(this); } observe(n) { this.seen.push(n); } unobserve(n) { this.seen = this.seen.filter((x) => x !== n); } disconnect() { this.seen = []; } }
  class MO { constructor(fn) { this.fn = fn; M.push(this); } observe(n, o) { this.on = [n, o]; } disconnect() {} }
  const box = (loading) => {
    const b = { nodeType: 1, attrs: { 'aria-modal': 'true' }, props: {}, loading, isConnected: true,
      getAttribute: (k) => (k in b.attrs ? b.attrs[k] : null), setAttribute: (k, v) => { b.attrs[k] = String(v); },
      querySelector: (sel) => (sel === X.LOADING_LINE && b.loading ? {} : null), style: { setProperty: (k, v) => { b.props[k] = v; } } };
    return b;
  };
  const cover = (b) => ({ nodeType: 1, matches: (s) => s === '.cl-cover', children: [b] });
  const first = box(false);
  const body = { children: [cover(first)] };
  const win = { ResizeObserver: RO, MutationObserver: MO, getComputedStyle: (n) => ({ height: n.loading ? '40px' : '312.5px' }) };
  const s = X.settleDialogs({ body }, win);
  assert.ok(s && R.length === 1 && M.length === 1);
  assert.deepEqual(M[0].on, [body, { childList: true }], 'it watches the page body for dialogs added over it');
  assert.deepEqual(R[0].seen, [first], 'a dialog already open is watched');
  const later = box(true);
  M[0].fn([{ addedNodes: [cover(later), { nodeType: 3 }], removedNodes: [] }]);
  assert.deepEqual(R[0].seen, [first, later], 'and one opened later');
  R[0].fn([{ target: first }, { target: later }]);
  assert.deepEqual([first.props, first.attrs['data-settled']], [{ '--cl-settled-height': '312.5px' }, ''], 'with nothing loading, its height is kept and it is settled');
  assert.deepEqual([later.props, later.attrs['data-settled']], [{}, undefined], 'one that is loading is not');
  later.loading = false;
  R[0].fn([{ target: later }]);
  assert.deepEqual([later.props, later.attrs['data-settled']], [{ '--cl-settled-height': '312.5px' }, ''], 'until its data arrives');
  later.loading = true;
  R[0].fn([{ target: later }]);
  assert.deepEqual(later.props, { '--cl-settled-height': '312.5px' }, 'loading again, it keeps the height it had');
  M[0].fn([{ addedNodes: [], removedNodes: [body.children[0]] }]);
  assert.deepEqual(R[0].seen, [later], 'a dialog closed is no longer watched');
  assert.equal(X.LOADING_LINE, ':not(button, span)[data-working], .cl-usage-loading', 'loading text only, not a working button or mark');
  assert.equal(X.settleDialogs({ body }, {}), null, 'nothing where the page cannot watch sizes');
});

test('the page watches its dialogs once its Claude Code part starts', () => {
  const extras = read('claude-extras.js');
  assert.match(extras, /if \(typeof window !== 'undefined'\) settleDialogs\(document, window\);/);
});
