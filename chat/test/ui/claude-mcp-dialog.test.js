// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page's MCP servers dialog as Claude Code's panel draws it (media/claude-extras.js): the servers under a
 * heading for each scope, Filter servers…, the unused ones folded under Show unused, and a server's page with its
 * state, scope and address, its buttons, the sign-in that waits for the browser with Check connection and the box for
 * the address the browser was sent to, Remove and its tools; the host's side (src/host/claude-extras.js), which reads
 * the servers alone and opens the sign-in page; and the engine's requests (src/engines/claude/extras.js,
 * mcp-servers.js): mcp_status, mcp_authenticate, mcp_clear_auth, mcp_oauth_callback_url and `claude mcp remove`.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const X = require('../../media/claude-extras.js');
const HX = require('../../src/host/claude-extras');
const EX = require('../../../src/engines/claude/extras');
const M = require('../../../src/engines/claude/mcp-servers');
const { createFakeVscode } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const settle = async (n = 4) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };

/* ---------- a page, with a document of its own ---------- */

function makeDocument() {
  const listeners = { capture: {}, bubble: {} };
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
      this.id = '';
      this._text = '';
      const self = this;
      this.classList = {
        contains: (c) => self.className.split(/\s+/).includes(c),
        add: (c) => { if (!self.classList.contains(c)) self.className = `${self.className} ${c}`.trim(); },
        remove: (c) => { self.className = self.className.split(/\s+/).filter((x) => x && x !== c).join(' '); },
        toggle: (c, on) => { const want = on === undefined ? !self.classList.contains(c) : !!on; if (want) self.classList.add(c); else self.classList.remove(c); return want; },
      };
    }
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
    addEventListener(k, fn) { (this.listeners[k] = this.listeners[k] || []).push(fn); }
    focus() { doc.activeElement = this; }
    setSelectionRange() {}
    all(t, out = []) { for (const c of this.childNodes) { if (t(c)) out.push(c); c.all(t, out); } return out; }
    matcher(sel) { return sel.startsWith('.') ? (n) => n.classList && n.classList.contains(sel.slice(1)) : (n) => n.tagName === sel.toUpperCase(); }
    querySelectorAll(sel) { return this.all(this.matcher(sel)); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    fire(type, extra = {}) {
      const ev = Object.assign({ type, target: this, stopped: false, defaultPrevented: false, stopPropagation() { this.stopped = true; }, preventDefault() { this.defaultPrevented = true; } }, extra);
      for (const fn of listeners.capture[type] || []) fn(ev);
      for (let n = this; n && !ev.stopped; n = n.parentNode) for (const fn of n.listeners[type] || []) fn(ev);
      return ev;
    }
  }
  const doc = {
    createElement: (t) => new Node(t),
    createElementNS: (ns, t) => new Node(t),
    createTextNode: (t) => { const n = new Node('#text'); n._text = String(t); return n; },
    addEventListener: (k, fn, capture) => { const m = capture ? listeners.capture : listeners.bubble; (m[k] = m[k] || []).push(fn); },
    removeEventListener: (k, fn, capture) => { const m = capture ? listeners.capture : listeners.bubble; m[k] = (m[k] || []).filter((x) => x !== fn); },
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
  tools.append(el('span', 'spacer'));
  const dock = el('div');
  dock.append(el('form'));
  doc.body.append(dock);
  const posted = [];
  const links = [];
  const cl = X.create({ api: { postMessage: (x) => posted.push(x) }, el, icon, tools, spacer: tools.childNodes[0], dock, form: dock.childNodes[0], input: el('textarea'),
    modelBtn: el('button'), now: () => Date.now(), mode: () => 'default', openLink: (u) => links.push(u), notice() {} });
  const box = () => doc.body.querySelector('.cl-dialog-box');
  const ops = (kind) => posted.filter((m) => m.type === 'claudeOp' && (!kind || m.kind === kind));
  /* Answers the last 'claudeOp' of `kind`. */
  const answer = (kind, fields) => { const last = ops(kind).slice(-1)[0]; cl.onMessage({ type: 'claudeOpDone', seq: last.seq, kind: last.kind, ...fields }); };
  const fill = (fields) => { const ask = posted.filter((m) => m.type === 'claudeDialog').slice(-1)[0]; cl.onMessage({ type: 'claudeDialog', kind: 'status', seq: ask.seq, state: 'ready', ...fields }); };
  const buttons = () => box().querySelectorAll('button').filter((b) => !b.classList.contains('cl-icon-btn')).map((b) => b.textContent);
  const press = (text) => { const b = box().querySelectorAll('button').find((x) => x.textContent === text); assert.ok(b, `a button ${text}`); b.fire('click'); };
  const row = (name) => box().querySelectorAll('.cl-mcp-row').find((r) => r.dataset.server === name);
  const escape = () => doc.body.fire('keydown', { key: 'Escape' });
  return { doc, cl, posted, links, box, ops, answer, fill, buttons, press, row, escape };
}

const CAN = { mcpPage: true, mcpActions: true, mcpAuth: true, mcpRemove: true, mcpAdd: true };
const SERVERS = [
  { name: 'docs', status: 'connected', scope: 'local', transport: 'http', urlHost: 'mcp.example.com', tools: [{ name: 'search', readOnly: true }, { name: 'purge', destructive: true }] },
  { name: 'tickets', status: 'failed', scope: 'local', transport: 'stdio', error: '<b>spawn</b> ENOENT\nat line 2' },
  { name: 'shared', status: 'connected', scope: 'project', transport: 'stdio', tools: [] },
  { name: 'notes', status: 'needs-auth', scope: 'user', transport: 'http' },
  { name: 'plugin:kit:files', status: 'connected', scope: 'user', source: 'plugin', transport: 'stdio' },
  { name: 'claude.ai Drive', status: 'needs-auth', scope: 'claudeai', transport: 'claudeai-proxy', neverConnected: true },
  { name: 'claude.ai Mail', status: 'disabled', scope: 'claudeai', transport: 'claudeai-proxy', neverConnected: true },
  { name: 'claude.ai Calendar', status: 'connected', scope: 'claudeai', transport: 'claudeai-proxy' },
];
const opened = (servers = SERVERS, can = CAN) => {
  const p = page();
  p.cl.openMcp();
  p.fill({ data: { mcpServers: servers, connectorsPending: false, ...can } });
  return p;
};

/* ---------- what the dialog draws, as data ---------- */

test('the list groups the servers by scope in the panel\'s order, a plugin\'s under Plugin, each by name with the count beside it', () => {
  const g = X.mcpGroups(SERVERS);
  assert.deepEqual(g.map((x) => [x.label, x.rows.map((s) => s.name), x.folded.map((s) => s.name)]), [
    ['Project (1)', ['shared'], []],
    ['Local (2)', ['docs', 'tickets'], []],
    ['User (1)', ['notes'], []],
    ['claude.ai (1)', ['claude.ai Calendar'], ['claude.ai Drive', 'claude.ai Mail']],
    ['Plugin (1)', ['plugin:kit:files'], []],
  ], 'the unused claude.ai connectors fold under Show unused, and the count is of the rows shown');
  assert.deepEqual(X.mcpGroups(SERVERS, 'no').map((x) => [x.label, x.rows.map((s) => s.name)]), [['User (1)', ['notes']]], 'the filter matches the shown name');
  assert.deepEqual(X.mcpGroups(SERVERS, ' Claude ').map((x) => [x.label, x.rows.length, x.folded.length]), [['claude.ai (3)', 3, 0]],
    'or the start of the name, and with a filter nothing is folded');
  assert.deepEqual(X.mcpGroups(SERVERS, 'nothing-like-it'), []);
  assert.deepEqual(X.mcpGroups([SERVERS[5], SERVERS[0]]).map((x) => [x.label, x.rows.length, x.folded.length]), [['Local (1)', 1, 0], ['claude.ai (1)', 1, 0]],
    'one unused server alone is not folded');
  assert.deepEqual(X.mcpGroups([{ name: 'x', status: 'connected', scope: 'dynamic' }, { name: 'y', status: 'connected' }]).map((x) => x.label), ['Dynamic (1)', 'Other (1)']);
  assert.deepEqual([X.mcpShownName(SERVERS[5]), X.mcpShownName({ name: 'claude.ai Drive', scope: 'user' })], ['Drive', 'claude.ai Drive']);
  assert.deepEqual([X.mcpState(SERVERS[5]), X.mcpState(SERVERS[6]), X.mcpState(SERVERS[3])], ['unused', 'disabled', 'needs-auth']);
});

