// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of what Codex's own pages have that a Codex page here now has too:
 *   - the sidebar's sign-in page (src/host/codex-cmds.js home() and homeAsk's homeSignIn, src/host/chat-sidebar.js):
 *     the home page is the sign-in page while the engine says Codex wants a sign-in, and each way in goes through
 *     Codex's own login, its page opened in the browser;
 *   - the prompt to reconnect an MCP server whose sign-in expired (src/host/codex-mcp-reauth.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const sidebarMod = require('../../src/host/chat-sidebar');
const cmds = require('../../src/host/codex-cmds');
const { createCodexMcpReauth } = require('../../src/host/codex-mcp-reauth');

const settle = () => new Promise((r) => setTimeout(r, 20));
class Emitter {
  constructor() { this.fns = new Set(); this.event = (fn) => { this.fns.add(fn); return { dispose: () => this.fns.delete(fn) }; }; }
  fire(v) { for (const fn of [...this.fns]) fn(v); }
  dispose() { this.fns.clear(); }
}

/* A Codex engine for the sign-in, recording what it is asked. */
function signInEngine({ needed = true } = {}) {
  const asked = [];
  const ends = new Emitter();
  return {
    asked, ends,
    newConversationMode: async () => ({ mode: 'ask', modes: [{ value: 'ask', name: 'Ask for approval', description: '' }] }),
    signInState: async (o) => { asked.push(['state', o]); return { needed, channel: 'Codex' }; },
    signInStart: async (o) => { asked.push(['start', o]); return o.how === 'chatgpt' ? { loginId: 'l1', url: 'https://auth.openai.com/oauth/authorize?x=1' }
      : { loginId: 'l2', url: 'https://auth.openai.com/codex/device', userCode: 'ABCD-1234' }; },
    signInCancel: async (o) => { asked.push(['cancel', o]); return true; },
    signInApiKey: async (o) => { asked.push(['apiKey', o]); if (o.apiKey === 'sk-bad') throw new Error('invalid key'); return {}; },
    onDidChangeSignIn: ends.event,
  };
}
function cmdsWith(engine) {
  const opened = [], copied = [], told = [], memo = new Map();
  let refreshed = 0;
  const vscode = {
    EventEmitter: Emitter, Uri: { file: (p) => ({ fsPath: p }), parse: (s) => s },
    env: { openExternal: async (u) => { opened.push(String(u)); return true; }, clipboard: { writeText: async (t) => { copied.push(t); } } },
    commands: { registerCommand: () => ({ dispose() {} }), executeCommand: async () => {} },
    window: { tabGroups: { activeTabGroup: { activeTab: undefined }, onDidChangeTabs: () => ({ dispose() {} }) } },
    workspace: { isTrusted: true, workspaceFolders: [{ uri: { fsPath: '/w' } }], getConfiguration: () => ({ get: (k, d) => d }), onDidChangeConfiguration: () => ({ dispose() {} }) },
  };
  const c = cmds.createCodexCmds({
    vscode, log: () => {}, sidebar: { current: () => '', onDidChangeLook: () => ({ dispose() {} }), tellHomePage: (m) => { told.push(m); return true; }, refreshHome: () => { refreshed++; } },
    newConversationId: async () => 'cx-1', manager: { has: () => false, onDidChange: new Emitter().event },
    deliver: () => {}, toFrontChat: async () => true, refsOfFiles: () => ({ refs: [], note: '' }),
    isChatTab: () => false, sessionOfUri: () => '', engineOf: () => 'codex', codexFound: () => true,
    newEngine: () => 'codex', codexEngine: () => engine, conversationOf: () => null,
    memo: { get: (k, d) => (memo.has(k) ? memo.get(k) : d), update: async (k, v) => { memo.set(k, v); } },
  });
  return { c, opened, copied, told, memo, refreshed: () => refreshed };
}

test('the home page is the sign-in page while the engine says Codex wants a sign-in, and not otherwise', async () => {
  const want = cmdsWith(signInEngine({ needed: true }));
  assert.equal((await want.c.home()).signIn, true);
  want.c.dispose();
  const signed = cmdsWith(signInEngine({ needed: false }));
  assert.equal('signIn' in (await signed.c.home()), false, 'signed in, or a provider that takes no OpenAI sign-in: the home page as it is');
  signed.c.dispose();
});

test('Sign in with ChatGPT starts Codex\'s own sign-in and opens its page; Codex saying it ended well shows the step after it, once', async () => {
  const e = signInEngine();
  const h = cmdsWith(e);
  await h.c.home();
  assert.deepEqual(await h.c.homeAsk({ type: 'homeSignIn', how: 'chatgpt' }),
    { type: 'homeSignInState', state: 'pending', loginId: 'l1', url: 'https://auth.openai.com/oauth/authorize?x=1' }, 'with the URL the page shows to copy');
  assert.deepEqual([e.asked.find((a) => a[0] === 'start'), h.opened], [['start', { how: 'chatgpt' }], ['https://auth.openai.com/oauth/authorize?x=1']]);
  e.ends.fire({ channel: 'Codex', loginId: 'l1', success: true, error: '' });
  assert.deepEqual(h.told.pop(), { type: 'homeSignInState', state: 'done', kind: 'chatgpt', accepted: [] });
  await h.c.homeAsk({ type: 'homeSignIn', how: 'accepted', kind: 'chatgpt' });
  assert.deepEqual([...h.memo], [['agentTower.chat.codexSignInSeen', ['chatgpt']]], 'the step is kept as seen');
  await h.c.homeAsk({ type: 'homeSignIn', how: 'refresh' });
  assert.equal(h.refreshed(), 1, 'and the home page drawn anew');
  /* A sign-in that does not end well. */
  await h.c.homeAsk({ type: 'homeSignIn', how: 'chatgpt' });
  e.ends.fire({ channel: 'Codex', loginId: 'l1', success: false, error: 'access_denied' });
  assert.deepEqual(h.told.pop(), { type: 'homeSignInState', state: 'idle', error: 'Sign-in failed: access_denied' }, 'the reason in the state, which the page shows over its question');
  assert.equal(h.told.some((m) => m.type === 'homeToast'), false, 'and no note besides');
  /* Cancel Sign-in. */
  await h.c.homeAsk({ type: 'homeSignIn', how: 'chatgpt' });
  assert.deepEqual(await h.c.homeAsk({ type: 'homeSignIn', how: 'cancel', loginId: 'l1' }), { type: 'homeSignInState', state: 'idle' });
  assert.deepEqual(e.asked.filter((a) => a[0] === 'cancel'), [['cancel', { loginId: 'l1' }]]);
  h.c.dispose();
});

test('Use device code shows Codex\'s code and opens its page; Copy copies it; Use API Key fills in OPENAI_API_KEY and gives the key to Codex', async () => {
  const e = signInEngine();
  const h = cmdsWith(e);
  assert.deepEqual(await h.c.homeAsk({ type: 'homeSignIn', how: 'deviceCode' }),
    { type: 'homeSignInState', state: 'device', loginId: 'l2', userCode: 'ABCD-1234', url: 'https://auth.openai.com/codex/device' });
  assert.deepEqual(h.opened, ['https://auth.openai.com/codex/device'], 'opened at once, as Codex\'s page opens it');
  assert.deepEqual(await h.c.homeAsk({ type: 'homeSignIn', how: 'copy', text: 'ABCD-1234' }), { type: 'homeToast', text: 'Copied device code' });
  assert.deepEqual(h.copied, ['ABCD-1234']);
  await h.c.homeAsk({ type: 'homeSignIn', how: 'open', url: 'https://platform.openai.com/api-keys' });
  await h.c.homeAsk({ type: 'homeSignIn', how: 'open', url: 'file:///etc/passwd' });
  assert.deepEqual(h.opened.slice(1), ['https://platform.openai.com/api-keys'], 'only https pages open');
  const was = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = 'sk-from-env';
  try { assert.deepEqual(await h.c.homeAsk({ type: 'homeSignIn', how: 'envKey' }), { type: 'homeSignInKey', value: 'sk-from-env' }); }
  finally { if (was === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = was; }
  assert.deepEqual(await h.c.homeAsk({ type: 'homeSignIn', how: 'apiKey', apiKey: 'sk-good' }), { type: 'homeSignInState', state: 'done', kind: 'apiKey', accepted: [] });
  assert.deepEqual(e.asked.filter((a) => a[0] === 'apiKey'), [['apiKey', { apiKey: 'sk-good' }]]);
  assert.deepEqual(await h.c.homeAsk({ type: 'homeSignIn', how: 'apiKey', apiKey: 'sk-bad' }), { type: 'homeSignInState', state: 'idle', error: 'Sign-in failed: invalid key' });
  h.c.dispose();
});

test('the sidebar passes the sign-in on to its home page, takes the page\'s homeSignIn to the host, and draws the page anew when asked', async () => {
  const posts = [], asked = [];
  const heard = new Set();
  const view = { visible: true, description: '', webview: { options: {}, html: '', postMessage: async (m) => { posts.push(m); return true; }, onDidReceiveMessage: (fn) => { heard.add(fn); return { dispose: () => heard.delete(fn) }; } },
    onDidChangeVisibility: () => ({ dispose() {} }), onDidDispose: () => ({ dispose() {} }), show() {} };
  let info = { modes: [], mode: 'ask', title: 'T', learn: 'https://x', signIn: true };
  const vscode = { version: '1.110.0', EventEmitter: Emitter, commands: { executeCommand: async () => {} }, env: {}, Uri: { parse: (s) => s }, window: {},
    workspace: { workspaceFolders: [], onDidChangeConfiguration: () => ({ dispose() {} }) } };
  const s = sidebarMod.createChatSidebar({ vscode, editor: { resolveCustomEditor: async () => {} }, uriOf: (id) => ({ id }), tabOf: () => null,
    home: async () => info, ask: async (m) => { asked.push(m); return { type: 'homeSignInState', state: 'idle' }; } });
  s.provider.resolveWebviewView(view);
  await settle();
  assert.equal(posts.find((m) => m.type === 'homeCodex').signIn, true);
  for (const fn of heard) fn({ type: 'homeSignIn', how: 'chatgpt' });
  await settle();
  assert.deepEqual(asked, [{ type: 'homeSignIn', how: 'chatgpt' }]);
  assert.deepEqual(posts.pop(), { type: 'homeSignInState', state: 'idle' });
  info = { ...info, signIn: false };
  s.refreshHome();
  await settle();
  assert.equal('signIn' in posts.filter((m) => m.type === 'homeCodex').pop(), false, 'signed in, the home page as it is');
  s.dispose();
});

/* ---- the MCP server's prompt ---- */

function reauthWith({ list = [], reconnect } = {}) {
  const posts = [], opened = [], asked = [];
  const changes = new Emitter();
  let servers = list;
  const engine = {
    mcpReauthPrompts: async (o) => { asked.push(['prompts', o]); return servers.map((s) => ({ channel: 'Codex', server: s, threadId: '' })); },
    onDidChangeMcpReauth: changes.event,
    mcpReconnect: reconnect || (async (o) => { asked.push(['reconnect', o]); return { url: 'http://127.0.0.1:47311/authorize?x=1' }; }),
  };
  const part = createCodexMcpReauth({ conversation: { id: 'cv1' }, engine: () => engine, post: (m) => posts.push(m),
    vscode: { env: { openExternal: async (u) => { opened.push(String(u)); return true; } }, Uri: { parse: (s) => s } } });
  return { part, posts, opened, asked, changes, set: (l) => { servers = l; } };
}

test('the page hears which MCP servers of its conversation\'s channel want a new sign-in, again each time that changes', async () => {
  const r = reauthWith({ list: ['secure'] });
  r.part.ready();
  await settle();
  assert.deepEqual(r.posts, [{ type: 'codexMcpReauth', servers: ['secure'] }]);
  assert.deepEqual(r.asked[0], ['prompts', { sessionId: 'cv1', list: true }], 'as the page opens, with Codex\'s list read');
  r.set(['docs', 'secure']);
  r.changes.fire({ channel: 'Codex' });
  await settle();
  assert.deepEqual(r.posts.pop(), { type: 'codexMcpReauth', servers: ['docs', 'secure'] });
  r.changes.fire({ channel: 'Codex', failed: 'docs' });
  await settle();
  assert.deepEqual(r.posts.pop(), { type: 'codexMcpReauthNote', text: 'Authentication for MCP server “docs” was not completed' });
  r.part.dispose();
});

test('a page opened later prompts for what Codex\'s list says and for its own conversation\'s startup, not for an earlier startup\'s', async () => {
  const before = Date.now() - 60000;
  const posts = [];
  const prompts = [
    { channel: 'Codex', server: 'secure', threadId: '', at: before, listed: true },
    { channel: 'Codex', server: 'docs', threadId: '', at: before, listed: false },
    { channel: 'Codex', server: 'notes', threadId: 'cv1', at: before, listed: false },
  ];
  const engine = { mcpReauthPrompts: async () => prompts.slice(), onDidChangeMcpReauth: () => ({ dispose() {} }) };
  const part = createCodexMcpReauth({ conversation: { id: 'cv1' }, engine: () => engine, post: (m) => posts.push(m), vscode: {} });
  part.ready();
  await settle();
  assert.deepEqual(posts.pop(), { type: 'codexMcpReauth', servers: ['secure', 'notes'] });
  prompts.push({ channel: 'Codex', server: 'tracker', threadId: '', at: Date.now() + 1, listed: false });
  part.ready();
  await settle();
  assert.deepEqual(posts.pop(), { type: 'codexMcpReauth', servers: ['secure', 'notes', 'tracker'] }, 'and for one Codex reported after it opened');
  part.dispose();
});

test('Reconnect starts the server\'s sign-in and opens its page, busy meanwhile; a sign-in Codex cannot start says why in a red note', async () => {
  const r = reauthWith({ list: ['secure'] });
  r.part.ready();
  await settle();
  assert.equal(r.part.onMessage({ type: 'codexMcpReconnect', server: 'secure' }), true);
  await settle();
  assert.deepEqual(r.asked.find((a) => a[0] === 'reconnect'), ['reconnect', { sessionId: 'cv1', server: 'secure' }]);
  assert.deepEqual(r.opened, ['http://127.0.0.1:47311/authorize?x=1']);
  assert.deepEqual(r.posts.slice(1), [{ type: 'codexMcpReauthBusy', server: 'secure', busy: true }, { type: 'codexMcpReauthBusy', server: 'secure', busy: false }]);
  r.part.onMessage({ type: 'codexMcpReconnect', server: 'not-listed' });
  await settle();
  assert.equal(r.asked.filter((a) => a[0] === 'reconnect').length, 1, 'only a server the page was told of');
  const bad = reauthWith({ list: ['docs'], reconnect: async () => { throw new Error('Couldn’t connect to MCP server “docs”. Try again.'); } });
  bad.part.ready();
  await settle();
  bad.part.onMessage({ type: 'codexMcpReconnect', server: 'docs' });
  await settle();
  assert.deepEqual(bad.posts.find((m) => m.type === 'codexMcpReauthNote'), { type: 'codexMcpReauthNote', text: 'Couldn’t connect to MCP server “docs”. Try again.' });
  assert.equal(bad.opened.length, 0);
  r.part.dispose(); bad.part.dispose();
});

test('the sidebar\'s home page has the same prompt, through the home page\'s asks, for the default channel', async () => {
  const e = signInEngine({ needed: false });
  const asked = [];
  e.mcpReauthPrompts = async (o) => { asked.push(['prompts', o]); return [{ channel: 'Codex', server: 'secure', threadId: '' }]; };
  e.onDidChangeMcpReauth = new Emitter().event;
  e.mcpReconnect = async (o) => { asked.push(['reconnect', o]); return { url: 'http://127.0.0.1:47311/authorize?x=1' }; };
  const h = cmdsWith(e);
  assert.equal(await h.c.homeAsk({ type: 'homeMcpReauth' }), null);
  await settle();
  assert.deepEqual([asked[0], h.told.pop()], [['prompts', { sessionId: '', list: true }], { type: 'codexMcpReauth', servers: ['secure'] }]);
  await h.c.homeAsk({ type: 'codexMcpReconnect', server: 'secure' });
  await settle();
  assert.deepEqual([asked[1], h.opened], [['reconnect', { sessionId: '', server: 'secure' }], ['http://127.0.0.1:47311/authorize?x=1']]);
  const html = sidebarMod.emptyPage('n0nce', { csp: 'x', head: '', tail: '' });
  assert.ok(html.includes('root.CodexMcpReauth = api') && html.includes('.cx-toast {'), 'the page embeds the prompt and its style');
  assert.match(html, /if \(m\.type === 'homeCodex' && m\.on\) vscode\.postMessage\(\{ type: 'homeMcpReauth' \}\); else RA\.onMessage\(m\);/);
  h.c.dispose();
});
