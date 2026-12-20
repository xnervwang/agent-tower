// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Six parts of a Codex page that match Codex's own page or the Claude Code panel:
 *   the rail's list   a row's hover holds the first 220 characters of its message, cut there with no ellipsis
 *                     (media/composer.js railRowTip)
 *   a speed           turned on or off by its / command or from the Speed rows shows no note, as in Codex's composer; a
 *                     refusal from Codex shows one (src/host/codex-composer.js setSpeed)
 *   MCP servers       in the Codex Settings tab a server's row shows its name and state and no command line, the rows
 *                     config.toml's servers and then the plugins' servers, each group by name, and Add server is
 *                     Codex's secondary button at the size of Codex's toolbar buttons
 *                     (media/codex-settings.js and .css)
 *   the header        in a tab a Codex conversation's title is the Claude Code panel's title button, which renames the
 *                     conversation through the page's /rename, and a Codex sub-agent's title is a heading
 *                     (src/ui/chat-panel.js, src/ui/claude-page-head.js)
 *   /approve's list   each denied action above the reason it was denied, each on one line cut with an ellipsis, the
 *                     action in the page's font (media/codex-composer.css)
 *   the toasts        "Link copied!" with no close button, the other notes with theirs (media/codex-mcp-reauth.js)
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');
const S = require('../../media/codex-settings.js');
const X = require('../../src/host/codex-composer');
const claudePageHead = require('../../src/ui/claude-page-head');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const { Doc } = require('./home-dom');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
/* Runs up to `n` turns of the event loop until `ok()` holds and returns whether it did. The fakes below answer at
   once. */
const turns = async (ok, n = 500) => { for (let i = 0; i < n && !ok(); i++) await new Promise((r) => setImmediate(r)); return ok(); };
const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* The declarations of the top-level rule `sel` of `css`, or null. */
const rule = (css, sel) => { const m = new RegExp(`(?:^|\\n)${quoted(sel)} \\{\\n([^}]*)\\}`).exec(css); return m ? m[1] : null; };

/* ---- the rail's list ---- */

test("the hover on a row in the rail's list shows the first 220 characters of its message, cut there with no ellipsis", () => {
  assert.equal(C.RAIL_TIP_CHARS, 220);
  const long = `${'x'.repeat(219)}yz${'w'.repeat(60)}`;
  assert.deepEqual(C.railRowTip('10:02', long), [['cx-tip-sub', '10:02'], ['cx-tip-main', `${'x'.repeat(219)}y`]]);
  assert.equal(C.railRowTip('', 'a'.repeat(500))[1][1].length, 220, '220 characters, none added');
  assert.doesNotMatch(C.railRowTip('', 'a'.repeat(500))[1][1], /…|\.\.\.$/);
  assert.equal(C.railRowTip('', 'b'.repeat(220))[1][1], 'b'.repeat(220), 'a message of 220 characters shown in full');
  assert.equal(C.railRowTip('', 'short one')[1][1], 'short one');
});

/* ---- speed ---- */

function composerOn(engine) {
  const posts = [];
  const vscode = { Uri: { file: (p) => ({ fsPath: p }) }, window: {} };
  const c = X.createCodexComposer({ conversation: { id: 'c1', cwd: '/w' }, engine: () => engine, post: (m) => posts.push(m), vscode });
  return { c, posts };
}