test('a server\'s page says where it comes from or its scope, its address, and its error as one short line without markup', () => {
  assert.deepEqual(X.mcpFacts(SERVERS[0]), [{ label: 'Scope', value: 'Local', note: 'Private to you in this project' }, { label: 'Address', value: 'mcp.example.com', code: true }]);
  assert.deepEqual(X.mcpFacts(SERVERS[4]), [{ label: 'Source', value: 'Comes with a plugin' }]);
  assert.deepEqual(X.mcpFacts(SERVERS[5]), [{ label: 'Source', value: 'Connector on claude.ai' }]);
  assert.deepEqual(X.mcpFacts({ name: 'org', scope: 'managed' }), [{ label: 'Source', value: 'Managed by your organization' }]);
  assert.deepEqual(X.mcpFacts({ name: 'odd', scope: 'dynamic' }), []);
  assert.equal(X.mcpErrorLine(SERVERS[1].error), 'spawn ENOENT');
  assert.equal(X.mcpErrorLine('<p>Bad <b><i>gateway</i></b></p>'), 'Bad gateway');
  assert.equal(X.mcpErrorLine('e'.repeat(250)), `${'e'.repeat(200)}…`);
});

test("a server's buttons by its state, as the panel's page has them, and only those the host does", () => {
  const all = { actions: true, auth: true };
  const of = (s, o = {}) => X.mcpServerActions(s, { can: all, ...o }).map((a) => `${a.label}${a.primary ? '*' : ''}${a.removes ? '!' : ''}${a.disabled ? '-' : ''}`);
  assert.deepEqual(of({ status: 'connected', transport: 'http' }), ['Reconnect', 'Sign out!', 'Disable'], 'a remote server signed in with OAuth signs out');
  assert.deepEqual(of({ status: 'connected', transport: 'http', authHeader: true }), ['Reconnect', 'Disable'], 'one with its own Authorization header does not');
  assert.deepEqual(of({ status: 'connected', transport: 'stdio' }), ['Reconnect', 'Disable']);
  assert.deepEqual(of({ status: 'connected', transport: 'claudeai-proxy' }), ['Reconnect', 'Disable']);
  assert.deepEqual(of({ status: 'needs-auth', transport: 'http' }), ['Sign in*', 'Disable']);
  assert.deepEqual(of({ status: 'needs-auth', transport: 'claudeai-proxy' }), ['Sign in*', 'Check connection', 'Disable']);
  assert.deepEqual(of({ status: 'failed', transport: 'http' }), ['Reconnect*', 'Sign in', 'Disable']);
  assert.deepEqual(of({ status: 'failed', transport: 'http', authHeader: true }), ['Reconnect*', 'Disable']);
  assert.deepEqual(of({ status: 'disabled', transport: 'stdio' }), ['Enable*']);
  assert.deepEqual(of({ status: 'pending', transport: 'http' }), ['Reconnect-', 'Sign out!-', 'Disable'], 'while it connects, Reconnect and Sign out wait');
  assert.deepEqual(of({ status: 'needs-auth', transport: 'http' }, { signingIn: true }), [], 'while its sign-in waits for the browser, the page offers Check connection in their place');
  assert.deepEqual(X.mcpServerActions({ status: 'needs-auth', transport: 'http' }, { can: { auth: true } }).map((a) => a.label), ['Sign in']);
  assert.deepEqual(X.mcpServerActions({ status: 'connected', transport: 'http' }, { can: {} }), [], 'none the host does not do');
});

/* ---------- the list ---------- */

test('/mcp reads the servers alone and draws them under a heading for each scope, Filter servers… first and focused, the unused ones under Show unused', () => {
  const p = page();
  p.cl.openMcp();
  assert.deepEqual(p.posted.filter((m) => m.type === 'claudeDialog').map(({ seq, ...m }) => m), [{ type: 'claudeDialog', kind: 'status', page: 'mcp' }]);
  assert.equal(p.box().querySelector('.cl-dialog-message').textContent, 'Loading MCP servers…');
  p.fill({ data: { mcpServers: SERVERS, ...CAN } });
  const filter = p.box().querySelector('.cl-mcp-filter');
  assert.equal(filter.placeholder, 'Filter servers…');
  assert.equal(filter.getAttribute('aria-label'), 'Filter servers…');
  assert.equal(p.doc.activeElement, filter, 'it has the focus, as the panel\'s does');
  assert.deepEqual(p.box().querySelectorAll('.cl-mcp-scope').map((h) => [h.textContent, h.getAttribute('role'), h.getAttribute('aria-level')]),
    [['Project (1)', 'heading', '4'], ['Local (2)', 'heading', '4'], ['User (1)', 'heading', '4'], ['claude.ai (1)', 'heading', '4'], ['Plugin (1)', 'heading', '4']]);
  assert.deepEqual(p.box().querySelectorAll('.cl-mcp-group').map((g) => g.getAttribute('aria-label')), ['Project', 'Local', 'User', 'claude.ai', 'Plugin']);
  const shown = () => p.box().querySelectorAll('.cl-mcp-row').map((r) => [r.querySelector('.cl-mcp-name').textContent, r.querySelector('.cl-mcp-badge').textContent]);
  assert.deepEqual(shown(), [['shared', '✓Connected'], ['docs', '✓Connected'], ['tickets', '✗Failed'], ['notes', '⚠Needs sign-in'], ['Calendar', '✓Connected'], ['plugin:kit:files', '✓Connected']]);
  assert.equal(p.box().querySelectorAll('.cl-mcp-name')[5].querySelectorAll('wbr').length, 2, 'a plugin\'s long name breaks after its colons');
  const unused = p.box().querySelector('.cl-mcp-unused');
  assert.deepEqual([unused.textContent, unused.getAttribute('aria-expanded')], ['Show unused (2)', 'false']);
  unused.fire('click');
  assert.deepEqual(shown().slice(4, 7), [['Calendar', '✓Connected'], ['Drive', '○Not connected'], ['Mail', '○Disabled']]);
  assert.deepEqual([p.box().querySelector('.cl-mcp-unused').textContent, p.box().querySelector('.cl-mcp-unused').getAttribute('aria-expanded')], ['Hide unused (2)', 'true']);
  assert.equal(p.row('claude.ai Drive').querySelector('.cl-mcp-badge').dataset.state, 'disabled', 'one not connected yet looks like a disabled one');
  assert.equal(p.row('shared').getAttribute('role'), 'button');
  assert.equal(p.box().querySelector('.cl-dialog-head-slot').querySelector('.cl-hook-add').textContent, 'Add server', 'Add server in the title bar beside a list');
  assert.equal(p.box().querySelector('.cl-link').textContent, 'Learn more about MCP');
  assert.equal(p.box().textContent.includes('Version'), false, 'none of the Status dialog');
});

test('typing in Filter servers… narrows the list and keeps the focus; with no match it says No matching servers', () => {
  const p = opened();
  const type = (text) => { const f = p.box().querySelector('.cl-mcp-filter'); f.value = text; f.focus(); f.fire('input'); };
  type('tick');
  assert.deepEqual(p.box().querySelectorAll('.cl-mcp-scope').map((h) => h.textContent), ['Local (1)']);
  assert.equal(p.doc.activeElement, p.box().querySelector('.cl-mcp-filter'));
  assert.equal(p.box().querySelector('.cl-mcp-filter').value, 'tick');
  type('zzz');
  const none = p.box().querySelectorAll('.cl-dialog-message').find((n) => n.textContent === 'No matching servers');
  assert.equal(none.getAttribute('role'), 'status');
  assert.equal(p.box().querySelector('.cl-mcp-unused'), null);
});

