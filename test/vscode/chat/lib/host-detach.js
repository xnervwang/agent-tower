// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Windows only: the conversation host outlives the VS Code window that started it (src/agent-host/launch.js). A window
 * of its own on the same home, with agentTower.chat.runInBackground on, starts a turn that waits a minute; its chat tab
 * closes, then the whole window, and each time the host process is still there and still holds the conversation, its
 * turn going on with no window. With the turn over, the window opens again on the same folders: the session list has
 * the conversation, and its page has the reply. Linux and macOS check this through agent-host's reloads, where the
 * host's parent becomes process 1.
 */
const fs = require('fs');
const path = require('path');
const { hostProcesses } = require('./agent-host');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const WORD = 'survived';
const ASK = `Wait 60 seconds, then reply with only the word ${WORD}.`;

/* t: { check, until, sleep, frameWith, home, chatHome, window(settings) } where window(settings) gives { open() }, and
   open() a window of its own on the same home, as lib/window.js open() returns it with ext() for the chat's handle. */
async function run(t) {
  const { check, until, frameWith, home, chatHome } = t;
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const base = path.join(home, '.agent-tower');
  const d = dirs(base);
  const held = async (id) => ((await askHost('conversations', { d }).catch(() => null)) || []).filter((c) => c.id === id);
  /* The fake backend's record of the conversation's events (chat/test/vscode/fake-backend.js). */
  const said = (id) => {
    try {
      const db = JSON.parse(fs.readFileSync(path.join(chatHome, 'fake-backend.json'), 'utf8'));
      return JSON.stringify(((db.sessions || {})[id] || {}).events || []);
    } catch (_) { return ''; }
  };
  const other = t.window({ 'agentTower.chat.runInBackground': true });
  let b = null;
  try {
    // D1. A turn that waits a minute, in the host.
    b = await other.open();
    check(await b.ext('return api.test.usesHost();') === true, 'a window with agentTower.chat.runInBackground on runs its conversations in the host');
    await b.call('return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    const f = await frameWith(b.page, '#input', 30000);
    const id = f ? await until(async () => (await b.call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom ? t.input.uri.path.split("/")[1] : "";')) || null, 10000) : '';
    check(!!id, 'a new conversation opens in a chat tab', id);
    if (!f || !id) return;
    await f.fill('#input', ASK);
    await f.press('#input', 'Enter');
    const busy = await until(async () => { const h = await held(id); return h.length === 1 && h[0].state === 'working' ? h : null; }, 30000);
    const hosts = hostProcesses(base);
    check(!!busy && hosts.length === 1, 'its turn runs in the host, one process apart from VS Code', { busy: busy || await held(id), hosts });
    if (hosts.length !== 1) return;

    // D2. The chat tab closes: the turn goes on in the host, with no window on it.
    await b.call('const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputCustom && t.input.uri.path.split("/")[1] === arg); await vscode.window.tabGroups.close(tabs); return true;', id).catch(() => {});
    const away = await until(async () => { const h = await held(id); return h.length === 1 && h[0].attached === 0 ? h : null; }, 20000);
    check(!!away && away[0].state === 'working' && hostProcesses(base).some((h) => h.pid === hosts[0].pid),
      'with its chat tab closed the host still runs its turn, and no window shows it', { away: away || await held(id), hosts: hostProcesses(base) });

    // D3. The whole window closes, and with it its extension host: the host process stays and still answers. VS Code
    //     quits as when the user closes it; close() ends the whole process tree, which would take the host with it.
    await b.call('setTimeout(() => vscode.commands.executeCommand("workbench.action.quit"), 200); return true;').catch(() => {});
    const quit = await until(() => (b.proc.exitCode !== null || b.proc.signalCode !== null ? true : null), 60000, 500);
    check(!!quit, 'VS Code quits when asked to, as when the user closes its window');
    /* Only the DevTools connection: close() would end the tree of a process id that may be another's by now. */
    await b.browser.close().catch(() => {});
    b = null;
    const still = hostProcesses(base);
    const answered = await held(id);
    check(still.some((h) => h.pid === hosts[0].pid) && answered.length === 1,
      'with the window closed the host process is still there and still holds the conversation', { before: hosts, after: still, held: answered });

    // D4. The turn ends with no window.
    const done = await until(async () => { const h = await held(id); return h.length === 1 && h[0].state !== 'working' && said(id).includes(WORD) ? h : null; }, 90000, 1000);
    check(!!done, 'its turn ends while no window is open, with the reply it was asked for', { held: await held(id), said: said(id).slice(-300) });

    // D5. The window opens again: the session list has the conversation, and its page has the reply.
    b = await other.open();
    const rows = await until(async () => { const r = await b.ext('return api.test.sessions();').catch(() => null); return Array.isArray(r) && r.some((x) => x.id === id) ? r : null; }, 30000);
    check(!!rows, 'the window opened again lists the conversation', rows ? rows.length : null);
    await b.call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', id).catch(() => {});
    const g = await frameWith(b.page, '#input', 30000);
    const reply = g ? await until(() => g.evaluate((w) => [...document.querySelectorAll('#log .msg.reply')].some((r) => r.textContent.includes(w)) || null, WORD), 30000) : null;
    check(!!reply, 'and its page has the reply the host got while no window was open');
  } finally {
    if (b) await b.close().catch(() => {});
    await askHost('stop', { d }).catch(() => null);
    await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
  }
}

module.exports = { run };
