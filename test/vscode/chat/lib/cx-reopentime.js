// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation opened again with no message sent, for test/vscode/chat/run.js, against the stand-in app-server
 * (test/fake-codex-app-server.js) as the first Codex channel: its last activity, which the session list's row shows as
 * its time and its hover as Last active, stays that of its last message as Codex records it (the thread's updatedAt,
 * 1797000100 s), not the moment it was opened. The channel setting goes back as it was, and the tab closes.
 */
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const THREAD = '01a2c0de-0000-7000-8000-0000000000e1';
const CHANNEL = 'Codex stand-in';
const LAST = 1797000100 * 1000;
const EDITOR = '#workbench\\.parts\\.editor';

/* t: { page, call, ext, check, shot, until, frameWith } */
async function run(t) {
  const { page, call, ext, check, shot, until, frameWith } = t;
  const { setting } = require('./window').helpers(call);
  const was = await call('const i = vscode.workspace.getConfiguration("agentTower.chat.codex").inspect("channels"); return i && i.globalValue !== undefined ? i.globalValue : null;');
  try {
    await setting('agentTower.chat.codex.channels', [{ name: CHANNEL, program: process.execPath, args: [FAKE], env: {} }]);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', THREAD).catch(() => {});
    const chat = await frameWith(page, '#input', 30000, THREAD);
    if (!check(!!chat, 'a Codex conversation opened again from its id opens in a chat tab')) return;
    const here = await until(async () => {
      const list = (await ext('return api.test.conversations();').catch(() => [])) || [];
      return list.find((c) => c && c.sessionId === THREAD) || null;
    }, 30000);
    check(!!here && here.lastActiveAt === LAST, "the open conversation's last activity is that of its last message, not the moment it was opened",
      here && { lastActiveAt: here.lastActiveAt, want: LAST });
    const listed = (await ext('return api.test.source.listSessions({ folders: [] });').catch(() => null)) || { sessions: [] };
    const row = (listed.sessions || []).find((r) => r && r.sessionId === THREAD) || null;
    check(!!row && row.lastActiveAt === LAST, "its row of the session list keeps that time, which its time and its hover's Last active show",
      row ? { lastActiveAt: row.lastActiveAt, want: LAST } : { rows: (listed.sessions || []).map((r) => r && r.sessionId) });
    await page.mouse.move(2, 450);
    await shot('cxrt1-reopened', { features: ['codex reopened time'], part: EDITOR,
      expect: 'A Codex conversation tab with "Earlier question" and "Earlier answer" in its log and nothing sent since; its message box is ready for a message.' });
  } finally {
    await call('const id = arg; const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.includes(id)); if (tabs.length) await vscode.window.tabGroups.close(tabs); return tabs.length;',
      THREAD).catch(() => {});
    await setting('agentTower.chat.codex.channels', was).catch(() => {});
  }
}

module.exports = { run, THREAD, LAST };