test('with no servers it says No MCP servers configured with Add server in the title bar; a host that cannot read them alone gives the Status dialog\'s, drawn the same way', () => {
  const p = opened([]);
  assert.ok(p.box().textContent.includes('No MCP servers configured'));
  assert.equal(p.box().querySelector('.cl-mcp-filter'), null);
  assert.equal(p.box().querySelector('.cl-dialog-head-slot').querySelector('.cl-hook-add').textContent, 'Add server');
  assert.equal(p.box().querySelector('.cl-dialog-content').querySelector('.cl-hook-add'), null);
  const q = opened([{ name: 'fs', status: 'connected', scope: 'user', tools: 3 }], { mcpActions: true });
  assert.deepEqual(q.box().querySelectorAll('.cl-mcp-scope').map((h) => h.textContent), ['User (1)']);
  q.row('fs').fire('click');
  assert.deepEqual(q.buttons().filter((t) => t !== 'Learn more about MCP'), ['Reconnect', 'Disable'], 'its tools are a count it cannot list, and there is no Remove or Sign in');
  q.press('Reconnect');
  q.answer('mcpReconnect', { ok: true, data: { mcpServers: [] } });
  return settle().then(() => assert.equal(q.ops().slice(-1)[0].kind, 'mcpStatus', 'it reads them again as the Status dialog does'));
});

test("the servers could not be read: Couldn't load servers: with the program's words and Try again, which asks again", () => {
  const p = page();
  p.cl.openMcp();
  p.fill({ data: null, error: 'Error: Claude Code is not running.' });
  const failed = p.box().querySelector('.cl-mcp-failed');
  assert.equal(failed.querySelector('span').textContent, 'Couldn’t load servers: Claude Code is not running.');
  assert.equal(failed.querySelector('span').getAttribute('role'), 'alert');
  p.press('Try again');
  assert.deepEqual(p.posted.filter((m) => m.type === 'claudeDialog').map(({ seq, ...m }) => m).slice(-1), [{ type: 'claudeDialog', kind: 'status', page: 'mcp' }]);
  assert.equal(p.box().querySelector('.cl-dialog-message').textContent, 'Loading MCP servers…');
});

test('while the servers load and when they could not be read, Learn more about MCP ends the dialog, and Add server is in the title bar once the host says it adds servers, as on the panel', async () => {
  const p = page();
  p.cl.openMcp();
  const links = () => p.box().querySelectorAll('.cl-link').map((a) => [a.textContent, a.href]);
  const adds = () => p.box().querySelector('.cl-dialog-head-slot').querySelectorAll('.cl-hook-add').map((b) => b.textContent);
  assert.deepEqual([p.box().querySelector('.cl-dialog-message').textContent, links(), adds()], ['Loading MCP servers…', [['Learn more about MCP', 'https://code.claude.com/docs/en/mcp']], []],
    'while they load: the link under the words, and no Add server yet, as the panel has it');
  p.fill({ data: null, error: 'Unsupported: mcp_status', mcpAdd: true });
  assert.equal(p.box().querySelector('.cl-mcp-failed').querySelector('span').textContent, 'Couldn’t load servers: Unsupported: mcp_status');
  assert.deepEqual([adds(), links()], [['Add server'], [['Learn more about MCP', 'https://code.claude.com/docs/en/mcp']]], 'Add server in the title bar and the link at the end, beside the failure');
  assert.deepEqual(p.buttons().filter((t) => t !== 'Learn more about MCP'), ['Add server', 'Try again']);
  p.box().querySelector('.cl-link').fire('click');
  assert.deepEqual(p.links, ['https://code.claude.com/docs/en/mcp'], 'Learn more about MCP opens the panel\'s page on MCP');
  p.box().querySelector('.cl-hook-add').fire('click');
  const field = (key) => p.box().querySelectorAll('.cl-input').find((n) => n.id === `cl-hook-field-${key}`);
  assert.ok(field('mcp-name'), 'Add server opens the Add MCP server form');
  field('mcp-name').value = 'fresh';
  field('mcp-name').fire('input');
  field('mcp-command').value = 'node server.js';
  field('mcp-command').fire('input');
  p.box().querySelectorAll('.cl-action').find((b) => b.textContent === 'Add server').fire('click');
  assert.deepEqual(p.ops('mcpAdd').map(({ seq, type, ...m }) => m), [{ kind: 'mcpAdd', name: 'fresh', scope: 'local', config: { transport: 'stdio', command: 'node', args: ['server.js'], env: [] } }]);
  const asked = p.posted.filter((m) => m.type === 'claudeDialog').length;
  p.answer('mcpAdd', { ok: true, data: { name: 'fresh', scope: 'local' } });
  await settle();
  assert.deepEqual(p.posted.filter((m) => m.type === 'claudeDialog').slice(asked).map(({ seq, ...m }) => m), [{ type: 'claudeDialog', kind: 'status', page: 'mcp' }],
    'once it is added, the servers that could not be read are asked for again');
  p.fill({ data: { mcpServers: [{ name: 'fresh', status: 'connected', scope: 'local', transport: 'stdio' }], ...CAN } });
  assert.equal(p.box().querySelector('.cl-done').textContent, 'Added fresh to local config. It will be available in new sessions.');
  assert.deepEqual(p.box().querySelectorAll('.cl-mcp-scope').map((h) => h.textContent), ['Local (1)']);
  const q = page();
  q.cl.openMcp();
  q.fill({ data: null, error: 'Claude Code is not running.' });
  assert.deepEqual([q.box().querySelector('.cl-dialog-head-slot').querySelectorAll('.cl-hook-add').length, q.box().querySelectorAll('.cl-link').map((a) => a.textContent)],
    [0, ['Learn more about MCP']], 'a host that does not add servers: the link, and no Add server');
});

/* ---------- a server's page ---------- */

test("a click on a row opens the server's page: its name in the title bar, its state, scope and address, its buttons and its tools, open; Esc goes back", () => {
  const p = opened();
  p.row('docs').fire('click');
  assert.equal(p.doc.body.querySelector('.cl-step-title').textContent, 'docs');
  assert.equal(p.doc.activeElement, p.doc.body.querySelector('.cl-step-back'), 'the back button has the focus');
  assert.equal(p.box().querySelector('.cl-mcp-filter'), null);
  assert.equal(p.box().querySelector('.cl-dialog-head-slot').childNodes.length, 0, 'no Add server on a page');
  assert.equal(p.box().querySelector('.cl-mcp-detail-head').textContent, '✓Connected');
  const facts = p.box().querySelector('.cl-mcp-facts');
  assert.deepEqual(facts.querySelectorAll('dt').map((n) => n.textContent), ['Scope', 'Address']);
  assert.deepEqual(facts.querySelectorAll('dd').map((n) => n.textContent), ['Local Private to you in this project', 'mcp.example.com']);
  assert.deepEqual(p.box().querySelector('.cl-mcp-detail-actions').querySelectorAll('button').map((b) => b.textContent), ['Reconnect', 'Sign out', 'Disable', 'Remove']);
  const toggle = p.box().querySelector('.cl-mcp-tools-toggle');
  assert.deepEqual([toggle.textContent, toggle.getAttribute('aria-expanded')], ['Tools (2)', 'true']);
  assert.deepEqual(p.box().querySelectorAll('.cl-mcp-tool').map((t) => t.textContent), ['searchread-only', 'purgedestructive']);
  toggle.fire('click');
  assert.equal(p.box().querySelectorAll('.cl-mcp-tool').length, 0);
  assert.equal(p.box().querySelector('.cl-mcp-tools-toggle').getAttribute('aria-expanded'), 'false');
  p.escape();
  assert.ok(p.box(), 'Esc on a page goes back to the list, the dialog stays');
  assert.equal(p.doc.body.querySelector('.cl-step-title'), null);
  assert.equal(p.doc.activeElement, p.box().querySelector('.cl-mcp-filter'));
  p.escape();
  assert.equal(p.box(), null, 'and on the list closes it');
});