test('turning a speed on or off from / or from the Speed rows shows no note, as in Codex\'s composer; a refusal shows one', async () => {
  const set = [];
  let selected = null;
  const engine = {
    serviceTiers: async () => ({ available: true, selected, tiers: [{ id: 'ultrafast', name: 'Ultrafast', description: 'The fastest available responses' }] }),
    setServiceTier: async (o) => { set.push(o.tier); selected = o.tier; return {}; },
  };
  const { c, posts } = composerOn(engine);
  const speeds = () => posts.filter((m) => m.type === 'codexSpeeds');
  const notes = () => posts.filter((m) => m.type === 'note').map((m) => m.text);
  try {
    c.onMessage({ type: 'codexReady' });
    assert.ok(await turns(() => speeds().some((m) => m.available)), 'the speeds are read once the page is there');
    assert.ok(c.runs('ultrafast'), '/ultrafast is a command of the page');
    await c.run('ultrafast');
    assert.deepEqual(set, ['ultrafast'], '/ultrafast turns it on');
    assert.ok(await turns(() => speeds().some((m) => m.selected === 'ultrafast')), 'the speeds read again');
    await c.run('ultrafast');
    assert.deepEqual(set, ['ultrafast', null], 'the same command again goes back to standard speed');
    c.onMessage({ type: 'codexSpeed', tier: 'ultrafast' });
    assert.ok(await turns(() => set.length === 3), 'a Speed row turns it on');
    c.onMessage({ type: 'codexSpeed', tier: null });
    assert.ok(await turns(() => set.length === 4), 'Standard turns it off');
    await turns(() => false, 50);
    assert.deepEqual(notes(), [], 'no note at the top of the page as a speed goes on or off');
    engine.setServiceTier = async () => { throw new Error('not for this sign-in'); };
    await c.run('ultrafast');
    assert.deepEqual(notes(), ['Codex did not change its speed: not for this sign-in'], 'a refusal shows a note');
  } finally { c.dispose(); }
  assert.doesNotMatch(read('src', 'host', 'codex-composer.js'), /speed is on for Codex|back to standard speed\./, 'neither of the old notes is left');
});

/* ---- MCP servers in the Codex Settings tab ---- */

/* The Settings page on the stand-in DOM, and a way to give it a message from the host. */
function settingsPage() {
  const doc = new Doc();
  for (const id of ['nav', 'main']) { const e = doc.createElement(id === 'nav' ? 'nav' : 'main'); e.id = id; doc.body.append(e); }
  const listeners = [];
  const win = {
    document: doc,
    navigator: { platform: 'Linux x86_64' },
    Node: { [Symbol.hasInstance]: (x) => !!x && (x.nodeType === 1 || x.nodeType === 3) },
    acquireVsCodeApi: () => ({ postMessage() {} }),
    addEventListener: (type, fn) => listeners.push({ type, fn }),
    crypto: { randomUUID: () => '00000000-0000-4000-8000-000000000000' },
  };
  doc.defaultView = win;
  S.run(win);
  const say = (data) => { for (const l of listeners.filter((x) => x.type === 'message')) l.fn({ data }); };
  return { say, main: doc.getElementById('main') };
}

const SERVERS = [
  { name: 'ledger', configured: true, enabled: true, command: '/usr/local/bin/node', args: ['/srv/ledger-mcp.js'], status: 'connected', tools: [{ name: 'a' }, { name: 'b' }] },
  { name: 'broken', configured: true, enabled: true, command: '/nonexistent/server', args: [], status: 'failed', toolsError: 'No such file or directory', tools: [] },
  { name: 'late_one', configured: true, enabled: true, command: '/usr/local/bin/node', args: ['/srv/ledger-mcp.js'], status: 'connected', tools: [{ name: 'a' }] },
  { name: 'off_one', configured: true, enabled: false, url: 'https://mcp.example.com/sse', tools: [] },
  { name: 'work_plan', configured: false, enabled: true, status: 'connected', tools: [] },
  { name: 'Alpha', configured: false, enabled: true, status: 'connected', tools: [] },
];

