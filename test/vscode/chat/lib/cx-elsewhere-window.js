// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation another window of the same VS Code has open, for test/vscode/chat/run.js: with the stand-in
 * app-server (test/fake-codex-app-server.js with test/fake-codex/elsewhere-idle.js) as the Codex channel, which lists one
 * conversation in the window's folder, and the engines running in each window (agentTower.chat.runInBackground off, as
 * the run has it). A second window of this VS Code (lib/window.js openWindow) opens it in a tab. This window's list then
 * draws its row open in another VS Code window: dimmed, its hover naming that window, and with no count of processes,
 * one process having it open. Where there is no /proc/locks (macOS, Windows), this window's Codex engine names that
 * window from its host record alone (src/engines/codex/holders.js holdersOfThread): the engine's row has one place in
 * another VS Code window and neither `processes` nor `procs`, a record naming no Codex process. On Linux the stand-in
 * takes no lock, so the engine names no holder there, and the list has the window from that window's entry alone. Once
 * the second window closes its tab, the row is no longer marked, and where there is no /proc/locks the engine's row has
 * no place. The settings go back as they were.
 */
const fs = require('fs');
const path = require('path');
const { CHAT } = require('./window');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const EXTRA = path.join(ROOT, 'test', 'fake-codex', 'elsewhere-idle.js');
const ID = '01a2e1d1-0000-7000-8000-0000000000e9';
const TITLE = 'Held in a terminal';
const CHANNEL = 'Codex stand-in';
const SIDEBAR = '#workbench\\.parts\\.sidebar';

/* t: { page, call, ext, check, shot, until, sleep, reload, openWindow, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, reload, openWindow, folder, root } = t;
  if (typeof openWindow !== 'function') { console.log('  note  cx-elsewhere-window: this run opens no second window'); return; }
  const { setting } = require('./window').helpers(call);
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  const noLockList = !fs.existsSync('/proc/locks');
  const home = fs.mkdtempSync(path.join(root, 'cx-elsewhere-window-'));
  const list = require('./session-list').create({ page, call, until, sleep });
  const rowOf = () => list.sl.locator(`.sl-section:not([data-key="closed"]) .sl-row[data-key*='${ID}']`).first();
  /* The row as the page draws it: dimmed, and the red count of processes ('' while hidden). */
  const drawn = () => list.sl.evaluate((id) => {
    const r = [...document.querySelectorAll('.sl-section:not([data-key="closed"]) .sl-row')].find((x) => String(x.dataset.key || '').includes(id));
    if (!r) return null;
    const procs = r.querySelector('.sl-procs');
    return { dim: r.classList.contains('sl-elsewhere'), procs: procs && !procs.classList.contains('sl-hidden') ? procs.textContent : '' };
  }, ID).catch(() => null);
  /* This window's Codex engine's row of the conversation: its places, processes and procs. */
  const engineRow = () => ext('const r = (await api.test.sessions()).find((x) => x.id === arg); return r ? { elsewhere: (r.elsewhere || []).map((e) => [e.kind, e.label]), processes: r.processes || 0, procs: (r.procs || []).length } : null;', ID).catch(() => null);
  const wasChannels = await call('const i = vscode.workspace.getConfiguration("agentTower.chat.codex").inspect("channels"); return i && i.globalValue !== undefined ? i.globalValue : null;');
  let b = null;
  try {
    // W1. The stand-in as Codex's channel: the row of its conversation is listed, not open elsewhere.
    await setting('agentTower.chat.codex.channels', [{ name: CHANNEL, program: process.execPath, args: [FAKE],
      env: { CODEX_HOME: home, FAKE_CODEX_EXTRA: EXTRA, FAKE_CODEX_IDLE_ID: ID, FAKE_CODEX_IDLE_CWD: folder } }]);
    await reloaded();
    await list.show();
    const listed = await until(async () => { const d = await drawn(); return d && !d.dim ? d : null; }, 60000);
    if (!check(!!listed, 'cx-elsewhere-window: the Codex conversation of the window\'s folder is listed, not open elsewhere', listed)) return;

    // W2. A second window of this VS Code opens it in a tab.
    b = await openWindow({ name: 'cx-elsewhere-b', folder });
    const bExt = (body, arg, ms) => b.call(`${CHAT} ${body}`, arg, ms);
    const up = await until(() => bExt('return !!(api && api.test);').catch(() => false), 60000);
    if (!check(!!up, 'cx-elsewhere-window: a second window of this VS Code is up with Agent Tower', up)) return;
    await b.call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', ID).catch(() => {});
    const opened = await until(() => b.call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).some((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.includes(arg));', ID).catch(() => false), 30000);
    check(!!opened, 'cx-elsewhere-window: the second window opens the conversation in a tab', opened);

    // W3. This window's row: open in that window, dimmed, its hover naming it, no count of processes.
    const marked = await until(async () => { const d = await drawn(); return d && d.dim ? d : null; }, 60000);
    await rowOf().hover().catch(() => {});
    const tip = await until(async () => { const x = await list.hover(); return /VS Code window/.test(x) ? x : null; }, 10000);
    check(!!marked && !marked.procs, 'cx-elsewhere-window: with the second window showing it, its row here is dimmed and counts no processes', marked);
    check(!!tip, 'cx-elsewhere-window: its hover names the other VS Code window', tip || await list.hover());
    await shot('cx-elsewhere-window-1-row', { part: SIDEBAR, features: ['codex-elsewhere-window'],
      expect: `The session list in the side bar with the row "${TITLE}" dimmed, its pin, rename and archive buttons at its end under the pointer, and its hover open under it with a last line "Open in the VS Code window "cx-elsewhere-b (Workspace)"". Not: "· 2 processes" or any red words after its title.` });
    await list.away();
    if (noLockList) {
      const fromRecord = await until(async () => { const r = await engineRow(); return r && r.elsewhere.length ? r : null; }, 60000);
      check(!!fromRecord && fromRecord.elsewhere.length === 1 && fromRecord.elsewhere[0][0] === 'vscode' && /another VS Code window/.test(fromRecord.elsewhere[0][1])
        && !fromRecord.processes && !fromRecord.procs,
      'cx-elsewhere-window: with no /proc/locks, this window\'s Codex engine names the other window from its host record: one place, no processes, no procs', fromRecord || await engineRow());
    } else console.log('  note  cx-elsewhere-window: this system has /proc/locks, which the stand-in takes no lock in, so the engine names no holder here; the list marks the row from the other window\'s entry');

    // W4. The second window closes its tab: the row is no longer marked.
    await b.call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
    const free = await until(async () => { const d = await drawn(); return d && !d.dim ? d : null; }, 90000);
    check(!!free, 'cx-elsewhere-window: once the second window closes its tab, the row is no longer marked open elsewhere', free || await drawn());
    if (noLockList) {
      const gone = await until(async () => { const r = await engineRow(); return r && !r.elsewhere.length ? r : null; }, 90000);
      check(!!gone, 'cx-elsewhere-window: and this window\'s Codex engine no longer names a place', gone || await engineRow());
    }
  } finally {
    if (b) await b.close().catch(() => {});
    try { fs.rmSync(home, { recursive: true, force: true }); } catch (_) { /* left */ }
    await setting('agentTower.chat.codex.channels', wasChannels).catch(() => {});
    await reloaded();
  }
}

module.exports = { run };