test("a server that failed shows its error as one line, and Reconnect first; one that went from the list goes from its page", () => {
  const p = opened();
  p.row('tickets').fire('click');
  assert.equal(p.box().querySelector('.cl-mcp-error').textContent, 'spawn ENOENT');
  assert.deepEqual(p.box().querySelector('.cl-mcp-detail-actions').querySelectorAll('button').map((b) => [b.textContent, b.classList.contains('primary')]),
    [['Reconnect', true], ['Disable', false], ['Remove', false]]);
  p.cl.onMessage({ type: 'claudeDialog', kind: 'status', seq: p.posted.find((m) => m.type === 'claudeDialog').seq, state: 'ready', data: { mcpServers: [SERVERS[0]], ...CAN } });
  assert.equal(p.doc.body.querySelector('.cl-step-title'), null, 'back on the list');
});

test('Reconnect, Disable and Enable go to the program, say what they did and read the servers again; Disable goes back to the list', async () => {
  const p = opened();
  p.row('docs').fire('click');
  p.press('Reconnect');
  assert.deepEqual(p.ops().map(({ seq, type, ...m }) => m), [{ kind: 'mcpReconnect', name: 'docs' }]);
  const busy = p.box().querySelector('.cl-mcp-detail-actions').querySelectorAll('button');
  assert.deepEqual(busy.map((b) => [b.textContent, b.disabled]), [['Reconnecting…', true], ['Sign out', true], ['Disable', true], ['Remove', true]]);
  p.answer('mcpReconnect', { ok: true, data: { mcpServers: [] } });
  await settle();
  assert.equal(p.ops().slice(-1)[0].kind, 'mcpServers', 'then the servers are read again');
  p.answer('mcpServers', { ok: true, data: { mcpServers: SERVERS } });
  await settle();
  assert.equal(p.box().querySelector('.cl-done').textContent, 'Reconnected to docs');
  assert.equal(p.box().querySelector('.cl-done').getAttribute('role'), 'status');
  p.press('Disable');
  assert.deepEqual(p.ops().slice(-1).map(({ seq, type, ...m }) => m), [{ kind: 'mcpToggle', name: 'docs', enabled: false }]);
  p.answer('mcpToggle', { ok: true, data: null });
  await settle();
  p.answer('mcpServers', { ok: true, data: { mcpServers: SERVERS.map((s) => (s.name === 'docs' ? { ...s, status: 'disabled' } : s)) } });
  await settle();
  assert.equal(p.doc.body.querySelector('.cl-step-title'), null, 'back on the list');
  assert.equal(p.box().querySelector('.cl-done').textContent, 'Disabled docs');
  p.row('docs').fire('click');
  assert.deepEqual(p.buttons().filter((t) => t !== 'Learn more about MCP'), ['Enable', 'Remove']);
  p.press('Enable');
  assert.deepEqual(p.ops().slice(-1).map(({ seq, type, ...m }) => m), [{ kind: 'mcpToggle', name: 'docs', enabled: true }]);
  p.answer('mcpToggle', { ok: true, data: null });
  await settle();
  p.answer('mcpServers', { ok: true, data: { mcpServers: SERVERS } });
  await settle();
  assert.equal(p.box().querySelector('.cl-done').textContent, 'Enabled docs');
});

test("a Reconnect that failed says why once the servers are read again, or Sign-in needed. where the server now waits to be signed in to", async () => {
  const p = opened();
  p.row('tickets').fire('click');
  p.press('Reconnect');
  p.answer('mcpReconnect', { ok: false, error: { message: 'spawn ENOENT' } });
  await settle();
  assert.equal(p.box().querySelector('.cl-done'), null, 'nothing is said while the servers are read again');
  p.answer('mcpServers', { ok: true, data: { mcpServers: SERVERS } });
  await settle();
  const warn = p.box().querySelector('.cl-done');
  assert.deepEqual([warn.textContent, warn.classList.contains('warn'), warn.getAttribute('role')], ['spawn ENOENT', true, 'alert']);
  assert.equal(p.box().querySelector('.cl-mcp-error'), null, 'in place of the server\'s own error');
  p.press('Reconnect');
  p.answer('mcpReconnect', { ok: false, error: { message: '' } });
  await settle();
  p.answer('mcpServers', { ok: true, data: { mcpServers: SERVERS.map((s) => (s.name === 'tickets' ? { ...s, status: 'needs-auth', transport: 'http', error: undefined } : s)) } });
  await settle();
  assert.equal(p.box().querySelector('.cl-mcp-note').textContent, 'Sign-in needed.');
  assert.deepEqual(p.box().querySelector('.cl-mcp-detail-actions').querySelectorAll('button').map((b) => b.textContent), ['Sign in', 'Disable', 'Remove']);
});

test('Sign in opens the sign-in page; while it waits for the browser the page says so, offers Check connection and, where the browser may not reach this machine, the box for the address', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const p = opened();
  p.row('notes').fire('click');
  const signIn = p.box().querySelector('.cl-mcp-detail-actions').querySelectorAll('button')[0];
  assert.deepEqual([signIn.textContent, signIn.classList.contains('primary')], ['Sign in', true]);
  signIn.fire('click');
  assert.deepEqual(p.ops().map(({ seq, type, ...m }) => m), [{ kind: 'mcpAuth', name: 'notes' }]);
  assert.equal(p.box().querySelector('.cl-mcp-detail-actions').querySelectorAll('button')[0].textContent, 'Signing in…');
  p.answer('mcpAuth', { ok: true, data: { authUrl: 'https://auth.example.com/authorize?state=abc', requiresUserAction: true, localhostRedirectMayFail: true } });
  await settle();
  assert.equal(p.ops().length, 1, 'nothing is read until the browser is done');
  const waiting = p.box().querySelector('.cl-mcp-waiting');
  assert.equal(waiting.querySelector('.cl-mcp-step').textContent, 'Finish signing in with your browser.');
  assert.ok(waiting.querySelector('.cl-mcp-step').classList.contains('working'));
  assert.deepEqual(p.box().querySelector('.cl-mcp-detail-actions'), null, 'no Sign in, Disable or Remove while it waits');
  assert.equal(waiting.querySelector('strong').textContent, "If the redirect page shows a connection error, paste the URL from your browser's address bar:");
  assert.equal(waiting.querySelector('.cl-mcp-paste-input').placeholder, 'http://localhost:.../callback?code=...&state=...');
  assert.equal(waiting.querySelector('.cl-mcp-paste-submit').disabled, true, 'Submit waits for an address');
  assert.equal(waiting.querySelector('.cl-mcp-reopen').textContent, 'Reopen sign-in page');

  t.mock.timers.tick(2000);
  assert.equal(p.ops().slice(-1)[0].kind, 'mcpServers', 'the servers are read every 2 seconds while it waits');
  p.answer('mcpServers', { ok: true, data: { mcpServers: SERVERS } });
  await settle();
  assert.ok(p.box().querySelector('.cl-mcp-waiting'), 'still waiting');

  const input = p.box().querySelector('.cl-mcp-paste-input');
  input.value = 'http://localhost:4100/callback?code=xyz&state=abc';
  input.fire('input');
  assert.equal(p.box().querySelector('.cl-mcp-paste-submit').disabled, false);
  input.fire('keydown', { key: 'Enter' });
  assert.deepEqual(p.ops().slice(-1).map(({ seq, type, ...m }) => m), [{ kind: 'mcpCallback', name: 'notes', url: 'http://localhost:4100/callback?code=xyz&state=abc' }]);
  p.answer('mcpCallback', { ok: false, error: { message: 'The pasted URL does not match the sign-in in progress.' } });
  await settle();
  const problem = p.box().querySelector('.cl-mcp-problem');
  assert.deepEqual([problem.textContent, problem.getAttribute('role')], ['The pasted URL does not match the sign-in in progress.', 'alert']);
  assert.equal(p.box().querySelector('.cl-mcp-paste-input').getAttribute('aria-invalid'), 'true');
  p.box().querySelector('.cl-mcp-paste-submit').fire('click');
  p.answer('mcpCallback', { ok: true, data: {} });
  await settle();
  assert.deepEqual(p.ops().slice(-1).map(({ seq, type, ...m }) => m), [{ kind: 'mcpReconnect', name: 'notes' }], 'then the server is connected again');
  p.answer('mcpReconnect', { ok: true, data: null });
  await settle();
  p.answer('mcpServers', { ok: true, data: { mcpServers: SERVERS.map((s) => (s.name === 'notes' ? { ...s, status: 'connected' } : s)) } });
  await settle();
  assert.equal(p.box().querySelector('.cl-mcp-waiting'), null);
  assert.equal(p.box().querySelector('.cl-done').textContent, 'Reconnected to notes');
  const reads = p.ops('mcpServers').length;
  t.mock.timers.tick(10000);
  assert.equal(p.ops('mcpServers').length, reads, 'no reads once it is done');
});