test("MCP servers: each server's row shows its name and state and no command line, and the rows are config.toml's servers and then the plugins' servers, each group by name, as on Codex's page", () => {
  const p = settingsPage();
  p.say({ type: 'show', section: 'mcp' });
  p.say({ type: 'section', section: 'mcp', data: { servers: SERVERS, can: { writeMcpServer: true } } });
  const rows = p.main.querySelectorAll('.row');
  const titled = rows.filter((r) => r.querySelector('.row-title')).map((r) => ({
    name: r.querySelector('.row-title').textContent, lines: r.querySelectorAll('.row-desc').map((d) => d.textContent), mono: r.querySelectorAll('.row-desc.mono').length }));
  assert.deepEqual(titled.map((r) => r.name), ['broken', 'late_one', 'ledger', 'off_one', 'Alpha', 'work_plan'],
    "config.toml's servers by name whatever their state, then those of plugins by name");
  for (const r of titled) {
    assert.equal(r.mono, 0, `${r.name}: no command line`);
    assert.equal(r.lines.length, 1, `${r.name}: one line, its state`);
    assert.doesNotMatch(r.lines.join('\n'), /\/usr\/local\/bin\/node|\/nonexistent\/server|https:\/\/mcp\.example\.com/, `${r.name}: no part of its launch command or URL`);
  }
  assert.deepEqual(titled.map((r) => r.lines[0]), ['Failed: No such file or directory', 'Connected · 1 tool', 'Connected · 2 tools', 'Disabled', 'Connected · 0 tools', 'Connected · 0 tools'],
    "the state the page shows for the conversation's servers");
  assert.deepEqual(S.serverGroups([{ name: 'b', configured: true }, { name: 'B', configured: true }, { name: 'a', configured: true }]).mine.map((s) => s.name), ['B', 'a', 'b'],
    'by the names\' characters, as Codex\'s page sorts them');
});

test("MCP servers: Add server is Codex's secondary button in its toolbar size, the text colour at 5% and no edge", () => {
  const p = settingsPage();
  p.say({ type: 'show', section: 'mcp' });
  p.say({ type: 'section', section: 'mcp', data: { servers: SERVERS, can: { writeMcpServer: true } } });
  const add = p.main.querySelectorAll('button').find((b) => b.textContent === 'Add server');
  assert.ok(add, 'Add server in the heading of Servers');
  assert.equal(add.className, 'secondary add');
  const css = read('media', 'codex-settings.css');
  const body = rule(css, '.secondary.add');
  assert.ok(body, 'a rule of its own');
  for (const decl of ['height: 28px;', 'padding: 0 8px;', 'border: 1px solid transparent;', 'border-radius: 10px;',
    'background: color-mix(in srgb, var(--vscode-foreground) 5%, transparent);', 'color: var(--vscode-foreground);', 'font-size: 12px;', 'line-height: 18px;']) {
    assert.ok(body.includes(decl), `${decl} (Codex's secondary button in its toolbar size)`);
  }
  assert.match(rule(css, '.secondary.add:hover:not(:disabled)') || '', /background: color-mix\(in srgb, var\(--vscode-foreground\) 10%, transparent\);/, '10% under the pointer');
  assert.ok(css.indexOf('\n.secondary.add {') > css.indexOf('\n.secondary, .danger {'), 'after the secondary buttons\' rule, which it overrides');
});

/* ---- the header ---- */

function htmlOf(engine, extra = {}) {
  const panel = createFakePanel();
  const conversation = Object.assign(createFakeConversation({ turns: [] }), { engine }, extra);
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
  try { return panel.webview.html; } finally { chat.dispose(); }
}
const headOf = (engine, extra) => (/<header id="pageHead"[\s\S]*?<\/header>\n/.exec(htmlOf(engine, extra)) || [''])[0];

test("a Codex conversation in a tab has the Claude Code panel's title button, \"Untitled\" before it has a title; a sub-agent's title is a heading", () => {
  const codex = headOf('codex');
  assert.equal(codex, claudePageHead.html(), "the Claude Code page's header: the title a button that renames it");
  assert.match(codex, /<div class="title-group"><button class="title-text" type="button" title="Untitled" aria-description="Rename session"><span class="title-inner">Untitled<\/span><svg class="title-edit"/);
  assert.doesNotMatch(codex, /<h1 class="page-title">/);
  assert.equal(headOf('codex', { parent: () => ({ id: 'thr_parent', title: 'Import the refunds' }) }), claudePageHead.heading(),
    "a sub-agent's page has the sub-agent's name as its heading and no Rename (codex-chrome.js)");
  assert.equal(headOf('claude'), claudePageHead.html(), "a Claude Code page's as it was");
  assert.equal(headOf('opencode'), claudePageHead.html(), "an OpenCode page has the title button too");
});

