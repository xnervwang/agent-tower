// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the extension tells the pages about the day's Agent Tower tip (src/host/tower-tip.js): whether
 * agentTower.chat.dailyTip is on, VS Code's display language, the handbook at the installed version's tag, the tips
 * whose feature the settings turn off, and whether a message has been sent from an Agent Tower page, kept in the
 * extension's global state. A chat page has it in its HTML and with the message box's settings
 * (src/ui/chat-panel.js), and the chat sidebar's home page in its HTML and in homeTip (src/host/chat-sidebar.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const tip = require('../../src/host/tower-tip');
const sidebar = require('../../src/host/chat-sidebar');
const TT = require('../../media/tower-tips');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');

/* A vscode with the settings in `set` (full keys), those in `user` as the user's own, and the display language `ui`. */
function fakeVscode({ set = {}, user = {}, ui = 'en' } = {}) {
  const all = { ...set, ...user };
  return {
    env: { language: ui },
    workspace: {
      getConfiguration: (section) => ({
        get: (name, fallback) => (Object.prototype.hasOwnProperty.call(all, `${section}.${name}`) ? all[`${section}.${name}`] : fallback),
        inspect: (name) => ({ globalValue: user[`${section}.${name}`] }),
      }),
    },
  };
}
const memory = () => { const m = new Map(); return { get: (k) => m.get(k), update: async (k, v) => { m.set(k, v); }, m }; };

test('info() says the setting, the language and the handbook at the version\'s tag', () => {
  const t = tip.create({ vscode: fakeVscode({ ui: 'zh-tw' }), version: '2.0.0' });
  assert.deepEqual(t.info(), { on: true, lang: 'zh-tw', docs: 'https://github.com/xnervwang/agent-tower/blob/v2.0.0/docs/', skip: [], sent: false });
  assert.equal(tip.create({ vscode: fakeVscode({ set: { 'agentTower.chat.dailyTip': false } }) }).info().on, false);
  assert.equal(tip.docsOf('1.6.0'), 'https://github.com/xnervwang/agent-tower/blob/v1.6.0/docs/');
  assert.equal(tip.docsOf(''), 'https://github.com/xnervwang/agent-tower/blob/main/docs/', 'no version, the handbook of main');
  assert.equal(tip.docsOf('2.0.0-dev'), 'https://github.com/xnervwang/agent-tower/blob/main/docs/');
  assert.equal(TT.infoOf(t.info()).docs, t.info().docs, 'the page takes the address the host gives');
});