test('a sign-in the browser finishes ends once the server is connected; Check connection connects it again; Reopen sign-in page opens the page again, or signs in again after a failed one', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const p = opened();
  p.row('notes').fire('click');
  p.press('Sign in');
  p.answer('mcpAuth', { ok: true, data: { authUrl: 'https://auth.example.com/authorize', requiresUserAction: true, localhostRedirectMayFail: false } });
  await settle();
  assert.equal(p.box().querySelector('.cl-mcp-paste'), null, 'no box for the address where the browser reaches this machine');
  p.press('Reopen sign-in page');
  assert.deepEqual(p.ops().slice(-1).map(({ seq, type, ...m }) => m), [{ kind: 'mcpCallback', name: 'notes', url: '' }], 'it asks first whether the last sign-in failed');
  p.answer('mcpCallback', { ok: true, data: {} });
  await settle();
  assert.deepEqual(p.links, ['https://auth.example.com/authorize']);
  p.press('Reopen sign-in page');
  p.answer('mcpCallback', { ok: true, data: { lastSignInFailed: true } });
  await settle();
  assert.deepEqual(p.ops().slice(-1).map(({ seq, type, ...m }) => m), [{ kind: 'mcpAuth', name: 'notes' }], 'a failed one starts again');
  p.answer('mcpAuth', { ok: true, data: { authUrl: 'https://auth.example.com/authorize', requiresUserAction: true } });
  await settle();
  t.mock.timers.tick(2000);
  p.answer('mcpServers', { ok: true, data: { mcpServers: SERVERS.map((s) => (s.name === 'notes' ? { ...s, status: 'connected', tools: [{ name: 'list' }] } : s)) } });
  await settle();
  assert.equal(p.box().querySelector('.cl-mcp-waiting'), null, 'the browser finished it');
  assert.deepEqual(p.box().querySelectorAll('.cl-mcp-tool').map((x) => x.textContent), ['list']);

  const q = opened();
  q.box().querySelector('.cl-mcp-unused').fire('click');
  q.row('claude.ai Drive').fire('click');
  assert.equal(q.doc.body.querySelector('.cl-step-title').textContent, 'Drive');
  assert.deepEqual(q.box().querySelector('.cl-mcp-facts').querySelectorAll('dd').map((n) => n.textContent), ['Connector on claude.ai']);
  assert.deepEqual(q.box().querySelector('.cl-mcp-detail-head').textContent, '○Not connected');
  q.press('Sign in');
  q.answer('mcpAuth', { ok: true, data: { authUrl: 'https://claude.ai/customize/connectors', requiresUserAction: true } });
  await settle();
  assert.equal(q.box().querySelector('.cl-mcp-step').textContent, 'Finish signing in with your browser, then choose “Check connection”.');
  const check = q.box().querySelector('.cl-mcp-check-connection');
  assert.equal(check.classList.contains('primary'), true);
  check.fire('click');
  assert.deepEqual(q.ops().slice(-1).map(({ seq, type, ...m }) => m), [{ kind: 'mcpReconnect', name: 'claude.ai Drive' }]);
  q.answer('mcpReconnect', { ok: true, data: null });
  await settle();
  q.answer('mcpServers', { ok: true, data: { mcpServers: SERVERS } });
  await settle();
  assert.equal(q.box().querySelector('.cl-done').textContent, 'Reconnected to Drive');
  q.escape();
  q.escape();
  const n = q.ops().length;
  t.mock.timers.tick(10000);
  assert.equal(q.ops().length, n, 'a closed dialog reads nothing');
});

test('a sign-in that needs nothing in the browser says Signed in; Sign out says it signed out; a failure says the program\'s words', async () => {
  const p = opened();
  p.row('notes').fire('click');
  p.press('Sign in');
  p.answer('mcpAuth', { ok: true, data: { authUrl: '', requiresUserAction: false } });
  await settle();
  p.answer('mcpServers', { ok: true, data: { mcpServers: SERVERS.map((s) => (s.name === 'notes' ? { ...s, status: 'connected' } : s)) } });
  await settle();
  assert.equal(p.box().querySelector('.cl-done').textContent, 'Signed in');
  p.press('Sign out');
  assert.deepEqual(p.ops().slice(-1).map(({ seq, type, ...m }) => m), [{ kind: 'mcpClearAuth', name: 'notes' }]);
  p.answer('mcpClearAuth', { ok: true, data: true });
  await settle();
  p.answer('mcpServers', { ok: true, data: { mcpServers: SERVERS } });
  await settle();
  assert.equal(p.box().querySelector('.cl-done').textContent, 'Signed out of notes');
  p.press('Sign in');
  p.answer('mcpAuth', { ok: false, error: { message: 'The server did not offer OAuth.' } });
  await settle();
  p.answer('mcpServers', { ok: true, data: { mcpServers: SERVERS } });
  await settle();
  assert.equal(p.box().querySelector('.cl-done').textContent, 'The server did not offer OAuth.');
});

test('Remove asks Remove <name> from <scope> config? in its place; Esc takes the question back; Remove server removes it and goes back to the list', async () => {
  const p = opened();
  p.row('docs').fire('click');
  p.press('Remove');
  const ask = p.box().querySelector('.cl-confirm-row');
  assert.deepEqual([ask.querySelector('.cl-confirm-text').textContent, ask.getAttribute('role'), ask.getAttribute('aria-label')],
    ['Remove docs from local config?', 'group', 'Remove docs from local config?']);
  assert.deepEqual(ask.querySelectorAll('button').map((b) => [b.textContent, b.classList.contains('removes')]), [['Remove server', true], ['Cancel', false]]);
  p.escape();
  assert.equal(p.box().querySelector('.cl-confirm-row'), null, 'the question goes');
  assert.equal(p.doc.body.querySelector('.cl-step-title').textContent, 'docs', 'the page stays');
  p.press('Remove');
  p.press('Remove server');
  assert.deepEqual(p.ops().slice(-1).map(({ seq, type, ...m }) => m), [{ kind: 'mcpRemove', name: 'docs', scope: 'local' }]);
  assert.equal(p.box().querySelector('.cl-confirm-row').querySelectorAll('button')[0].textContent, 'Removing…');
  p.answer('mcpRemove', { ok: true, data: { name: 'docs', scope: 'local' } });
  await settle();
  p.answer('mcpServers', { ok: true, data: { mcpServers: SERVERS } });
  await settle();
  assert.equal(p.doc.body.querySelector('.cl-step-title'), null);
  assert.equal(p.box().querySelector('.cl-done').textContent, 'Removed docs from local config. Running sessions keep it until restarted.');
  p.row('plugin:kit:files').fire('click');
  assert.equal(p.box().querySelectorAll('button').some((b) => b.textContent === 'Remove'), false, "a plugin's server is not removed from a scope");
  const q = opened(SERVERS, { ...CAN, mcpRemove: false });
  q.row('docs').fire('click');
  assert.equal(q.box().querySelectorAll('button').some((b) => b.textContent === 'Remove'), false, 'none where the host does not remove');
});

