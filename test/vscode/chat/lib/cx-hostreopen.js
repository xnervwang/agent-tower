// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation started in a window whose conversations run in the conversation host
 * (agentTower.chat.runInBackground), answered, its tab closed while the host keeps it, then opened again with no
 * message sent, from its id as the session list opens a row and with Reopen Closed Conversation, for
 * test/vscode/chat/run.js (step cx-hostreopen). Its last activity as the window has it, which the session list's row
 * takes when it is later than Codex's (chat/src/host/engine-source.js toSession) and shows as its time and its hover's
 * Last active, stays that of its last reply, not the moment it opened again; read at once and again a few seconds on.
 * A window of its own, with a home of its own, so that its host is its own; its Codex channel is the stand-in
 * app-server (test/fake-codex-app-server.js). Its tab is closed by the ids it is named by (lib/own-tabs.js), and the
 * window and its host are stopped at the end.
 *
 * With t.inHost false (step cx-hostreopen-off) the window runs its conversations itself: closing the tab stops the
 * conversation, and opening it again opens it anew from Codex's record, whose time the stand-in gives as a fixed
 * moment in the past; there its last activity is no later than its last reply.
 */
const path = require('path');
const { hostProcesses, stopHostFirstOnWindows } = require('./agent-host');
const { ownTabsClosed, closeChatTabs } = require('./own-tabs');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const SCHEME = 'agenttowerchat-session';
const EDITOR = '#workbench\\.parts\\.editor';
/* How long the tab stays closed before it opens again: long enough that a time taken at the opening is told apart. */
const CLOSED_MS = 8000;

/* The user settings of the step's window. */
function settings(log, inHost = true) {
  return {
    'agentTower.chat.runInBackground': inHost,
    'agentTower.chat.engine': 'codex',
    'agentTower.chat.codex.channels': [{ name: 'Codex stand-in', program: process.execPath, args: [FAKE], env: { FAKE_CODEX_LOG: log } }],
  };
}

