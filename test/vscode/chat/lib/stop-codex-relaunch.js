// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation whose channel changes how Codex is started while a command it left running continues in a
 * background terminal of its app-server (src/engines/codex/conversation.js runsHere, worksHere), for
 * test/vscode/chat/run.js on the stand-in app-server (test/fake-codex-app-server.js with test/fake-codex/background.js,
 * whose "leave for <ms>" ends its turn with a command that ends <ms> later, and channel-move.js, which holds Codex's
 * writer lock). The Work channel's variables change, each time with its own log file, so that its app-servers can be
 * told apart:
 *   a command running in the background   the conversation stays in the app-server it already had, which is not asked
 *                                         to stop the command; once the command has ended by itself, the conversation
 *                                         goes on in an app-server started with the new settings, and its row says the
 *                                         command finished
 *   nothing running                       the conversation moves at once to a newly started app-server, and the next
 *                                         message runs there
 * The channel setting is put back as it was, and the tab closes.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../../../lib/jsonl');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const EXTRAS = ['channel-move.js', 'background.js'].map((f) => path.join(ROOT, 'test', 'fake-codex', f)).join(path.delimiter);
const LEAVE = 'leave for 9000';
const NEXT = 'And once it is done';
const STOPPED = /Codex stopped|stopped unexpectedly/i;
const EDITOR = '#workbench\\.parts\\.editor';

function readPage() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const status = document.getElementById('status');
  return { idle: !status || status.hidden, conversation: document.body.dataset.conversation || '', log: text(document.getElementById('log')) };
}

/* t: { page, call, check, shot, until, sleep, frameWith, out } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, out } = t;
  const { setting } = require('./window').helpers(call);
  const work = path.join(out, 'stop-codex-relaunch');
  const home = path.join(work, 'codex-home');
  const locks = path.join(work, 'locks');
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(locks, { recursive: true });
  const logOf = (n) => path.join(work, `work-${n}.jsonl`);
  const sent = (n, method) => { try { return readJsonLines(logOf(n)).filter((r) => r.method === method).map((r) => r.params || {}); } catch (_) { return []; } };
  const textOf = (p) => ((p.input || []).find((c) => c && c.type === 'text') || {}).text || '';
  const channel = (n) => ({ name: 'Work', program: process.execPath, args: [FAKE],
    env: { CODEX_HOME: home, FAKE_CODEX_LOG: logOf(n), FAKE_CODEX_EXTRA: EXTRAS, FAKE_MOVE_DIR: locks, FAKE_MOVE_LET_GO_MS: '200' } });
  const was = await call('const i = vscode.workspace.getConfiguration("agentTower.chat.codex").inspect("channels"); return i && i.globalValue !== undefined ? i.globalValue : null;');
  let id = '';
  let waited = '';
  try {
    await setting('agentTower.chat.codex.channels', [channel(1)]);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
    await sleep(1500);
    const start = await frameWith(page, 'body[data-agent="Codex"] #input', 30000);
    if (!check(!!start, 'New Codex Conversation opens a Codex chat page')) return;
    waited = await start.evaluate(() => document.body.dataset.conversation || '').catch(() => '');

    // SX1. A turn that leaves a command running in a background terminal; the channel changes meanwhile.
    await start.fill('#input', LEAVE);
    await start.press('#input', 'Enter');
    const chat = await frameWith(page, 'body[data-agent="Codex"] #log .msg.user', 30000);
    const left = chat && await until(async () => { const r = await chat.evaluate(readPage); return r.idle && r.log.includes('started') ? r : null; }, 30000);
    if (!check(!!left && sent(1, 'turn/start').map(textOf).includes(LEAVE), 'the turn ends with its command still running in a background terminal of the Work channel\'s app-server',
      { page: left, turns: sent(1, 'turn/start').map(textOf) })) return;
    id = left.conversation;
    const changedAt = Date.now();
    await setting('agentTower.chat.codex.channels', [channel(2)]);
    await sleep(3000);
    check(!sent(2, 'thread/resume').some((p) => p.threadId === id) && !sent(1, 'thread/backgroundTerminals/terminate').length && !sent(1, 'thread/unsubscribe').some((p) => p.threadId === id),
      'with the channel changed while the command runs, the conversation keeps its earlier app-server, and the command is not stopped',
      { resumedThere: sent(2, 'thread/resume'), terminate: sent(1, 'thread/backgroundTerminals/terminate'), unsubscribe: sent(1, 'thread/unsubscribe') });
    const moved = await until(() => sent(2, 'thread/resume').some((p) => p.threadId === id), 40000, 500);
    const page2 = await chat.evaluate(readPage);
    check(!!moved && Date.now() - changedAt > 5000 && !sent(1, 'thread/backgroundTerminals/terminate').length && !STOPPED.test(page2.log),
      'once the command has ended by itself the conversation goes on in an app-server started with the new settings; the command was never asked to stop, and the page does not say it was stopped',
      { moved: !!moved, after: Date.now() - changedAt, log: page2.log.slice(-1200) });
    await page.mouse.move(2, 450);
    await shot('stop-codex-relaunch-01-after', { features: ['stop-codex-relaunch'], part: EDITOR,
      expect: `A Codex chat tab with the message "${LEAVE}" in its bubble and Codex's answer "started" under it, with the command the turn left running shown in the conversation. No red error card and no "Codex stopped" anywhere on the page.` });

    // SX2. Nothing running: a change moves the conversation at once, and the next message runs there.
    await setting('agentTower.chat.codex.channels', [channel(3)]);
    const now = await until(() => sent(3, 'thread/resume').some((p) => p.threadId === id), 20000, 300);
    check(!!now, 'with nothing running, a change of the channel moves the conversation at once to a newly started app-server');
    await chat.fill('#input', NEXT);
    await chat.press('#input', 'Enter');
    const last = await until(async () => { const r = await chat.evaluate(readPage); return r.idle && sent(3, 'turn/start').map(textOf).includes(NEXT) ? r : null; }, 30000);
    check(!!last && !sent(2, 'turn/start').map(textOf).includes(NEXT), 'the next message runs in the new app-server', { turns3: sent(3, 'turn/start').map(textOf), turns2: sent(2, 'turn/start').map(textOf) });
  } finally {
    const ids = [id, waited].filter(Boolean);
    if (ids.length) await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && arg.includes(x.input.uri.path.split("/")[1]))); return true;', ids).catch(() => {});
    await setting('agentTower.chat.codex.channels', was).catch(() => {});
  }
}

module.exports = { run };
