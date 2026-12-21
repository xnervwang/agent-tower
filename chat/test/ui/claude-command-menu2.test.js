// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * More of a Claude Code conversation's command menu as Claude Code's panel has it: Clear session under Session; the MCP
 * servers dialog that /mcp and Customize's MCP servers open, with No MCP servers configured, Add server and Learn more
 * about MCP (media/claude-extras.js, src/host/claude-extras.js); /workflows and /tasks opening the agent map with this
 * conversation's card alone while nothing runs in the background; a box the host opens for a pick with the mouse
 * waiting for the click that ends it; Resume session's other names typed with the menu closed; Hide Session History in
 * the sidebar's title bar while its list is open; and a long name cut short in the menu. Codex and OpenCode pages keep
 * what they had.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');
const P = require('../../media/chat.js');
const X = require('../../media/claude-extras.js');
const HX = require('../../src/host/claude-extras');
const sidebarMod = require('../../src/host/chat-sidebar');
const { createFakeVscode } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE_JS = chatText.script();
const CSS = chatText.style();
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const how = { agentName: 'Claude Code' };
const AGENT = [{ name: 'compact', description: 'Clear conversation history but keep a summary in context' }, { name: 'clear', description: 'Clear conversation history and free up context', aliases: ['reset'] }];
const PAGE = [{ name: 'new', description: 'Start a new Claude Code conversation' }, { name: 'history', description: 'Open another conversation of this folder', aliases: ['resume', 'continue'] },
  { name: 'rewind', description: 'Go back to before one of your messages', over: true }, { name: 'bookmarks', description: 'Show your bookmarked responses', over: true },
  { name: 'export', description: 'Save this conversation as Markdown', over: true }];
const CLEAR = { name: 'clear', description: 'Start a new session', icon: 'clear-all', over: true };

/* ---------- Clear session ---------- */

test('Clear session comes under Session after Export session, with Start a new session beside it, once the host offers it, beside the program\'s /clear', () => {
  const session = (page, q = '') => C.slashItems(AGENT, page, q, how).filter((c) => c.section === 'Session').map((c) => [c.label, c.note || '']);
  assert.deepEqual(session(PAGE), [['Rewind', 'Code and conversation'], ['Bookmarks', 'Saved responses'], ['Export session', 'Copy or save as text']], 'none while the host offers none');
  assert.deepEqual(session(PAGE.concat([CLEAR])), [['Rewind', 'Code and conversation'], ['Bookmarks', 'Saved responses'], ['Export session', 'Copy or save as text'], ['Clear session', 'Start a new session']]);
  /* As the panel lists /clear typed: the program's /clear first, typed in full, then Clear session; either runs the
     page's (the program's /clear sent is taken by chat.js bareOver). */
  const typed = C.slashItems(AGENT, PAGE.concat([CLEAR]), 'clear', how);
  assert.deepEqual(typed.filter((c) => c.name === 'clear').map((c) => [c.section, c.label || `/${c.name}`, c.page]), [['Slash Commands', '/clear', false], ['Session', 'Clear session', true]]);
  assert.equal(typed[0].name, 'clear');
  assert.deepEqual(C.slashEnter({ items: typed, index: -1, query: 'clear', moved: false }), { pick: typed.findIndex((c) => c.label === 'Clear session') }, '/clear and Enter with no row lit runs Clear session here');
  assert.equal(session(PAGE.concat([CLEAR])).some(([label]) => label === 'New session'), false, 'New session still waits for words');
  assert.ok(session(PAGE.concat([CLEAR]), 'new').some(([label]) => label === 'New session'));
});

test('/reset finds the program\'s /clear, lit first, as the program names it reset too; Clear session is not found by it, and /reset typed in full runs it', () => {
  const typed = C.slashItems(AGENT, PAGE.concat([{ ...CLEAR, aliases: ['reset'] }]), 'reset', how);
  assert.deepEqual(typed.map((c) => [c.section, c.label || `/${c.name}`, c.page]), [['Slash Commands', '/clear', false]]);
  assert.equal(C.slashLit(typed, 'reset', how), true);
  assert.deepEqual(C.slashEnter({ items: typed, index: -1, query: 'reset', moved: false }), { send: true }, 'sent, the page runs Clear session (chat.js bareOver)');
});