test('while a server connects, the list is read every 2 seconds, at most 30 times; none while a change runs', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const pending = SERVERS.map((s) => (s.name === 'shared' ? { ...s, status: 'pending' } : s));
  const p = opened(pending);
  assert.equal(p.row('shared').querySelector('.cl-mcp-badge').textContent, '◐Connecting…');
  t.mock.timers.tick(2000);
  assert.equal(p.ops('mcpServers').length, 1);
  p.answer('mcpServers', { ok: true, data: { mcpServers: pending } });
  await settle();
  for (let i = 0; i < 40; i++) {
    t.mock.timers.tick(2000);
    if (p.ops().slice(-1)[0].kind === 'mcpServers') p.answer('mcpServers', { ok: true, data: { mcpServers: pending } });
    await settle(2);
  }
  assert.equal(p.ops('mcpServers').length, 30, 'it stops after 30 reads');
  const q = opened(pending);
  q.row('shared').fire('click');
  q.press('Disable');
  t.mock.timers.tick(6000);
  assert.deepEqual(q.ops().map((m) => m.kind), ['mcpToggle'], 'no read while Disable runs');
  q.answer('mcpToggle', { ok: true, data: null });
  await settle();
  q.answer('mcpServers', { ok: true, data: { mcpServers: SERVERS } });
  await settle();
  t.mock.timers.tick(6000);
  assert.equal(q.ops('mcpServers').length, 1, 'and none once no server connects');
});

test('Add server, once the program added it, reads the servers again', async () => {
  const p = opened([]);
  p.box().querySelector('.cl-hook-add').fire('click');
  const field = (key) => p.box().querySelectorAll('.cl-input').find((n) => n.id === `cl-hook-field-${key}`);
  field('mcp-name').value = 'fresh';
  field('mcp-name').fire('input');
  field('mcp-command').value = 'node server.js';
  field('mcp-command').fire('input');
  p.box().querySelectorAll('.cl-action').find((b) => b.textContent === 'Add server').fire('click');
  p.answer('mcpAdd', { ok: true, data: { name: 'fresh', scope: 'local' } });
  await settle();
  assert.equal(p.ops().slice(-1)[0].kind, 'mcpServers');
  p.answer('mcpServers', { ok: true, data: { mcpServers: [{ name: 'fresh', status: 'connected', scope: 'local', transport: 'stdio' }] } });
  await settle();
  assert.equal(p.box().querySelector('.cl-done').textContent, 'Added fresh to local config. It will be available in new sessions.');
  assert.deepEqual(p.box().querySelectorAll('.cl-mcp-scope').map((h) => h.textContent), ['Local (1)']);
});

/* ---------- the host ---------- */

function hostOf({ conv = {}, remoteName } = {}) {
  const vscode = createFakeVscode();
  if (remoteName) vscode.env.remoteName = remoteName;
  const c = createFakeConversation();
  Object.assign(c, { engine: 'claude', id: 'conv-mcp', cwd: '/w/project', readSessionChanges: async () => ({ files: [] }), options: () => [{ id: 'channel', value: 'Work' }] }, conv);
  const posted = [];
  const x = HX.createClaudeExtras({ vscode, conversation: c, post: (m) => posted.push(m), addMcpServer: async (o) => o });
  return { vscode, c, posted, x };
}

test("the host reads the MCP servers dialog's servers alone, with what the dialog can do to them; a host without the call gives the Status dialog's", async () => {
  const calls = [];
  const h = hostOf({ conv: {
    statusInfo: async () => { calls.push('statusInfo'); return { sections: [], mcpServers: [] }; },
    mcpServers: async () => { calls.push('mcpServers'); return { mcpServers: [{ name: 'docs', status: 'connected' }], connectorsPending: true }; },
    mcpToggle: async () => ({}), mcpReconnect: async () => ({}), mcpAuthenticate: async () => ({}), mcpClearAuth: async () => true, mcpSubmitCallback: async () => ({}), mcpRemove: async () => ({}),
  } });
  h.x.onMessage({ type: 'claudeDialog', kind: 'status', page: 'mcp', seq: 7 });
  await settle();
  assert.deepEqual(calls, ['mcpServers'], 'not the Status dialog\'s get_status and settings');
  assert.deepEqual(h.posted.find((m) => m.type === 'claudeDialog').data,
    { mcpServers: [{ name: 'docs', status: 'connected' }], connectorsPending: true, mcpPage: true, mcpActions: true, mcpAuth: true, mcpRemove: true, mcpAdd: true });
  h.x.onMessage({ type: 'claudeDialog', kind: 'status', seq: 8 });
  await settle();
  assert.deepEqual(calls, ['mcpServers', 'statusInfo'], 'the Status dialog reads its own');
  const o = hostOf({ conv: { statusInfo: async () => ({ sections: [], mcpServers: [{ name: 'fs', status: 'connected' }] }) } });
  o.x.onMessage({ type: 'claudeDialog', kind: 'status', page: 'mcp', seq: 9 });
  await settle();
  assert.deepEqual(o.posted.find((m) => m.type === 'claudeDialog').data.mcpServers, [{ name: 'fs', status: 'connected' }]);
  const e = hostOf({ conv: { mcpServers: async () => ({ error: 'Claude Code is not running.' }) } });
  e.x.onMessage({ type: 'claudeDialog', kind: 'status', page: 'mcp', seq: 10 });
  await settle();
  assert.deepEqual((({ data, error }) => ({ data, error }))(e.posted.find((m) => m.type === 'claudeDialog')), { data: null, error: 'Claude Code is not running.' });
  h.x.dispose(); o.x.dispose(); e.x.dispose();
});

test('servers that could not be read still come with Add server where the host adds them, for either way the host reads them', async () => {
  const answerOf = async (x, seq) => { x.onMessage({ type: 'claudeDialog', kind: 'status', page: 'mcp', seq }); await settle(); };
  const e = hostOf({ conv: { mcpServers: async () => ({ error: 'Unsupported: mcp_status' }) } });
  await answerOf(e.x, 1);
  assert.deepEqual((({ type, seq, ...m }) => m)(e.posted.find((m) => m.type === 'claudeDialog')), { kind: 'status', state: 'ready', data: null, error: 'Unsupported: mcp_status', mcpAdd: true });
  const t = hostOf({ conv: { mcpServers: async () => { throw new Error('Claude Code exited.'); } } });
  await answerOf(t.x, 2);
  assert.deepEqual((({ error, mcpAdd }) => ({ error, mcpAdd }))(t.posted.find((m) => m.type === 'claudeDialog')), { error: 'Claude Code exited.', mcpAdd: true });
  const s = hostOf({ conv: { statusInfo: async () => { throw new Error('Unsupported: get_status'); } } });
  await answerOf(s.x, 3);
  assert.deepEqual((({ error, mcpAdd }) => ({ error, mcpAdd }))(s.posted.find((m) => m.type === 'claudeDialog')), { error: 'Unsupported: get_status', mcpAdd: true }, 'through the Status dialog\'s reading too');
  const s2 = hostOf({ conv: { statusInfo: async () => { throw new Error('Unsupported: get_status'); } } });
  s2.x.onMessage({ type: 'claudeDialog', kind: 'status', seq: 4 });
  await settle();
  assert.equal('mcpAdd' in s2.posted.find((m) => m.type === 'claudeDialog'), false, 'not for the Status dialog itself');
  const vscode = createFakeVscode();
  const c = createFakeConversation();
  Object.assign(c, { engine: 'claude', id: 'conv-mcp-none', cwd: '/w/project', readSessionChanges: async () => ({ files: [] }), mcpServers: async () => ({ error: 'Unsupported: mcp_status' }) });
  const posted = [];
  const n = HX.createClaudeExtras({ vscode, conversation: c, post: (m) => posted.push(m) });
  n.onMessage({ type: 'claudeDialog', kind: 'status', page: 'mcp', seq: 5 });
  await settle();
  assert.equal('mcpAdd' in posted.find((m) => m.type === 'claudeDialog'), false, 'none where the host does not add servers');
  e.x.dispose(); t.x.dispose(); s.x.dispose(); s2.x.dispose(); n.dispose();
});