test("the title button sends the new title to the host as /rename, which renames the Codex conversation through Codex", async () => {
  const panel = createFakePanel();
  const conversation = Object.assign(createFakeConversation({ turns: [] }), { engine: 'codex' });
  const ran = [];
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {},
    runPageCommand: (name, text) => { ran.push([name, text]); } });
  try {
    panel.fromPage({ type: 'pageCommand', name: 'rename', text: 'Refund import' });
    assert.ok(await turns(() => ran.length > 0));
    assert.deepEqual(ran, [['rename', 'Refund import']]);
  } finally { chat.dispose(); }
  const PAGE = chatText.script();
  assert.match(PAGE, /const PH = pageHead && window\.ClaudePageHead \? window\.ClaudePageHead\.create\(\{ head: pageHead, rename: \(title\) => api\.postMessage\(\{ type: 'pageCommand', name: 'rename', text: title \}\) \}\) : null;/,
    'the page builds the title button on every page whose header has one');
  assert.match(read('index.js'), /if \(name === 'rename'\) return vscode\.commands\.executeCommand\(`\$\{brand\.prefix\}\.renameConversation`, entry\.id, typeof text === 'string' \? text : undefined\);/,
    'the host renames with the title given, with no box to ask for it');
});

/* ---- /approve's list ---- */

test("/approve's rows have two lines, as Codex's menu rows do: the denied action above the reason, each line cut with an ellipsis, the action in the page's font", () => {
  const css = read('media', 'codex-composer.css');
  const body = rule(css, '.menu-item.approve .menu-name,\n.menu-item.approve .menu-desc');
  assert.ok(body, 'one rule for the two lines');
  for (const decl of ['max-width: 100%;', 'overflow: hidden;', 'text-overflow: ellipsis;', 'white-space: nowrap;']) assert.ok(body.includes(decl), decl);
  assert.doesNotMatch(css, /\.menu-item\.approve \.menu-(?:name|desc)[^{]*\{[^}]*(?:font-family|white-space: normal)/, 'no monospace action, no reason wrapped over lines');
  assert.match(rule(css, '.menu-item.approve') || '', /flex-direction: column;/, 'the action over its reason');
});

/* ---- the toasts ---- */

function toastsPage() {
  const doc = new Doc();
  const later = [];
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== '') e.textContent = text; return e; };
  const icon = (name) => el('i', `codicon codicon-${name}`);
  const reauth = require('../../media/codex-mcp-reauth.js');
  const say = (text, level) => reauth.notify({ el, icon, document: doc, setTimeout: (fn, ms) => later.push([fn, ms]) }, text, level);
  const toasts = () => doc.body.querySelectorAll('.cx-toast').map((t) => ({ text: (t.querySelector('.cx-toast-text') || {}).textContent, close: t.querySelectorAll('.cx-toast-x').length }));
  return { doc, say, toasts, reauth };
}

test('"Link copied!" is a toast with no close button, as Codex\'s page shows it; every other note keeps its x', () => {
  const p = toastsPage();
  p.say('Copied working directory');
  p.say('Link copied!');
  p.say('Failed to save goal objective');
  assert.deepEqual(p.toasts(), [{ text: 'Failed to save goal objective', close: 1 }, { text: 'Link copied!', close: 0 }, { text: 'Copied working directory', close: 1 }]);
  assert.deepEqual([...p.reauth.BARE], ['Link copied!']);
  assert.equal(p.reauth.closable('Link copied!'), false);
  assert.equal(p.reauth.closable('Copied user ID'), true, 'a copy Codex\'s page shows with its close button keeps it');
});