test("an OpenCode page's /clear stays its own slash command, and a Codex page lists no Clear session", () => {
  const oc = C.slashItems([], [{ name: 'clear', description: "OpenCode's own" }], 'clear', { agentName: 'OpenCode' });
  assert.deepEqual(oc.map((c) => [c.section, c.name, !!c.action]), [['Slash Commands', 'clear', false]]);
  const cx = C.slashItems([{ name: 'clear', description: 'Clear the terminal' }], [{ name: 'new', description: 'Start a blank chat' }], 'clear', { agentName: 'Codex' });
  assert.equal(cx.some((c) => c.label === 'Clear session'), false);
  assert.match(INDEX, /if \(engine === 'claude'\) list\.push\(\{ name: 'clear', description: 'Start a new session', icon: 'clear-all', over: true, aliases: \['reset'\] \}\);/, 'the host gives it to a Claude Code page alone');
});

/* ---------- the MCP servers dialog ---------- */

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
  const posted = [];
  const links = [];
  const cl = X.create({ api: { postMessage: (x) => posted.push(x) }, el, icon, tools, spacer, dock, form, input: el('textarea'), modelBtn: el('button'), now: () => Date.now(),
    mode: () => 'default', openLink: (u) => links.push(u), notice() {} });
  const box = () => doc.body.querySelector('.cl-dialog-box');
  const ops = () => posted.filter((m) => m.type === 'claudeOp');
  const answer = (fields) => { const last = ops().slice(-1)[0]; cl.onMessage({ type: 'claudeOpDone', seq: last.seq, kind: last.kind, ...fields }); };
  const fill = (data) => { const ask = posted.filter((m) => m.type === 'claudeDialog').slice(-1)[0]; cl.onMessage({ type: 'claudeDialog', kind: 'status', seq: ask.seq, state: 'ready', data }); };
  return { doc, cl, posted, links, box, ops, answer, fill };
}
const settle = () => new Promise((r) => setTimeout(r, 0));
const STATUS = { sections: [{ title: 'Session', rows: [{ label: 'Version', value: '2.1.347' }] }], settingsErrors: [] };

test('/mcp opens a dialog titled MCP servers with the MCP servers alone; with none it says No MCP servers configured, with Add server and Learn more about MCP', () => {
  const p = page();
  p.cl.openMcp();
  assert.equal(p.box().querySelector('.cl-dialog-title').textContent, 'MCP servers');
  assert.equal(p.box().getAttribute('aria-label'), 'MCP servers');
  assert.equal(p.box().querySelector('.cl-dialog-message').textContent, 'Loading MCP servers…');
  assert.deepEqual(p.posted.filter((m) => m.type === 'claudeDialog').map(({ seq, ...m }) => m), [{ type: 'claudeDialog', kind: 'status', page: 'mcp' }], "it reads the Status dialog's MCP servers page");
  p.fill({ ...STATUS, mcpServers: [], mcpActions: true, mcpAdd: true });
  const text = p.box().textContent;
  assert.ok(text.includes('No MCP servers configured'));
  assert.ok(!text.includes('Version') && !text.includes('Session'), 'none of the Status dialog\'s other sections');
  const add = p.box().querySelector('.cl-hook-add');
  assert.equal(add.textContent, 'Add server');
  assert.equal(add.querySelector('.codicon-add') !== null, true, 'with its + mark');
  const link = p.box().querySelector('.cl-link');
  assert.equal(link.textContent, 'Learn more about MCP');
  link.fire('click');
  assert.deepEqual(p.links, ['https://code.claude.com/docs/en/mcp']);
});

