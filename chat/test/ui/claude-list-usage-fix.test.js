// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What's contributing to your limits usage? in the Account and usage dialog the session list draws in place (View
 * details in Account & usage), as Claude Code's session list shows it in the same dialog as a conversation's: the view the
 * host gives the list carries it as the chat page words it (chat/src/host/claude-account.js detailsView), the list's page
 * draws it, and a period's fix is Open session to fix there, which closes the dialog and runs the link's own command,
 * the conversation's own Account and usage, whose Fix sends it (src/page/session-list-page.js insightsPart,
 * src/session-list.js accountOpen, src/session-list-view.js). Sessions and accounts are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vmod = require('vm');
const account = require('../../../src/engines/claude/account.js');
const A = require('../../src/host/claude-account');
const { createFakeVscode } = require('./fake-vscode');
const { fakeEl, fire } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'src', 'page', 'session-list-page.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'src', 'page', 'session-list-page.css'), 'utf8');
const NOW = Date.parse('2026-12-15T12:00:00Z');

const BEHAVIORS = {
  day: { behaviors: [{ key: 'cache_miss', pct: 34.4 }, { key: 'long_context', pct: 12 }], skills: [{ name: 'release-notes', pct: 22.6 }],
    fix: { keys: ['cache_miss'], messages: ['/effort high', 'Compact this conversation before you step away.'] } },
  week: { behaviors: [{ key: 'cron', pct: 12 }], skills: [{ name: 'release-notes', pct: 15 }] },
};
const detailsOf = (method, behaviors = BEHAVIORS) => account.detailsOf({ sessionId: 's1', login: { method, value: method }, info: { account: { email: 'list@example.invalid' } },
  report: { session: {}, behaviors, at: NOW - 1000 }, now: NOW });

test('the session list\'s view of the dialog carries what\'s contributing to the usage, with each period\'s fix, once the figures have come', () => {
  const vscode = createFakeVscode();
  const engine = (details) => ({ id: 'claude', label: 'Claude Code', channels: () => [], program: async () => '', accountInfo: (id) => (id === 's1' ? { rows: [], links: [], details } : null) });
  const list = A.createClaudeAccount({ vscode, engines: () => [engine(detailsOf('claudeAi'))], openUsage: async () => true });
  const got = list.detailsView({ sessionId: 's1' }, NOW).view.insights;
  assert.ok(got, 'the part');
  assert.deepEqual(got.day.advice.map((a) => a.title), ['Compact before you step away', 'Start fresh when you switch tasks']);
  assert.deepEqual(got.day.fix && got.day.fix.messages, ['/effort high', 'Compact this conversation before you step away.'], 'the day\'s fix');
  assert.equal(got.week.fix, null);
  assert.equal(list.detailsView({ sessionId: 's1', waiting: true }, NOW).view.insights, undefined, 'none while the figures are awaited');
  const cloud = A.createClaudeAccount({ vscode, engines: () => [engine(detailsOf('bedrock'))], openUsage: async () => true });
  assert.equal(cloud.detailsView({ sessionId: 's1' }, NOW).view.insights, undefined, 'none for a cloud provider\'s sign-in, as the dialog shows none');
});