test('the tips of a feature that is off are left out', () => {
  const skipOf = (o) => tip.skipOf(fakeVscode(o));
  assert.deepEqual(skipOf({}), [], 'all on by default');
  assert.deepEqual(skipOf({ set: { 'agentTower.tokenMode': 'interface' } }), ['supervisor', 'answer', 'relay', 'resources', 'to-decide', 'steer-plan', 'brief', 'messages', 'dependencies', 'handed-rows', 'editor-graph',
    'resources-view', 'map-dependencies', 'stalled-turn', 'delete-branch', 'supervisor-open', 'same-files', 'failed-turn', 'overlap-mark', 'supervisor-no-window', 'archive-rows', 'answer-log', 'external-requests', 'stopped-by-update', 'supervisor-move'],
    'Interface features takes the work plan plugin out, and with it the supervisors, questions, briefs, messages, resources and the rows that wait on other conversations');
  assert.deepEqual(skipOf({ set: { 'agentTower.tokenMode': 'essential' } }), ['resources', 'brief', 'resources-view', 'delete-branch'], 'Essential features has no briefs and no resources');
  assert.deepEqual(skipOf({ set: { 'agentTower.tokenMode': 'custom', 'agentTower.chat.resources': false } }), ['resources', 'resources-view', 'delete-branch']);
  assert.deepEqual(skipOf({ set: { 'agentTower.chat.resources': false } }), [], 'outside Custom the mode decides');
  assert.deepEqual(skipOf({ set: { 'agentTower.conversationsView': false } }), ['answer', 'brief', 'resources-view', 'answer-log']);
  assert.deepEqual(skipOf({ set: { 'agentTower.chat.planBar': false } }), ['to-decide', 'handed-rows']);
  assert.deepEqual(skipOf({ set: { 'agentTower.chat.runInBackground': false } }), ['scheduled', 'background', 'background-held', 'all-runs', 'temporary-runs', 'run-closed', 'scheduled-filter', 'scheduled-number', 'model-delete', 'model-target', 'scheduled-command', 'command-wake', 'command-wake-new', 'model-command', 'model-expiry', 'scheduled-fold', 'resume-stopped-turns', 'resume-all']);
  assert.deepEqual(skipOf({ set: { 'agentTower.chat.scheduledNewConversations': false } }), ['temporary-runs', 'command-wake-new'], 'no new conversations for scheduled tasks, so no temporary ones and none a command wakes');
  assert.deepEqual(skipOf({ set: { 'agentTower.chat.scheduledCommands': false } }), ['scheduled-command', 'command-wake', 'command-wake-new', 'model-command'], 'no command tasks, so no tip about them');
  assert.deepEqual(skipOf({ set: { 'agentTower.sessions.newConversationAgents': { claude: true, codex: true, antigravity: false, opencode: true } } }), ['antigravity', 'antigravity-delete', 'antigravity-usage'],
    'Antigravity turned off for new conversations');
  assert.deepEqual(skipOf({ set: { 'agentTower.chat.tabBarButton': 'off' } }), ['editor-graph', 'temporary-button'], 'no buttons in the editors\' title bar');
  assert.deepEqual(skipOf({ set: { 'agentTower.chat.tabBarButton': 'sidebar' } }), [], 'the buttons are there with the sidebar setting too');
  assert.deepEqual(skipOf({ set: { 'agentTower.notifications.enabled': false } }), ['system-notifications', 'archive-notice'],
    'no notifications at all, so none from the operating system either, and none of what the list archives on its own');
  assert.deepEqual(skipOf({ set: { 'agentTower.sessions.newConversationAgents': { claude: false } } }), [], 'another agent turned off leaves the Antigravity tip in');
  assert.deepEqual(skipOf({ set: { 'agentTower.chat.reopenClosedSessionShortcut': false, 'agentTower.chat.conversationNavigation': false, 'agentTower.chat.replyImages': false } }),
    ['reopen', 'navigate', 'images']);
});

test('the tip of scheduled tasks is left out while they are off', () => {
  assert.ok(!tip.skipOf(fakeVscode()).includes('scheduled'), 'on by default');
  assert.deepEqual(tip.skipOf(fakeVscode({ user: { 'agentTower.chat.scheduledTasks': false } })), ['scheduled', 'all-runs', 'temporary-runs', 'run-closed', 'scheduled-filter', 'scheduled-number', 'model-delete', 'model-target', 'scheduled-command', 'command-wake', 'command-wake-new', 'model-command', 'model-expiry', 'scheduled-fold', 'resume-all'], 'turned off');
  assert.ok(!tip.skipOf(fakeVscode({ user: { 'agentTower.chat.scheduledTasks': true } })).includes('scheduled'));
});

test('a message sent is kept in the global state, and a new window starts from it', async () => {
  const memo = memory();
  const t = tip.create({ vscode: fakeVscode(), memo });
  assert.equal(t.info().sent, false);
  t.noteSent();
  assert.equal(t.info().sent, true);
  await new Promise((r) => setImmediate(r));
  assert.equal(memo.m.get(tip.SENT_KEY), true);
  assert.equal(tip.create({ vscode: fakeVscode(), memo }).info().sent, true);
  const broken = { get() { throw new Error('gone'); }, update() { throw new Error('gone'); } };
  const b = tip.create({ vscode: fakeVscode(), memo: broken });
  assert.doesNotThrow(() => b.noteSent());
  assert.equal(b.info().sent, true, 'kept for the session at least');
});

test('affects() names the settings info() reads', () => {
  const t = tip.create({ vscode: fakeVscode() });
  const e = (key) => ({ affectsConfiguration: (k) => k === key });
  for (const k of tip.KEYS) assert.ok(t.affects(e(k)), k);
  assert.ok(!t.affects(e('agentTower.chat.cost')));
  assert.ok(!t.affects(null));
});

