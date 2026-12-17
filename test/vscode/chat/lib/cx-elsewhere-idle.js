// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation the terminal interface opens after the user stopped the background conversations (Stop
 * Background Conversations), so that no Codex program runs for the window, for test/vscode/chat/run.js: with
 * agentTower.chat.runInBackground on and the stand-in app-server (test/fake-codex-app-server.js with
 * test/fake-codex/elsewhere-idle.js) as the Codex channel, which lists one conversation in the window's folder. Linux
 * only, where the holder of a conversation is read from /proc/locks. Once the host is stopped, a process on a terminal
 * (`script` running `flock` on the conversation's lock file in the channel's Codex home) takes the lock, as
 * `codex resume <id>` does. Its row is then marked open in that terminal: dimmed, its hover saying where; Delete... says
 * it cannot be deleted yet, as it is open in a terminal; a click on it opens no tab and says where it is open. Once the
 * terminal lets it go and Codex's lock file goes, the row is no longer marked. The settings go back as they were.
 * The channel's Codex home is in /dev/shm where there is one: on an overlay file system, as in a container, /proc/locks
 * names a lock by the device of the file under it, not the one stat() gives, and no holder could be told there.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const H = require(path.join(ROOT, 'src', 'engines', 'codex', 'holders.js'));
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const EXTRA = path.join(ROOT, 'test', 'fake-codex', 'elsewhere-idle.js');
const ID = '01a2e1d1-0000-7000-8000-0000000000e2';
const TITLE = 'Held in a terminal';
const CHANNEL = 'Codex stand-in';
const SIDEBAR = '#workbench\\.parts\\.sidebar';

const has = (program) => { try { cp.execFileSync('sh', ['-c', `command -v ${program}`], { stdio: 'ignore' }); return true; } catch (_) { return false; } };