test('Open session to fix runs the link\'s own command, the conversation\'s own Account and usage, from the list and from its view', async () => {
  const fake = require(path.join(ROOT, 'test', 'fake-vscode.js'));
  const H = require(path.join(ROOT, 'src', 'session-list-host.js'));
  const V = require(path.join(ROOT, 'src', 'session-list-view.js'));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'list-usage-fix-'));
  try {
    const { vscode } = fake.create();
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(path.join(tmp, 'ws')) }];
    const entries = [];
    const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null };
    const context = { workspaceState: fake.memento(), globalState: fake.memento(), extensionUri: vscode.Uri.file('/ext') };
    entries.push({ id: 'claude-code', source: { protocol: 1, id: 'claude-code', label: 'Claude Code', features: ['sessions', 'accountInfo'], onDidChangeSessions: new fake.EventEmitter().event,
      onDidChangeAccountInfo: new fake.EventEmitter().event, listSessions: async () => ({ sessions: [], cursor: null }), sessionActions: { open: ['tab'], create: ['tab'], rename: false, delete: false, own: [] },
      accountInfo: () => ({ rows: [], links: [{ label: 'View details', command: 'agentTower.chat.openClaudeAccountUsage', arguments: [{ sessionId: 's1' }] }] }) } });
    const opened = [];
    vscode.commands.registerCommand('agentTower.chat.openClaudeAccountUsage', (a) => { opened.push(a); return true; });
    vscode.commands.registerCommand('agentTower.chat.claudeAccountUsageView', () => ({ view: { rows: [] } }));
    const s = H.startSessionList({ vscode, context, registry, say: () => {}, trusted: () => true, shared: (n) => path.join(tmp, n), planOf: () => ({ plan: null }), openElsewhere: async () => 'nowhere' }, { tickMs: 3600e3 });
    try {
      await s.list.refresh();
      const r = await s.list.accountLink('claude-code', 0);
      assert.deepEqual(r && r.link, { command: 'agentTower.chat.openClaudeAccountUsage', args: [{ sessionId: 's1' }] }, 'the dialog drawn in place comes with the link it was opened by');
      await s.list.accountOpen(r.link);
      assert.deepEqual(opened, [{ sessionId: 's1' }], 'the conversation the link names');
      assert.equal(await s.list.accountOpen({ command: 'agentTower.chat.logOutOfClaude', args: [] }), undefined, 'nothing for a link whose dialog is not drawn in place');
      assert.equal(await s.list.accountOpen(null), undefined);
      assert.equal(opened.length, 1);
    } finally {
      s.dispose();
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const { vscode } = require(path.join(ROOT, 'test', 'fake-vscode.js')).create();
  const asked = [];
  const changes = new (require(path.join(ROOT, 'test', 'fake-vscode.js')).EventEmitter)();
  const list = { model: () => ({ sections: [], counts: {}, sources: [] }), counts: () => ({}), onDidChange: changes.event, schedule: () => {}, accountOpen: (link) => { asked.push(link); } };
  const v = new V.SessionListView(vscode, { list, extensionUri: vscode.Uri.file('/ext') });
  let hear = null;
  v.resolveWebviewView({ visible: true, webview: { options: {}, html: '', cspSource: 'vscode-resource:', asWebviewUri: (u) => `webview:${u.path}`, postMessage: async () => true,
    onDidReceiveMessage: (fn) => { hear = fn; return { dispose() {} }; } }, onDidChangeVisibility: new (require(path.join(ROOT, 'test', 'fake-vscode.js')).EventEmitter)().event,
  onDidDispose: new (require(path.join(ROOT, 'test', 'fake-vscode.js')).EventEmitter)().event });
  await hear({ kind: 'accountOpen', seq: 1 });
  if (typeof v.dispose === 'function') v.dispose();
  assert.deepEqual(asked, [], 'no dialog was opened in place, so the page\'s word runs nothing (claude-list-usage-open.test.js has the rest)');
});

/* The list page's insightsPart, run with `v` (insightsView) and the link the dialog was opened by. */
function part(v, seq = 7) {
  const start = PAGE.indexOf("  /* The period What's contributing to your limits usage? shows");
  const end = PAGE.indexOf("\n  window.addEventListener('message'", start);
  assert.ok(start > 0 && end > start, 'insightsPart is in the list\'s page');
  const sent = [];
  let closed = 0;
  const ctx = { el: (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; },
    icon: (name, cls = 'sl-icon') => { const s = fakeEl('svg'); s.className = cls; s.icon = name; return s; },
    send: (m) => sent.push(JSON.parse(JSON.stringify(m))), closeUsage: () => { closed += 1; }, usageSeq: seq };
  vmod.runInNewContext(`${PAGE.slice(start, end)}\nthis.insightsPart = insightsPart;`, ctx);
  const root = ctx.insightsPart(v);
  const all = (n, cls, out = []) => { for (const c of n.children) { if (String(c.className).split(/\s+/).includes(cls)) out.push(c); all(c, cls, out); } return out; };
  return { root, sent, closed: () => closed, all: (cls) => all(root, cls) };
}
const viewOf = (behaviors) => require('../../media/claude-extras.js').insightsView(account.behaviorsOf(behaviors));