test('a chat page has the tip in its HTML and with the box\'s settings, and a message sent is recorded', () => {
  const src = read('src', 'ui', 'chat-panel.js');
  assert.match(src, /this\.towerTip = opts\.towerTip && typeof opts\.towerTip\.info === 'function' \? opts\.towerTip : null;/);
  assert.match(src, /\$\{tipInfo \? ` data-tower-tip="\$\{attr\(JSON\.stringify\(tipInfo\)\)\}"` : ''\}>/);
  assert.match(src, /const tip = towerTipOf\(this\.towerTip\);\n    this\.post\(\{ type: 'composer', [^\n]*attachSelection: c\.attachSelection !== false, \.\.\.\(tip \? \{ tip \} : \{\}\),\n/);
  assert.match(src, /const tipInfo = towerTipOf\(this\.towerTip\);/);
  const send = src.indexOf("      case 'send': {");
  assert.ok(send > 0);
  assert.match(src.slice(send, send + 1600), /this\.towerTip\.noteSent\(\);/);
  const index = read('index.js');
  assert.match(index, /extensionVersion = context\.extension && context\.extension\.packageJSON \? String\(context\.extension\.packageJSON\.version \|\| ''\) : '';/,
    'the version of the whole package: the chat pages\' context has chat/ as its folder (extension.js startChat)');
  assert.match(index, /const towerTip = require\('\.\/src\/host\/tower-tip'\)\.create\(\{ vscode, memo: context\.globalState, version: extensionVersion \}\);/);
  assert.match(index, /if \(towerTip\.affects\(e\)\) for \(const c of chats\) if \(!c\.disposed\) c\.settingsChanged\(\);/);
  assert.match(index, /if \(towerTip\.affects\(e\)\) sidebar\.tipChanged\(\);/);
});

test('the sidebar\'s home page draws the tip over its message box, with the tip\'s style and script', () => {
  const info = { on: true, lang: 'en', docs: 'https://github.com/xnervwang/agent-tower/blob/v2.0.0/docs/', skip: [], sent: true };
  const html = sidebar.emptyPage('n0nce', null, 1, undefined, null, info);
  const attr = /<body data-look="panel" data-tower-tip="([^"]*)">/.exec(html);
  assert.ok(attr, 'the body carries the tip');
  assert.deepEqual(TT.infoOf(attr[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&')), info);
  assert.match(html, /<div class="home-space">[\s\S]*?<p id="homeTip" hidden><\/p><\/div>\s*<form id="home">/, 'right over the message box');
  assert.ok(html.includes(read('media', 'tower-tips.css').replace(/<\/style/gi, '<\\/style')), 'the tip\'s style sheet whole');
  const scripts = [...html.matchAll(/<script nonce="n0nce"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.ok(scripts.some((c) => c.includes('root.TowerTips = api;')), 'the tip\'s script');
  for (const c of scripts) assert.doesNotThrow(() => new vm.Script(c));
  const own = scripts[scripts.length - 1];
  assert.match(own, /tipEl\.hidden = !TT\.paint\(\{ p: tipEl, doc: document, info: \{ \.\.\.tipInfo, sent: tipInfo\.sent \|\| chatsListed \}/);
  assert.match(own, /m\.type === 'homeTip'\) \{ tipInfo = TT\.infoOf\(m\.tip\); paintTip\(\); \}/);
  assert.match(sidebar.emptyPage('n0nce', null), /<body data-look="panel"><button id="homeSettings"/, 'no tip, no attribute');
  assert.doesNotMatch(html, /<body[^>]* data-tip=/, 'not data-tip, which the pages read as a tooltip\'s words (media/claude-page-tip.js)');
  assert.doesNotMatch(read('src', 'ui', 'chat-panel.js'), /<body[^\n]* data-tip=/, 'nor on a chat page');
  const src = read('src', 'host', 'chat-sidebar.js');
  assert.match(src, /if \(\/\^https:\\\/\\\/github\\\.com\\\/xnervwang\\\/agent-tower\\\/\/\.test\(href\)\) Promise\.resolve\(vscode\.env\.openExternal\(vscode\.Uri\.parse\(href\)\)\)/,
    'its link opens in the browser, and only the handbook\'s');
  const start = src.indexOf("      if (m.type === 'start') {");
  assert.match(src.slice(start, start + 300), /towerTip\.noteSent\(\);/);
});