test("the host's changes of the dialog: the servers read again, Sign in with its page opened, the address pasted, Sign out and Remove", async () => {
  const seen = [];
  const conv = {
    mcpServers: async () => ({ mcpServers: [{ name: 'docs', status: 'needs-auth' }], connectorsPending: false }),
    mcpAuthenticate: async (name) => { seen.push(['auth', name]); return { authUrl: 'https://auth.example.com/authorize?x=1', requiresUserAction: true }; },
    mcpClearAuth: async (name) => { seen.push(['clear', name]); return true; },
    mcpSubmitCallback: async (name, u) => { seen.push(['callback', name, u]); return u ? {} : { lastSignInFailed: true }; },
    mcpRemove: async (name, scope) => { seen.push(['remove', name, scope]); return { name, scope }; },
  };
  const h = hostOf({ conv, remoteName: 'ssh-remote' });
  const op = async (seq, kind, fields) => { h.x.onMessage({ type: 'claudeOp', seq, kind, ...fields }); await settle(); return h.posted.find((m) => m.type === 'claudeOpDone' && m.seq === seq); };
  assert.deepEqual((await op(1, 'mcpServers', {})).data, { mcpServers: [{ name: 'docs', status: 'needs-auth' }], connectorsPending: false });
  assert.deepEqual((await op(2, 'mcpAuth', { name: 'docs' })).data, { authUrl: 'https://auth.example.com/authorize?x=1', requiresUserAction: true, localhostRedirectMayFail: true },
    'in a remote window the browser may not reach the program\'s localhost');
  assert.deepEqual(h.vscode.rec.opened, ['https://auth.example.com/authorize?x=1'], 'the sign-in page opens in the browser');
  assert.deepEqual((await op(3, 'mcpCallback', { name: 'docs', url: 'http://localhost:4100/callback?code=1' })).ok, true);
  assert.deepEqual((await op(4, 'mcpCallback', { name: 'docs', url: '' })).data, { lastSignInFailed: true });
  assert.deepEqual((await op(5, 'mcpClearAuth', { name: 'docs' })).data, true);
  assert.deepEqual((await op(6, 'mcpRemove', { name: 'docs', scope: 'user' })).data, { name: 'docs', scope: 'user' });
  assert.deepEqual(seen, [['auth', 'docs'], ['callback', 'docs', 'http://localhost:4100/callback?code=1'], ['callback', 'docs', ''], ['clear', 'docs'], ['remove', 'docs', 'user']]);
  const local = hostOf({ conv: { mcpAuthenticate: async () => ({ authUrl: 'javascript:alert(1)', requiresUserAction: true }) } });
  local.x.onMessage({ type: 'claudeOp', seq: 1, kind: 'mcpAuth', name: 'docs' });
  await settle();
  assert.deepEqual([local.posted.find((m) => m.type === 'claudeOpDone').data.localhostRedirectMayFail, local.vscode.rec.opened], [false, []],
    'a local window offers no box, and an address that is not a web page is not opened');
  const none = hostOf();
  none.x.onMessage({ type: 'claudeOp', seq: 1, kind: 'mcpRemove', name: 'docs', scope: 'user' });
  await settle();
  assert.equal(none.posted.find((m) => m.type === 'claudeOpDone').ok, false, 'a conversation without the call refuses it');
  h.x.dispose(); local.x.dispose(); none.x.dispose();
});

/* ---------- the engine ---------- */

const STATUS = {
  mcpServers: [
    { name: 'claude-vscode', status: 'connected', config: { type: 'sdk', name: 'claude-vscode' }, tools: [{ name: 'getDiagnostics' }] },
    { name: 'docs', status: 'connected', scope: 'local', config: { type: 'http', url: 'https://mcp.example.com/v1/mcp', headers: { Authorization: 'Bearer s3cret-value' } },
      tools: [{ name: 'search', annotations: { readOnly: true } }, { name: 'purge', annotations: { destructive: true, openWorld: true } }], serverInfo: { name: 'docs', version: '1.2.0' } },
    { name: 'notes', status: 'needs-auth', scope: 'user', config: { type: 'sse', url: 'https://notes.example.net/sse' } },
    { name: 'tickets', status: 'failed', scope: 'user', config: { type: 'stdio', command: 'node' }, error: 'spawn ENOENT', error_code: 'spawn_failed' },
    { name: 'claude.ai Drive', status: 'needs-auth', scope: 'claudeai', config: { type: 'claudeai-proxy', id: 'mcprs_1', url: 'https://drive.example.org/mcp' }, neverConnected: true, urlHost: 'drive.example.org' },
    { name: 'stray', status: 'pending' },
  ],
  connectorsPending: true,
};

function engineOf({ answers = {}, runs = [] } = {}) {
  const sent = [];
  let started = 0;
  const proto = {
    closed: false,
    handle() {},
    request(subtype, fields = {}) {
      sent.push({ subtype, ...fields });
      const a = answers[subtype];
      return Promise.resolve().then(() => (typeof a === 'function' ? a(fields) : a === undefined ? {} : a));
    },
  };
  const run = async (command, args, o) => { runs.push({ command, args, cwd: o.cwd, workVar: o.env.WORK_VAR }); return runs.result || { code: 0, stdout: 'Removed MCP server docs from local config\n', stderr: '' }; };
  const ex = EX.createExtras({ run, channels: () => [{ name: 'Work', program: '/opt/claude/bin/claude', args: ['--verbose'], env: { WORK_VAR: 'on' } }], env: { PATH: '/usr/bin' } });
  const c = { id: 'conv-e1', cwd: '/w/project', status: 'idle', channel: () => 'Work', emitOwn() {}, start: async () => { started += 1; wire.onProtocol(proto); } };
  const wire = ex.wire(() => c);
  ex.attach(c);
  return { c, sent, proto, runs, started: () => started };
}

test("the engine lists the servers from mcp_status, starting the program first: configured ones, each with its tools' marks and no header values, its own editor server left out", async () => {
  const e = engineOf({ answers: { mcp_status: STATUS } });
  const r = await e.c.mcpServers();
  assert.equal(e.started(), 1, 'the program was started for it, as the panel\'s dialog starts it');
  assert.deepEqual(e.sent, [{ subtype: 'mcp_status' }]);
  assert.deepEqual(r, { connectorsPending: true, mcpServers: [
    { name: 'docs', status: 'connected', transport: 'http', scope: 'local', urlHost: 'mcp.example.com', authHeader: true, version: '1.2.0',
      tools: [{ name: 'search', readOnly: true }, { name: 'purge', destructive: true }] },
    { name: 'notes', status: 'needs-auth', transport: 'sse', scope: 'user', urlHost: 'notes.example.net' },
    { name: 'tickets', status: 'failed', transport: 'stdio', scope: 'user', error: 'spawn ENOENT', errorCode: 'spawn_failed' },
    { name: 'claude.ai Drive', status: 'needs-auth', transport: 'claudeai-proxy', scope: 'claudeai', urlHost: 'drive.example.org', neverConnected: true },
  ] });
  assert.equal(JSON.stringify(r).includes('s3cret-value'), false, 'the Authorization header\'s value stays in the engine');
  await e.c.mcpServers();
  assert.equal(e.started(), 1, 'a program that runs is asked again');
  const f = engineOf({ answers: { mcp_status: () => { throw new Error('Claude Code did not answer.'); } } });
  assert.deepEqual(await f.c.mcpServers(), { error: 'Claude Code did not answer.' });
  assert.deepEqual(M.serversOf({ mcpServers: [{ name: 'ide', status: 'connected', config: { type: 'stdio', command: 'x' } }] }, { own: ['ide'] }).map((s) => s.name), ['ide'],
    'a configured server of the same name is the user\'s, and stays');
});