test('the list\'s dialog draws the part as the chat page does, with Open session to fix under the advice of a period with a fix', () => {
  const p = part(viewOf(BEHAVIORS));
  assert.equal(p.all('sl-insights-title')[0].textContent, 'What\u2019s contributing to your limits usage?');
  assert.deepEqual(p.all('sl-insights-choice').map((c) => [c.textContent, c.attrs['aria-pressed']]), [['Day', 'true'], ['Week', 'false']]);
  assert.deepEqual(p.all('sl-insight-advice').map((r) => r.textContent), ['34%Compact before you step away', '12%Start fresh when you switch tasks']);
  const fix = p.all('sl-insight-fix');
  assert.deepEqual(fix.map((b) => b.textContent), ['Open session to fix'], 'the session list\'s words, as Claude Code\'s');
  const body = p.all('sl-insights-body')[0];
  assert.deepEqual(body.children.map((c) => c.className.split(' ').pop()), ['sl-insight-advice', 'sl-insight-advice', 'sl-insight-fix', 'sl-insight-uses'], 'after the advice and before the list');
  fix[0].click();
  assert.equal(p.closed(), 1, 'the dialog closes');
  assert.deepEqual(p.sent, [{ kind: 'accountOpen', seq: 7 }], 'and the Account and usage of the conversation the dialog was opened for opens');
  fire(p.all('sl-insights-choice')[1], 'click');
  assert.deepEqual(p.all('sl-insight-fix'), [], 'the week has no fix');
  const none = part(viewOf({ day: { behaviors: [{ key: 'cron', pct: 3 }], fix: { keys: ['cron'], messages: ['/compact'] } }, week: { skills: [{ name: 'x', pct: 40 }] } }));
  assert.ok(none.all('sl-insights-empty').length, 'nothing over a tenth that day');
  assert.deepEqual(none.all('sl-insight-fix'), [], 'and no fix with it');
});

test('Show N more is Claude Code\'s fold button: its words and the small caret after them, turned down, and up on Show less', () => {
  const skills = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf'].map((name, i) => ({ name, pct: 40 - i }));
  const p = part(viewOf({ day: { skills }, week: { skills: [{ name: 'alpha', pct: 30 }] } }));
  const caret = (b) => b.children.map((c) => [c.tagName, c.className, c.icon]);
  const shut = p.all('sl-insight-more');
  assert.deepEqual(shut.map((b) => [b.textContent, b.attrs['aria-expanded']]), [['Show 2 more', 'false']]);
  assert.deepEqual(caret(shut[0]), [['SVG', 'sl-icon sl-insight-caret', 'chevron']], 'the caret in lines after the words');
  shut[0].click();
  const open = p.all('sl-insight-more');
  assert.equal(p.all('sl-insight-use').length, 7, 'all seven shown');
  assert.deepEqual(open.map((b) => [b.textContent, b.attrs['aria-expanded']]), [['Show less', 'true']]);
  assert.deepEqual(caret(open[0]), [['SVG', 'sl-icon sl-insight-caret', 'chevron']], 'and after Show less');
  const rule = (sel) => { const i = CSS.indexOf(`${sel} {`); assert.ok(i >= 0, sel); return CSS.slice(i, CSS.indexOf('}', i)); };
  const more = rule('.sl-insight-more');
  assert.match(more, /padding: 3px 7px;/, 'room round its words, as Claude Code\'s');
  assert.match(more, /margin: 2px 0 0 -8px;/, 'set out to the left by its padding and edge, so that its words line up with the rows\'');
  assert.match(more, /font-size: \.92em;/, 'a step smaller');
  assert.match(more, /color: var\(--vscode-descriptionForeground\);/, 'in the quiet ink');
  assert.match(rule('.sl-insight-more:hover'), /background: var\(--vscode-toolbar-hoverBackground/, 'on the hover fill under the pointer');
  assert.match(rule('.sl-insight-more > svg.sl-insight-caret'), /rotate: 90deg;/, 'the caret turned to point down');
  assert.match(rule('.sl-insight-more[aria-expanded="true"] > svg.sl-insight-caret'), /rotate: -90deg;/, 'and up once it says Show less');
});

test('the page keeps the link the dialog was opened by and draws the part once the figures come; the part has its look', () => {
  assert.match(PAGE, /send\(\{ kind: 'accountLink', sourceId: link\.dataset\.source, i: Number\(link\.dataset\.link\) \}\);/);
  assert.match(PAGE, /const seq = usageSeq;\s*closeUsage\(\);\s*send\(\{ kind: 'accountOpen', seq \}\);/, 'Open session to fix names the dialog by its number');
  assert.match(PAGE, /if \(view\.insights && typeof view\.insights === 'object'\) parts\.push\(insightsPart\(view\.insights\)\);/);
  for (const sel of ['.sl-insights', '.sl-insights-pick', '.sl-insights-choice[aria-pressed="true"]', '.sl-insight-pct', '.sl-insight-fix', '.sl-insight-more']) assert.ok(CSS.includes(`${sel} {`), sel);
  assert.match(CSS, /\.sl-insight-fix \{ align-self: flex-start;/, 'a button as wide as its words');
});