/* t: { page, call, ext, check, shot, until, sleep, reload, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, reload, folder, root } = t;
  if (process.platform !== 'linux' || !has('script') || !has('flock')) {
    console.log(`  note  cx-elsewhere-idle: its holder is read from /proc/locks and made with script and flock, which ${process.platform === 'linux' ? 'this machine lacks' : 'only Linux has'}`);
    return;
  }
  const { setting } = require('./window').helpers(call);
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  const home = fs.mkdtempSync(path.join(fs.existsSync('/dev/shm') ? '/dev/shm' : root, 'cx-elsewhere-idle-'));
  const locks = path.join(home, 'thread-writer-locks');
  fs.mkdirSync(locks, { recursive: true });
  const lockFile = path.join(locks, `${ID}.lock`);
  const list = require('./session-list').create({ page, call, until, sleep });
  const find = (rows) => (rows || []).find((r) => r.id === ID && r.section !== 'archived' && r.section !== 'closed') || null;
  const rowOf = () => list.sl.locator(`.sl-section:not([data-key="closed"]) .sl-row[data-key*='${ID}']`).first();
  const toast = (re) => page.evaluate((src) => [...document.querySelectorAll('.notification-toast')].map((e) => e.textContent).find((x) => new RegExp(src).test(x)) || null, re.source);
  /* The open dialog's message and detail. */
  const dialog = () => page.evaluate(() => {
    const b = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent);
    return b ? [...b.querySelectorAll('.dialog-message-text, .dialog-message-detail')].map((e) => e.textContent).join('\n') || b.innerText : '';
  });
  const tabOpen = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).some((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.includes(arg));', ID).catch(() => false);
  const wasChannels = await call('const i = vscode.workspace.getConfiguration("agentTower.chat.codex").inspect("channels"); return i && i.globalValue !== undefined ? i.globalValue : null;');
  let holder = null;
  const letGo = () => { if (holder) { try { process.kill(holder.pid, 'SIGKILL'); } catch (_) { /* gone */ } holder = null; } };
  try {
    // E1. The background conversations on, with the stand-in as Codex's channel: the row of its conversation is listed.
    await setting('agentTower.chat.codex.channels', [{ name: CHANNEL, program: process.execPath, args: [FAKE],
      env: { CODEX_HOME: home, FAKE_CODEX_EXTRA: EXTRA, FAKE_CODEX_IDLE_ID: ID, FAKE_CODEX_IDLE_CWD: folder, FAKE_CODEX_HELD: ID } }]);
    await setting('agentTower.chat.runInBackground', true);
    await reloaded();
    check(await ext('return api.test.usesHost();') === true, 'with agentTower.chat.runInBackground on, the chat pages use the conversation host');
    await list.show();
    const listed = await list.wait((r) => !!find(r), 40000);
    check(!!listed && !find(listed).dim, 'the Codex conversation of the window\'s folder is listed, not open elsewhere', find(listed || await list.rows()));
    if (!listed) return;

    // E2. Stop Background Conversations: no Codex program runs for the window from then on.
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    call('return vscode.commands.executeCommand("agentTower.chat.stopBackgroundConversations");', undefined, 60000).catch(() => {});
    if (await until(async () => (/background/.test(await dialog()) ? true : null), 15000)) {
      await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button', { hasText: /^Stop$/ }).first().click().catch(() => {});
    }
    const stopped = await until(() => toast(/Stopped (the background conversation host|\d+ background conversations?)\./), 30000);
    check(!!stopped, 'Stop Background Conversations stops the host', stopped);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    /* The list read again since, as when its view is shown again: what it gives is the rows the window last heard. */
    await call('await vscode.commands.executeCommand("workbench.view.explorer"); return true;').catch(() => {});
    await sleep(500);
    await list.show();
    await list.wait((r) => !!find(r), 15000);

    // E3. The terminal interface opens it: a process on a terminal holds the lock of its file, in the window's folder.
    //     `script` gives it the terminal; its input stays open, since it stops at the end of its input.
    holder = cp.spawn('script', ['-qfc', `exec flock ${JSON.stringify(lockFile)} sleep 600`, '/dev/null'], { cwd: folder, stdio: ['pipe', 'ignore', 'ignore'],
      env: { PATH: process.env.PATH || '/usr/bin:/bin', HOME: process.env.HOME || '/tmp', TERM: 'xterm' } });
    /* Its lock as /proc/locks lists it, by the device and inode stat() gives the lock file. */
    const keyNow = () => { try { return H.keyOf(fs.statSync(lockFile, { bigint: true })); } catch (_) { return ''; } };
    const listedLock = await until(() => { const k = keyNow(); return (k && H.heldLocks(fs.readFileSync('/proc/locks', 'utf8')).has(k)) || null; }, 15000);
    if (!check(!!listedLock, 'the stand-in for the terminal interface holds the lock of the conversation\'s file as /proc/locks lists it',
      { key: keyNow(), locks: fs.readFileSync('/proc/locks', 'utf8').split('\n').filter((l) => /FLOCK/.test(l)).slice(0, 8) })) return;
    const marked = await list.wait((r) => { const x = find(r); return x && x.dim; }, 30000);
    check(!!marked, 'with no Codex program running for the window, its row is marked open elsewhere once the terminal interface holds it: dimmed', find(marked || await list.rows()));
    await rowOf().hover().catch(() => {});
    const tip = await until(async () => { const x = await list.hover(); return /terminal pts\/\d+/.test(x) ? x : null; }, 10000);
    check(!!tip, 'its hover says it is open in a terminal', tip || await list.hover());
    await shot('cx-elsewhere-idle-1-row', { part: SIDEBAR, features: ['codex-elsewhere-stopped'],
      expect: `The session list in the side bar with the row "${TITLE}" dimmed and its hover box open under it: a line "Open in terminal pts/<number> in <a folder>", and under it the process with when it started and its command.` });
    await list.away();

    // E4. Delete... waits for it: it is open in a terminal.
    await rowOf().click({ button: 'right' });
    const items = await list.menu();
    check(!!items && items.some((x) => /^Delete/.test(x)), 'its menu has Delete...', items);
    await list.item('Delete').click().catch(() => {});
    const box = await until(async () => { const x = await dialog(); return /delete/i.test(x) ? x : null; }, 10000);
    check(!!box && /Can’t delete/.test(box) && box.includes('It’s open in a terminal. Close it there first.'),
      'Delete... says it cannot be deleted yet, as it is open in a terminal', box);
    await shot('cx-elsewhere-idle-2-delete', { features: ['codex-elsewhere-stopped'],
      expect: `A dialog in the middle of the window: "Can’t delete “${TITLE}” yet", then "It’s open in a terminal. Close it there first.", with a button to close it and no Delete button.` });
    await page.keyboard.press('Escape');
    await until(async () => (!(await dialog()) ? true : null), 5000);

    // E5. A click on it says where it is open and opens no tab.
    await rowOf().click();
    const told = await until(() => toast(/is open in terminal pts\/\d+.*Close it there first, so that two programs do not write the same conversation\./), 10000);
    await sleep(500);
    check(!!told && !(await tabOpen()), 'a click on its row says where it is open and opens no tab', { told, tab: await tabOpen() });
    await shot('cx-elsewhere-idle-3-click', { features: ['codex-elsewhere-stopped'],
      expect: `The session list in the side bar with the dimmed row "${TITLE}"; no chat tab of it is open, and a notification at the bottom right reads ""${TITLE}" is open in terminal pts/<number> in <a folder>. Close it there first, so that two programs do not write the same conversation."` });
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});

    // E6. The terminal lets it go and Codex's lock file goes: the row is no longer marked.
    letGo();
    try { fs.unlinkSync(lockFile); } catch (_) { /* gone */ }
    const free = await list.wait((r) => { const x = find(r); return x && !x.dim; }, 30000);
    check(!!free, 'once the terminal lets it go, its row is no longer marked open elsewhere', find(free || await list.rows()));
  } finally {
    letGo();
    try { fs.rmSync(home, { recursive: true, force: true }); } catch (_) { /* left */ }
    await setting('agentTower.chat.runInBackground', false).catch(() => {});
    await setting('agentTower.chat.codex.channels', wasChannels).catch(() => {});
    await reloaded();
  }
  check(await ext('return api.test.usesHost();') === false, 'with the setting back off, the chat pages run their engines in the window again');
}

module.exports = { run, ID };
