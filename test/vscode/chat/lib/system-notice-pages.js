// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat pages as the pages that put up the core's notifications of the operating system (src/system-notices.js,
 * chat/media/system-notices.js), for test/vscode/chat/run.js on the stand-ins: a new conversation's page of each of
 * Claude Code, Codex, Antigravity and OpenCode says its Notification.permission, and the core lists it among the pages
 * it can use with that permission. Each page, its Notification replaced by a stand-in that records what it is given,
 * puts one up when it gets the core's message for it, and says so. What each page's own Notification.permission was
 * goes into notification-permission-chat.json in the run's results.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { kit } = require('./t1-menu');

const REPO = path.join(__dirname, '..', '..', '..', '..');
const CODEX_STAND_IN = path.join(REPO, 'test', 'fake-codex-app-server.js');
const AGY_STAND_IN = path.join(REPO, 'test', 'fake-agy.js');
const VIEW = 'agentTower.chat.chat';
const EDITOR = '#workbench\\.parts\\.editor';
const AGENTS = ['claude', 'codex', 'antigravity', 'opencode'];
const NAMES = { claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode', antigravity: 'Antigravity' };
const COMMANDS = { claude: 'newClaudeConversation', codex: 'newCodexConversation', antigravity: 'newAntigravityConversation', opencode: 'newOpenCodeConversation' };

async function run(t) {
  const { call, check, until, shot, folder, root } = t;
  const k = kit(t);
  const claudeWas = await k.channels();
  const codexWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.codex.channels").globalValue;');
  const agyWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.antigravity.channels").globalValue;');
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "${VIEW}")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const linked = () => call('const e = vscode.extensions.getExtension("xnervwang.agent-tower").exports; const a = e && e.agentTower;'
    + ' return a && a.systemNotices ? a.systemNotices.pages() : null;').catch(() => null);
  const standDir = fs.mkdtempSync(path.join(os.tmpdir(), 'system-notice-pages-'));
  const codexHome = path.join(standDir, 'codex-home');
  fs.mkdirSync(codexHome);
  const made = [];
  const seen = { platform: process.platform };
  try {
    await k.standIn('Stand-in system notices', '', path.join(root, 'system-notice-pages-claude.jsonl'));
    await k.setting('agentTower.chat.codex.channels',
      [{ name: 'Stand-in', program: process.execPath, args: [CODEX_STAND_IN], env: { FAKE_CODEX_LOG: path.join(standDir, 'codex.jsonl'), CODEX_HOME: codexHome } }]);
    await k.setting('agentTower.chat.antigravity.channels', [{ name: 'Stand-in', program: process.execPath, args: [AGY_STAND_IN], env: { FAKE_AGY_LOG: path.join(standDir, 'agy.jsonl'), FAKE_AGY_FIRST: String((Math.floor(Date.now() / 100) % 1e8) * 1000 + 1) } }]);
    await k.trust(folder);
    for (const agent of AGENTS) {
      const known = ((await tabs()) || []).map((x) => x.id);
      await call(`return vscode.commands.executeCommand("agentTower.chat.${COMMANDS[agent]}");`);
      const id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
      if (!check(!!id, `system notices: New ${NAMES[agent]} Conversation opens a page`, await tabs())) continue;
      made.push(id);
      const f = await until(() => k.pageOf(id), 30000);
      if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent).catch(() => '')) === NAMES[agent], `system notices: the page shows a ${NAMES[agent]} conversation`, id)) continue;
      const own = await f.evaluate(() => (typeof window.Notification === 'function' ? window.Notification.permission : 'unsupported'));
      seen[agent] = own;
      const listed = await until(async () => { const l = await linked(); return l && l.some((p) => p.from === `a tab of ${agent} chat`) ? l : null; }, 15000, 300);
      check(!!listed && listed.some((p) => p.from === `a tab of ${agent} chat` && p.permission === own),
        `system notices: the ${NAMES[agent]} page is one the core can put them up on, with its permission (${own})`, await linked());
      if (agent === 'claude') await shot('system-notice-pages-01-claude', { features: ['system-notice-pages'], part: EDITOR,
        expect: 'A new Claude Code conversation in a chat tab, its empty page with the message box: the page that puts up the notifications of the operating system looks as any chat page does, with nothing added to it.' });
      /* The page's side, its Notification a stand-in: the core's message puts one up with its title and words. */
      const got = await f.evaluate(() => {
        const made = [];
        class Stand { constructor(title, o) { made.push({ title, body: o && o.body, tag: o && o.tag }); } close() {} }
        Stand.permission = 'granted';
        const real = window.Notification;
        window.Notification = Stand;
        window.dispatchEvent(new MessageEvent('message', { data: { type: 'systemNotice', tag: 'probe', title: 'A conversation', body: 'It needs your answer.' } }));
        window.Notification = real;
        return made;
      });
      check(JSON.stringify(got) === JSON.stringify([{ title: 'A conversation', body: 'It needs your answer.', tag: 'probe' }]),
        `system notices: the ${NAMES[agent]} page puts one up when the core says so`, got);
    }
  } finally {
    if (t.out) fs.writeFileSync(path.join(t.out, 'notification-permission-chat.json'), JSON.stringify(seen, null, 2) + '\n');
    for (const id of made) await closeTab(id);
    await k.putBack(claudeWas).catch(() => {});
    await k.setting('agentTower.chat.codex.channels', codexWas).catch(() => {});
    await k.setting('agentTower.chat.antigravity.channels', agyWas).catch(() => {});
    fs.rmSync(standDir, { recursive: true, force: true });
  }
}

module.exports = { run, AGENTS };