test("the engine's own editor server is in none of the lists the user sees, and cannot be turned off: with no other, the dialog says No MCP servers configured", async () => {
  const own = [
    { name: 'claude-vscode', status: 'connected', scope: 'dynamic', tools: [{ name: 'getDiagnostics' }, { name: 'executeCode' }] },
    { name: 'claude-vscode', status: 'connected', scope: 'dynamic', config: { type: 'sdk', name: 'claude-vscode' }, tools: [{ name: 'getDiagnostics' }] },
    { name: 'claude-vscode', status: 'connected', source: 'sdk', config: { type: 'stdio', command: 'x' } },
  ];
  for (const ide of own) {
    const e = engineOf({ answers: { mcp_status: { mcpServers: [ide] }, get_status: { sections: [] }, get_settings: {} } });
    assert.deepEqual(await e.c.mcpServers(), { mcpServers: [], connectorsPending: false }, JSON.stringify(ide));
    assert.deepEqual((await e.c.statusInfo()).mcpServers, [], "the Status dialog's list");
    assert.deepEqual((await e.c.mcpStatus()).mcpServers, [], 'Show MCP Servers and the plugins\' statuses');
    assert.equal(await e.c.mcpToggle('claude-vscode', false).then(() => '', (x) => x.message), 'This session has no MCP server named claude-vscode.');
    assert.equal(await e.c.mcpReconnect('claude-vscode').then(() => '', (x) => x.message), 'This session has no MCP server named claude-vscode.');
    assert.equal(e.sent.some((x) => x.subtype === 'mcp_toggle' || x.subtype === 'mcp_reconnect'), false, 'nothing is sent to turn it off');
  }
  const mine = { name: 'claude-vscode', status: 'connected', scope: 'user', config: { type: 'stdio', command: 'my-ide-server' } };
  assert.deepEqual(M.serversOf({ mcpServers: [mine] }, { own: ['claude-vscode'] }).map((s) => [s.name, s.scope]), [['claude-vscode', 'user']], 'a server of that name the user configured is listed');
  assert.deepEqual(M.withoutOwn({ mcpServers: [mine, own[0]] }, ['claude-vscode']).mcpServers, [mine]);
  const p = opened([]);
  assert.ok(p.box().textContent.includes('No MCP servers configured'));
});

test("the engine's Reconnect, Disable and Enable start the program first, as the panel's dialog does", async () => {
  const e = engineOf({ answers: { mcp_status: STATUS } });
  await e.c.mcpReconnect('docs');
  assert.equal(e.started(), 1);
  await e.c.mcpToggle('docs', false);
  assert.deepEqual(e.sent.map((x) => x.subtype), ['mcp_status', 'mcp_reconnect', 'mcp_status', 'mcp_status', 'mcp_toggle', 'mcp_status']);
  assert.deepEqual(e.sent[4], { subtype: 'mcp_toggle', serverName: 'docs', enabled: false });
  assert.equal(e.started(), 1);
});

test('the engine signs a server in with mcp_authenticate, a connector through the claude.ai connectors page, and refuses a server that does not sign in', async () => {
  const e = engineOf({ answers: { mcp_status: STATUS, mcp_authenticate: { authUrl: 'https://auth.example.com/authorize', requiresUserAction: true } } });
  assert.deepEqual(await e.c.mcpAuthenticate('docs'), { authUrl: 'https://auth.example.com/authorize', requiresUserAction: true });
  assert.deepEqual(e.sent, [{ subtype: 'mcp_status' }, { subtype: 'mcp_authenticate', serverName: 'docs' }]);
  assert.deepEqual(await e.c.mcpAuthenticate('claude.ai Drive'), { authUrl: 'https://claude.ai/customize/connectors', requiresUserAction: true });
  assert.equal(e.sent.filter((x) => x.subtype === 'mcp_authenticate').length, 1, 'nothing is sent for a connector');
  assert.equal(await e.c.mcpAuthenticate('tickets').then(() => '', (x) => x.message), 'Server type "stdio" does not support authentication');
  assert.equal(await e.c.mcpAuthenticate('nope').then(() => '', (x) => x.message), 'Server "nope" not found');
  const f = engineOf({ answers: { mcp_status: STATUS, mcp_authenticate: { error: 'No OAuth metadata at the server.' } } });
  assert.equal(await f.c.mcpAuthenticate('notes').then(() => '', (x) => x.message), 'No OAuth metadata at the server.');
});

test('the engine signs out with mcp_clear_auth and takes a pasted address with mcp_oauth_callback_url; with none, a failed last sign-in is said', async () => {
  const failed = Object.assign(new Error('The last sign-in failed.'), { code: 'mcp_sign_in_failed' });
  const e = engineOf({ answers: { mcp_status: STATUS, mcp_clear_auth: {}, mcp_oauth_callback_url: (f) => { if (!f.callbackUrl) throw failed; return {}; } } });
  assert.equal(await e.c.mcpClearAuth('docs'), true);
  assert.deepEqual(e.sent.slice(-1), [{ subtype: 'mcp_clear_auth', serverName: 'docs' }]);
  assert.equal(await e.c.mcpClearAuth('claude.ai Drive').then(() => '', (x) => x.message), 'Cannot clear authentication for claudeai-proxy servers (uses session cookies)');
  assert.equal(await e.c.mcpClearAuth('tickets').then(() => '', (x) => x.message), 'Server type "stdio" does not support authentication');
  assert.deepEqual(await e.c.mcpSubmitCallback('notes', ' http://localhost:4100/callback?code=1 '), {});
  assert.deepEqual(e.sent.slice(-1), [{ subtype: 'mcp_oauth_callback_url', serverName: 'notes', callbackUrl: 'http://localhost:4100/callback?code=1' }]);
  assert.deepEqual(await e.c.mcpSubmitCallback('notes', ''), { lastSignInFailed: true });
  const g = engineOf({ answers: { mcp_oauth_callback_url: () => { throw failed; } } });
  assert.equal(await g.c.mcpSubmitCallback('notes', 'http://localhost:1/callback').then(() => '', (x) => x.message), 'The last sign-in failed.', 'with an address the failure is said as it is');
  const h = engineOf({ answers: { mcp_oauth_callback_url: { error: 'State mismatch.' } } });
  assert.equal(await h.c.mcpSubmitCallback('notes', 'http://localhost:1/callback').then(() => '', (x) => x.message), 'State mismatch.');
});

test("the engine removes a server with claude mcp remove for its scope, with the conversation's channel in its folder; the program's words when it refuses", async () => {
  const runs = [];
  const e = engineOf({ runs });
  assert.deepEqual(await e.c.mcpRemove('docs', 'local'), { name: 'docs', scope: 'local' });
  assert.deepEqual(runs, [{ command: '/opt/claude/bin/claude', args: ['--verbose', 'mcp', 'remove', '--scope', 'local', '--', 'docs'], cwd: '/w/project', workVar: 'on' }]);
  runs.result = { code: 1, stdout: '', stderr: 'No MCP server named "docs" in local scope\n' };
  assert.equal(await e.c.mcpRemove('docs', 'local').then(() => '', (x) => x.message), 'No MCP server named "docs" in local scope');
  runs.length = 0;
  for (const [name, scope] of [['docs', 'claudeai'], ['--help', 'user'], ['', 'user'], ['a\nb', 'user']]) {
    assert.equal(await e.c.mcpRemove(name, scope).then(() => '', (x) => x.message), 'Not a server Claude Code removes here.', `${JSON.stringify(name)} ${scope}`);
  }
  assert.equal(runs.length, 0, 'nothing runs for those');
  assert.deepEqual(M.removeArgs('plugin-ok_1', 'project'), ['mcp', 'remove', '--scope', 'project', '--', 'plugin-ok_1']);
  assert.ok(['mcpServers', 'mcpAuthenticate', 'mcpClearAuth', 'mcpSubmitCallback', 'mcpRemove'].every((n) => EX.CALLS.includes(n) && typeof e.c[n] === 'function'),
    'a window\'s copy of the conversation has the calls');
});