test('a list of servers shows each under its scope with its state, its buttons on its page, with Add server in the title bar; without the host\'s Add server there is none', () => {
  const p = page();
  p.cl.openMcp();
  p.fill({ ...STATUS, mcpServers: [{ name: 'docs-search', status: 'connected', scope: 'user', tools: 3 }, { name: 'tickets', status: 'failed', error: 'spawn ENOENT' }], mcpActions: true, mcpAdd: true });
  assert.deepEqual(p.box().querySelectorAll('.cl-mcp-scope').map((n) => n.textContent), ['User (1)', 'Other (1)']);
  assert.deepEqual(p.box().querySelectorAll('.cl-mcp-row').map((n) => n.textContent), ['docs-search ✓Connected', 'tickets ✗Failed']);
  assert.deepEqual(p.box().querySelectorAll('.cl-action').map((b) => b.textContent).filter((t) => t !== 'Add server'), [], 'the buttons are on a server\'s page (claude-mcp-dialog.test.js)');
  assert.equal(p.box().querySelector('.cl-dialog-head-slot').querySelector('.cl-hook-add').textContent, 'Add server', 'beside the title, as the panel has it over a list');
  const q = page();
  q.cl.openMcp();
  q.fill({ ...STATUS, mcpServers: [] });
  assert.equal(q.box().querySelector('.cl-hook-add'), null, 'a host that cannot add one offers no Add server');
  const s = page();
  s.cl.onMessage({ type: 'claudeOpenDialog', kind: 'status' });
  s.fill({ ...STATUS, mcpServers: [{ name: 'docs-search', status: 'connected' }], mcpAdd: true });
  assert.equal(s.box().querySelector('.cl-dialog-title').textContent, 'Status', 'the Status dialog is as it was');
  assert.ok(s.box().textContent.includes('Version'));
  assert.equal(s.box().querySelector('.cl-hook-add'), null);
});

test('Add server: the form adds a command or a URL for the scope picked with claude mcp add, then the list says so; a field that is not right says why', async () => {
  const p = page();
  p.cl.openMcp();
  p.fill({ ...STATUS, mcpServers: [], mcpAdd: true });
  p.box().querySelector('.cl-hook-add').fire('click');
  assert.equal(p.doc.body.querySelector('.cl-step-title').textContent, 'Add MCP server');
  assert.ok(p.box().querySelectorAll('.cl-link').some((a) => a.textContent === 'Learn more about MCP'), 'the form ends with Learn more about MCP');
  const field = (key) => p.box().querySelectorAll('.cl-input').find((n) => n.id === `cl-hook-field-${key}`);
  const choice = (id) => p.box().querySelectorAll('select').find((n) => n.id === id);
  assert.deepEqual(choice('cl-mcp-transport').querySelectorAll('option').map((o) => o.textContent), ['stdio', 'HTTP', 'SSE']);
  assert.deepEqual(choice('cl-mcp-scope').querySelectorAll('option').map((o) => o.textContent), ['Local', 'User', 'Project']);
  assert.equal(field('mcp-name').placeholder, 'example-tools');
  const submit = () => p.box().querySelectorAll('.cl-action').find((b) => b.textContent === 'Add server' || b.textContent === 'Adding…').fire('click');
  submit();
  assert.equal(p.box().textContent.includes('Server name is required.'), true);
  assert.equal(p.ops().length, 0, 'nothing is sent');
  field('mcp-name').value = 'docs-search';
  field('mcp-name').fire('input');
  field('mcp-command').value = 'npx -y "@example/docs server"';
  field('mcp-command').fire('input');
  field('mcp-args').value = '--port\n\n4100';
  field('mcp-args').fire('input');
  field('mcp-env').value = 'DOCS_TOKEN=abcd1234';
  field('mcp-env').fire('input');
  choice('cl-mcp-scope').value = 'project';
  choice('cl-mcp-scope').fire('change');
  assert.ok(p.box().textContent.includes('Saved to .mcp.json'), 'the project scope says where it goes');
  submit();
  assert.deepEqual(p.ops().map(({ seq, type, ...m }) => m), [{ kind: 'mcpAdd', name: 'docs-search', scope: 'project',
    config: { transport: 'stdio', command: 'npx', args: ['-y', '@example/docs server', '--port', '4100'], env: ['DOCS_TOKEN=abcd1234'] } }]);
  assert.ok(p.box().querySelectorAll('.cl-action').some((b) => b.textContent === 'Adding…' && b.disabled));
  p.answer({ ok: true, data: { name: 'docs-search', scope: 'project' } });
  await settle();
  assert.equal(p.doc.body.querySelector('.cl-step-title'), null, 'back on the list');
  assert.equal(p.box().querySelector('.cl-done').textContent, 'Added docs-search to project config. It will be available in new sessions.');

  p.box().querySelector('.cl-hook-add').fire('click');
  choice('cl-mcp-transport').value = 'http';
  choice('cl-mcp-transport').fire('change');
  field('mcp-name').value = 'remote';
  field('mcp-name').fire('input');
  field('mcp-url').value = 'https://mcp.example.com/mcp';
  field('mcp-url').fire('input');
  field('mcp-headers').value = 'no colon here';
  field('mcp-headers').fire('input');
  submit();
  assert.ok(p.box().textContent.includes('Headers must be "Header-Name: value" (line 1).'));
  field('mcp-headers').value = 'Authorization: Bearer x';
  field('mcp-headers').fire('input');
  submit();
  assert.deepEqual(p.ops().slice(-1).map(({ seq, type, ...m }) => m), [{ kind: 'mcpAdd', name: 'remote', scope: 'local', config: { transport: 'http', url: 'https://mcp.example.com/mcp', headers: ['Authorization: Bearer x'] } }]);
  p.answer({ ok: false, error: { message: 'MCP server remote already exists in local config' } });
  await settle();
  assert.ok(p.box().textContent.includes('MCP server remote already exists in local config'), "the program's words, on the form");
  assert.equal(p.doc.body.querySelector('.cl-step-title').textContent, 'Add MCP server');
});