/* The step in its window: `t` as inOwnWindow() gives it, with that window's page, call and ext. */
async function steps(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, inHost } = t;
  const usesHost = await ext('return api.test.usesHost();').catch(() => null);
  if (!check(usesHost === inHost, inHost ? 'cx-hostreopen: the window\'s conversations run in the conversation host' : 'cx-hostreopen: the window runs its conversations itself', { usesHost })) return;
  const activeId = () => call(`const t = vscode.window.tabGroups.activeTabGroup.activeTab;
    return t && t.input instanceof vscode.TabInputCustom && String(t.input.uri.scheme) === ${JSON.stringify(SCHEME)} ? String(t.input.uri.path).replace(/^\\/+/, '').split('/')[0] : null;`).catch(() => null);
  const snap = (id) => ext('return api.test.snapshot(arg);', id).catch(() => null);
  const listed = async (id) => ((await ext('return api.test.conversations();').catch(() => [])) || []).find((c) => c && c.sessionId === id) || null;

  /* A new Codex conversation in a tab, answered once. */
  await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("agentTower.chat.newCodexConversation"); return true;').catch(() => {});
  const standbyId = await until(activeId, 30000);
  const chat = standbyId ? await frameWith(page, 'body[data-agent="Codex"] #input', 30000, standbyId) : null;
  if (!check(!!chat, 'cx-hostreopen: New Codex Conversation opens a Codex tab', { standbyId })) return;
  await chat.fill('#input', 'Hello from a background window');
  await chat.press('#input', 'Enter');
  /* The message starts a new conversation, which takes over the page it was typed on; the page names that
     conversation (lib/cx-firstsend.js). */
  const done = await until(async () => {
    const id = await chat.evaluate(() => document.body.dataset.conversation || '').catch(() => '');
    const s = id && id !== standbyId ? await snap(id) : null;
    return s && s.activity !== 'working' && s.activity !== 'waiting' && Number(s.lastReplyAt) > 0 ? { id, s } : null;
  }, 40000);
  if (!check(!!done, 'cx-hostreopen: the message starts a conversation and gets a reply', done)) return;
  const id = done.id;
  await sleep(1500);
  const before = await snap(id);
  const last = Math.max(Number(before && before.lastUserAt) || 0, Number(before && before.lastReplyAt) || 0);
  /* Matches the time of its last message or reply, give or take a second for the events that close its turn; without
     the host, up to a second after it (see the top of this file). */
  const near = (at) => Number(at) > 0 && (inHost ? Math.abs(Number(at) - last) <= 1000 : Number(at) <= last + 1000);

  /* Its tab closed, by the id it opened with, which it keeps once the conversation the message starts takes its page
     over; with t.inHost the host keeps the conversation. */
  await closeChatTabs(call, [standbyId, id]);
  await until(async () => !(await snap(id)), 15000);
  await sleep(CLOSED_MS);
  const reads = async (how) => {
    const opened = Date.now();
    const f = await frameWith(page, 'body[data-agent="Codex"] #input', 30000, id);
    if (!check(!!f, `cx-hostreopen: ${how} opens it again in a tab`)) return;
    const first = await until(async () => { const s = await snap(id); return s && Number(s.lastActiveAt) > 0 ? s : null; }, 15000);
    const row = await listed(id);
    check(!!first && near(first.lastActiveAt) && !!row && near(row.lastActiveAt) && last < opened - CLOSED_MS / 2,
      `cx-hostreopen: ${how}, with no message sent, its last activity is its last reply, not the moment it opened again`,
      { lastActiveAt: first && first.lastActiveAt, listed: row && row.lastActiveAt, want: last, opened });
    await sleep(5000);
    const later = await snap(id);
    check(!!later && near(later.lastActiveAt), `cx-hostreopen: ${how}, a few seconds later its last activity is still the time of its last reply`, { lastActiveAt: later && later.lastActiveAt, want: last });
  };
  /* From its id, as the session list opens its row. */
  await call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', id).catch(() => {});
  await reads('opened from its id');
  await page.mouse.move(2, 450);
  if (inHost) await shot('cxhr1-reopened', { on: page, features: ['codex reopened time in the host'], part: EDITOR,
    expect: 'A Codex conversation tab with the message "Hello from a background window" and the stand-in\'s reply under it (thinking, a command, a changed file and its text); nothing sent since, and its message box is empty and ready for a message.' });
  /* Closed again, by its id, and back with Reopen Closed Conversation. */
  await closeChatTabs(call, [id]);
  await until(async () => !(await snap(id)), 15000);
  await sleep(CLOSED_MS);
  await call('return vscode.commands.executeCommand("agentTower.reopenClosedConversation");').catch(() => {});
  await reads('Reopen Closed Conversation');
}

/* t: { check, shot, until, sleep, frameWith, open, home, inHost }: open() the step's window, as lib/window.js open()
   returns it with ext() for the chat's handle, on home `home` with the user settings of settings(). Runs `inWindow` in
   that window, and stops the window and its host however it ends. */
function inOwnWindow(inWindow) {
  return async (t) => {
    const { until, sleep, home } = t;
    const inHost = t.inHost !== false;
    const check = (ok, what, detail) => t.check(ok, inHost ? what : what.replace(/^cx-hostreopen:/, 'cx-hostreopen-off:'), detail);
    const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
    const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
    const base = path.join(home, '.agent-tower');
    const d = dirs(base);
    let w = null;
    try {
      w = await t.open();
      return await inWindow({ ...t, page: w.page, call: w.call, ext: w.ext, check, inHost });
    } finally {
      await stopHostFirstOnWindows({ askHost, d, base, until });
      if (w) await w.close().catch(() => {});
      await askHost('stop', { d }).catch(() => null);
      await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
      await sleep(300);
    }
  };
}

/* The tabs the step opens in its window close by the ids they are named by however it ends, before the window does
   (lib/own-tabs.js). */
module.exports = { run: inOwnWindow(ownTabsClosed(steps)), settings };
