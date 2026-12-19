// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step cx-elsewhere-window of test/vscode/chat/run.js: a Codex conversation that another window of the same VS Code has
 * open. The Codex channel is the stand-in app-server (test/fake-codex-app-server.js with
 * test/fake-codex/elsewhere-idle.js), which lists one conversation in the window's folder, and each window runs its own
 * engines (agentTower.chat.runInBackground off, as the run has it). A second window of this VS Code (lib/window.js
 * openWindow) opens the conversation in a tab. This window's list then draws its row as open in another VS Code window:
 * dimmed, with a hover naming that window and no count of processes, since only one process has it open. Where there is
 * no /proc/locks (macOS, Windows), this window's Codex engine names that window only from the second window's host
 * record (src/engines/codex/holders.js holdersOfThread): the engine's row has one place in another VS Code window and
 * neither `processes` nor `procs`, since the record names no Codex process. On Linux the stand-in takes no lock, so the
 * engine names no holder there, and the list knows the other window only from that window's own entry. Once the second
 * window closes its tab, the row is no longer marked, and where there is no /proc/locks the engine's row has no place.
 * The Codex channels setting goes back as it was. The tab belongs to the second window, which closes at the end; the
 * step checks that this window keeps none of the chat tabs it opened (lib/own-tabs.js).
 */
const fs = require('fs');
const path = require('path');
const { CHAT } = require('./window');
const { ownTabsClosed } = require('./own-tabs');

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
  /* The conversation's row in this window's Codex engine: the other places it is open, its processes and its procs. */
  const engineRow = () => ext('const r = (await api.test.sessions()).find((x) => x.id === arg); return r ? { elsewhere: (r.elsewhere || []).map((e) => [e.kind, e.label]), processes: r.processes || 0, procs: (r.procs || []).length } : null;', ID).catch(() => null);
  const wasChannels = await call('const i = vscode.workspace.getConfiguration("agentTower.chat.codex").inspect("channels"); return i && i.globalValue !== undefined ? i.globalValue : null;');
  let b = null;
  try {
    // W1. The stand-in as Codex's channel.
    await setting('agentTower.chat.codex.channels', [{ name: CHANNEL, program: process.execPath, args: [FAKE],
      env: { CODEX_HOME: home, FAKE_CODEX_EXTRA: EXTRA, FAKE_CODEX_IDLE_ID: ID, FAKE_CODEX_IDLE_CWD: folder } }]);
    await reloaded();
    await list.show();
    const listed = await until(async () => { const d = await drawn(); return d && !d.dim ? d : null; }, 60000);
    if (!check(!!listed, 'cx-elsewhere-window: the Codex conversation of the window\'s folder is listed, not open elsewhere', listed)) return;

    // W2. Open in a second window.
    b = await openWindow({ name: 'cx-elsewhere-b', folder });
    const bExt = (body, arg, ms) => b.call(`${CHAT} ${body}`, arg, ms);
    const up = await until(() => bExt('return !!(api && api.test);').catch(() => false), 60000);
    if (!check(!!up, 'cx-elsewhere-window: the second window opens with Agent Tower in it', up)) return;
    await b.call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', ID).catch(() => {});
    const opened = await until(() => b.call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).some((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.includes(arg));', ID).catch(() => false), 30000);
    check(!!opened, 'cx-elsewhere-window: the second window opens the conversation in a tab', opened);

    // W3. This window's row while the second window has it open.
    const marked = await until(async () => { const d = await drawn(); return d && d.dim ? d : null; }, 60000);
    await rowOf().hover().catch(() => {});
    const tip = await until(async () => { const x = await list.hover(); return /VS Code window/.test(x) ? x : null; }, 10000);
    check(!!marked && !marked.procs, 'cx-elsewhere-window: with the second window showing it, its row here is dimmed and shows no count of processes', marked);
    check(!!tip, 'cx-elsewhere-window: its hover has the words "VS Code window"', tip || await list.hover());
    await shot('cx-elsewhere-window-1-row', { part: SIDEBAR, features: ['codex-elsewhere-window'],
      expect: `The session list in the side bar with the row "${TITLE}" dimmed, with the pointer over it: its pin, rename and archive buttons at its end, and its hover open below it with a last line "Open in the VS Code window "cx-elsewhere-b (Workspace)"". Not: "· 2 processes" or any red words after its title.` });
    await list.away();
    if (noLockList) {
      const fromRecord = await until(async () => { const r = await engineRow(); return r && r.elsewhere.length ? r : null; }, 60000);
      check(!!fromRecord && fromRecord.elsewhere.length === 1 && fromRecord.elsewhere[0][0] === 'vscode' && /another VS Code window/.test(fromRecord.elsewhere[0][1])
        && !fromRecord.processes && !fromRecord.procs,
      'cx-elsewhere-window: with no /proc/locks, this window\'s Codex engine names the other window from its host record: one place, no processes, no procs', fromRecord || await engineRow());
    } else console.log('  note  cx-elsewhere-window: this system has /proc/locks and the stand-in takes no lock, so the engine names no holder here; the list marks the row from the other window\'s entry');

    // W4. Closed in the second window.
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

module.exports = { run: ownTabsClosed(run) };