test('the form\'s fields read as the panel\'s form reads them', () => {
  assert.deepEqual(X.mcpAddOf({ name: 'bad name', command: 'x' }), { problem: 'mcp-name', error: 'Invalid name bad name. Names can only contain letters, numbers, hyphens, and underscores.' });
  assert.deepEqual(X.mcpAddOf({ name: 'a', transport: 'stdio', command: '  ' }), { problem: 'mcp-command', error: 'Command is required.' });
  assert.deepEqual(X.mcpAddOf({ name: 'a', command: 'node', env: 'OK=1\n=nokey' }), { problem: 'mcp-env', error: 'Environment variables must be KEY=value (line 2).' });
  assert.deepEqual(X.mcpAddOf({ name: 'a', transport: 'sse', url: '' }), { problem: 'mcp-url', error: 'URL is required.' });
  assert.deepEqual(X.mcpAddOf({ name: 'a', command: "python3 'my server.py'", env: ' K = v ' }).server,
    { name: 'a', scope: 'local', config: { transport: 'stdio', command: 'python3', args: ['my server.py'], env: ['K=v'] } });
  assert.deepEqual(X.commandWords('a "b c" \'d e\' f'), ['a', 'b c', 'd e', 'f']);
});

test("the host's MCP servers: Add server offered with an adder, and mcpAdd runs it for the conversation's folder and channel", async () => {
  const vscode = createFakeVscode();
  const c = createFakeConversation();
  c.engine = 'claude';
  c.id = 'conv-9';
  c.cwd = '/w/project';
  c.readSessionChanges = async () => ({ files: [] });
  c.statusInfo = async () => ({ ...STATUS, mcpServers: [] });
  c.options = () => [{ id: 'channel', value: 'Work' }];
  const posted = [];
  const added = [];
  const x = HX.createClaudeExtras({ vscode, conversation: c, post: (m) => posted.push(m), addMcpServer: async (o) => { added.push(o); return { name: o.name, scope: o.scope }; } });
  x.onMessage({ type: 'claudeDialog', kind: 'status', seq: 3 });
  await settle(); await settle();
  assert.equal(posted.find((m) => m.type === 'claudeDialog').data.mcpAdd, true);
  x.onMessage({ type: 'claudeOp', seq: 4, kind: 'mcpAdd', name: 'docs-search', scope: 'user', config: { transport: 'http', url: 'https://mcp.example.com/mcp', headers: [] } });
  await settle(); await settle();
  assert.deepEqual(added, [{ name: 'docs-search', scope: 'user', config: { transport: 'http', url: 'https://mcp.example.com/mcp', headers: [] }, cwd: '/w/project', channel: 'Work' }]);
  assert.deepEqual(posted.filter((m) => m.type === 'claudeOpDone').map(({ type, ...m }) => m), [{ seq: 4, kind: 'mcpAdd', ok: true, data: { name: 'docs-search', scope: 'user' } }]);
  const y = HX.createClaudeExtras({ vscode, conversation: c, post: (m) => posted.push(m) });
  y.onMessage({ type: 'claudeDialog', kind: 'status', seq: 5 });
  await settle(); await settle();
  assert.equal('mcpAdd' in posted.filter((m) => m.type === 'claudeDialog' && m.seq === 5)[0].data, false, 'none without an adder');
  x.dispose(); y.dispose();
  assert.match(PAGE_JS, /own\(\{ name: 'mcp', description: 'Configure Model Context Protocol servers', icon: 'server', over: true, run: \(\) => \{ if \(CL\) CL\.openMcp\(\); \} \}\);/,
    "the command menu's MCP servers and /mcp open it");
  assert.match(INDEX, /addMcpServer: \(o\) => claudeMcpAdd\.add\(o\)/);
});

/* ---------- the agent map with nothing in the background ---------- */

test('/workflows and /tasks open the agent map also while nothing runs in the background: this conversation\'s card alone, its dot as the conversation is', () => {
  assert.deepEqual(C.soloMap({ title: 'Fix the parser', status: 'idle' }), { type: 'agentMap', shown: true, me: { title: 'Fix the parser', dot: 'stopped' }, background: [], detached: [], runs: [], subagents: [] });
  assert.equal(C.soloMap({ status: 'waiting' }).me.dot, 'waiting');
  assert.equal(C.soloMap({ status: 'busy' }).me.dot, 'working');
  assert.equal(C.soloMap(null).me.dot, 'stopped');
  assert.equal(C.mapDot(C.soloMap({ status: 'idle' })), 'idle', 'its dot is the quiet one');
  assert.equal(C.mapSummary(C.soloMap({ status: 'idle' }), 'Claude Code'), '');
  assert.match(PAGE_JS, /function openMap\(\) \{\n\s*if \(MV\) \{ setMapView\(true\); return; \}\n\s*if \(bgEl\.hidden\) \{ soloOpen = true; drawMap\(\); \}\n\s*if \(!bgEl\.hidden\) bgEl\.open = true;\n\s*\}/);
  assert.match(PAGE_JS, /const shown = shownMap\(agentMap\);\n\s*const m = C\.pillMap\(shown, inTurn, head\);\n(?:\s*\/\*[^]*?\*\/\n)?\s*bgEl\.toggleAttribute\('data-turn-only', [^\n]+\);\n\s*paintMap\(m \|\| \(soloOpen \? C\.soloMap\(head\) : null\), !m\);\n\s*\}/);
  assert.match(PAGE_JS, /function paintMap\(m, solo\) \{\n\s*bgEl\.hidden = !m;\n\s*bgEl\.classList\.toggle\('solo', solo && !!m\);/);
  assert.match(PAGE_JS, /if \(!bgEl\.open\) \{\n\s*if \(soloOpen\) \{ soloOpen = false; drawMap\(\); \}/, 'it goes once closed');
  assert.match(PAGE_JS, /else if \(waitsChanged\) drawMap\(\);\n\s*else if \(soloOpen\) drawMap\(\);/, 'its dot follows the conversation while open');
  assert.match(CSS, /#background\.solo > summary \{\n\s*display: none;\n\}/, 'no pill under the box meanwhile');
  assert.equal(PAGE_JS.includes('Nothing is running in the background in this session.'), false, 'no line in its place any more');
  assert.match(PAGE_JS, /openTasks: \(\) => openAfterPick\(openMap\),/);
});

test('a box the host opens for a pick with the mouse (/tasks) waits for the click that ends the pick, however soon the host answers', () => {
  const src = PAGE_JS.match(/\n {2}(let clickToCome = null;\n[\s\S]*?function openAfterPick\(open\) \{\n[\s\S]*?\n {2}\})/)[1];
  const listeners = [];
  const timers = [];
  const opened = [];
  // eslint-disable-next-line no-new-func
  const f = new Function('document', 'setTimeout', `${src}\nreturn { awaitClick, openAfterPick };`)({ addEventListener: (type, fn, o) => listeners.push({ type, fn, o }) }, (fn, ms) => timers.push({ fn, ms }));
  f.awaitClick();
  /* The pick's mousedown has returned; the host's answer comes before the mouse goes up. */
  f.openAfterPick(() => opened.push('tasks'));
  assert.deepEqual(opened, [], 'not under the click to come');
  listeners[0].fn();
  timers.find((t) => t.ms === 0).fn();
  assert.deepEqual(opened, ['tasks']);
  f.openAfterPick(() => opened.push('again'));
  assert.deepEqual(opened, ['tasks', 'again'], 'once the click is over, at once');
  timers.find((t) => t.ms === 1000).fn();
  assert.deepEqual(opened, ['tasks', 'again'], 'and only once');
});

/* ---------- Resume session's other names with the menu closed ---------- */

test('/continue and /resume sent with the menu closed open Resume session; an OpenCode or Codex page\'s commands, with no other names, are as before', () => {
  const resume = { name: 'history', aliases: ['resume', 'continue'], run() {} };
  const page = [{ name: 'model', over: true, run() {} }, resume, { name: 'permissions', aliases: ['allowed-tools'], over: true, run() {} }];
  assert.equal(P.bareOver('/continue', page), resume);
  assert.equal(P.bareOver(' /resume ', page), resume);
  assert.equal(P.bareOver('/allowed-tools', page), page[2]);
  assert.equal(P.bareOver('/continue now', page), null, 'with words after it, it goes to the program');
  assert.equal(P.bareOver('/contin', page), null, 'part of a name runs nothing');
  assert.equal(P.bareOver('/history', page), null, 'by its name, a command that stands in for none goes as typed, as before');
  const other = [{ name: 'new', run() {} }, { name: 'mcp', run() {} }, { name: 'export', over: true, run() {} }];
  assert.equal(P.bareOver('/new', other), null);
  assert.equal(P.bareOver('/mcp', other), null);
  assert.equal(P.bareOver('/export', other), other[2]);
});

/* ---------- Hide Session History ---------- */

test("the sidebar's history button is Hide Session History while its list is open, and Session History again once it closes", () => {
  const vscode = createFakeVscode();
  const ctx = () => vscode.rec.commands.filter((c) => c[0] === 'setContext' && c[1] === sidebarMod.HISTORY).map((c) => c[2]);
  const sb = sidebarMod.createChatSidebar({ vscode, editor: { resolveCustomEditor: async () => {} }, uriOf: (id) => vscode.Uri.file(`/${id}`), tabOf: () => null });
  const heard = new Set();
  let gone = null;
  const view = { webview: { html: '', options: {}, cspSource: '', asWebviewUri: (u) => u, postMessage: async () => true, onDidReceiveMessage: (fn) => { heard.add(fn); return { dispose: () => heard.delete(fn) }; } },
    visible: true, onDidChangeVisibility: () => ({ dispose() {} }), onDidDispose: (fn) => { gone = fn; return { dispose() {} }; }, show() {} };
  sb.provider.resolveWebviewView(view);
  const say = (m) => { for (const fn of [...heard]) fn(m); };
  assert.deepEqual(ctx(), [], 'nothing is set before the list first opens: the history button is Session History');
  say({ type: 'historyOpen' });
  assert.equal(sb.historyOpen(), true);
  say({ type: 'historyClose' });
  say({ type: 'historyOpen' });
  say({ type: 'historyReady' });
  assert.deepEqual(ctx(), ['open', 'closed', 'open', 'closed'], 'a page loaded again starts with its list closed');
  sb.noteHistory({ type: 'historyOpen' });
  assert.equal(sb.historyOpen(), true, "the conversation's page in the view says so through its own listener");
  gone();
  assert.deepEqual(ctx().slice(-2), ['open', 'closed'], 'and so once the view goes');
  sb.dispose();

  const c = PKG.contributes;
  assert.deepEqual(c.commands.filter((x) => x.command === 'agentTower.chat.hideHistory'), [{ command: 'agentTower.chat.hideHistory', title: 'Hide Session History', category: 'Agent Tower', icon: '$(history)' }]);
  assert.deepEqual(c.commands.filter((x) => x.command === 'agentTower.chat.showHistory').map((x) => x.title), ['Session History'], 'and Session History while it is closed, as Claude Code\'s sidebar names it');
  const bar = (id) => c.menus['view/title'].filter((m) => m.command === id).map((m) => m.when);
  assert.deepEqual(bar('agentTower.chat.showHistory'), ['(view == agentTower.chat.sidebar || view == agentTower.chat.sidebarSecondary) && agentTower.chat.sidebarHistory != open && isWorkspaceTrusted && !agentTower.chat.sidebarSignIn'],
    'not while the view shows Codex\'s sign-in page (codex-cmds-tabsignin.test.js)');
  assert.deepEqual(bar('agentTower.chat.hideHistory'), ['(view == agentTower.chat.sidebar || view == agentTower.chat.sidebarSecondary) && agentTower.chat.sidebarHistory == open && isWorkspaceTrusted']);
  assert.match(INDEX, /registerCommand\(`\$\{brand\.prefix\}\.hideHistory`, \(\) => \{\n\s*const webview = sidebar\.webview\(\);\n\s*if \(!webview \|\| !sidebar\.historyOpen\(\)\) return false;\n\s*return history\.show\(webview, \{ at: 'top', toggle: true \}\);/,
    'it closes the open list, and does nothing when none is open');
});

/* ---------- a long name ---------- */

test('a command name too long for the row is cut with an ellipsis on a Claude Code page, as the panel cuts it, so the list does not scroll sideways', () => {
  assert.match(CSS, /body\[data-agent="Claude Code"\] #menu\[data-kind="slash"\] \.menu-name \{\n\s*flex-shrink: 1;\n\s*overflow: hidden;\n\s*white-space: nowrap;\n\s*text-overflow: ellipsis;\n\}/);
  assert.match(CSS, /\.menu-name \{\n\s*flex: none;\n\}/, 'every other menu, Codex\'s and OpenCode\'s, as before');
  assert.match(CSS, /\.menu-item\.panel \.menu-name \{\n\s*min-width: 7\.5em;\n\}/, 'the name column keeps its width');
});

/* ---------- the Slash commands dialog starts no program ---------- */

test('the Slash commands dialog asks for the skills from a program that runs, as /help opens it on the panel; the Skills dialog still starts one', async () => {
  const SD = fs.readFileSync(path.join(ROOT, 'media', 'claude-slash-dialog.js'), 'utf8');
  assert.match(SD, /post\(\{ type: 'claudeDialog', kind: 'skills', seq: d\.seq, start: false \}\);/);
  assert.match(SD, /post\(\{ type: 'claudeDialog', kind: 'skills', seq: d\.seq, again: true, start: false \}\);/);
  const vscode = createFakeVscode();
  const c = createFakeConversation();
  c.engine = 'claude';
  c.id = 'conv-11';
  c.readSessionChanges = async () => ({ files: [] });
  const asked = [];
  c.skillsInfo = async (o) => { asked.push(o === undefined ? 'start' : o); return { skills: [] }; };
  const posted = [];
  const x = HX.createClaudeExtras({ vscode, conversation: c, post: (m) => posted.push(m) });
  x.onMessage({ type: 'claudeDialog', kind: 'skills', seq: 1, start: false });
  x.onMessage({ type: 'claudeDialog', kind: 'skills', seq: 2 });
  await settle(); await settle();
  assert.deepEqual(asked, [{ start: false }, 'start'], "the dialog's ask starts no program; /skills' does");
  assert.deepEqual(posted.filter((m) => m.type === 'claudeDialog').map((m) => [m.seq, m.data]), [[1, { skills: [] }], [2, { skills: [] }]]);
  x.dispose();
});
