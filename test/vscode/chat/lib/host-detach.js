// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Windows and macOS: the conversation host outlives the VS Code window that started it (src/agent-host/launch.js). A
 * window of its own on the same home, with agentTower.chat.runInBackground on, starts a turn that waits a minute; its
 * chat tab closes, then VS Code quits (on macOS what Cmd+Q does), and each time the host process is still there and
 * still holds the conversation, its turn going on with no window. With the turn over, the window opens again on the
 * same folders: the session list has the conversation, and its page has the reply. On macOS VS Code goes on running
 * when only its window closes, with no extension host: another turn that waits half a minute is under way when the
 * window closes, the host and its runners stay, and a window opened again in the same VS Code lists the conversation
 * once and shows that reply once. Linux checks this through agent-host's reloads, where the host's parent becomes
 * process 1.
 *
 * Each of those turns waits on the fake backend's release file (chat/test/vscode/fake-backend.js
 * AGENT_TOWER_CHAT_FAKE_RELEASE): the step ends it once the window is gone and the host still has it, so that it ends
 * with no window, and its seconds remain the longest it waits. The variable goes into the window's OpenCode environment
 * once the window runs its conversations in the host, so that the change restarts the host's OpenCode with it, whether
 * the host started now or an earlier step left it running.
 */
const fs = require('fs');
const path = require('path');
const { hostProcesses } = require('./agent-host');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const WORD = 'survived';
const ASK = `Wait 60 seconds, then reply with only the word ${WORD}.`;
const AGAIN = 'again';
const ASK_AGAIN = `Wait 30 seconds, then reply with only the word ${AGAIN}.`;

/* The runner processes (src/agent-host/runner.js, copied to <base>/runner/<protocol>/) for the folder `base`. */
function runnerProcesses(base) {
  const lines = String(require('child_process').spawnSync('ps', ['-A', '-ww', '-o', 'pid=,args='], { encoding: 'utf8', maxBuffer: 64 << 20 }).stdout || '').split('\n');
  return lines.map((l) => /^\s*(\d+)\s+(.*)$/.exec(l)).filter((m) => m && /[\\/]runner[\\/]+\d+[\\/]+runner\.js/.test(m[2]) && m[2].includes(base)).map((m) => ({ pid: Number(m[1]), args: m[2] }));
}
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

/* t: { check, until, sleep, frameWith, home, chatHome, root, window(settings) } where window(settings) gives { open() },
   and open() a window of its own on the same home, as lib/window.js open() returns it with ext() for the chat's handle. */
async function run(t) {
  const { check, until, frameWith, home, chatHome, root } = t;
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
  /* Ends the turn under way: each call writes the release file something it did not say before. */
  const releaseFile = path.join(root, 'detach-release');
  let releases = 0;
  const release = () => { try { fs.writeFileSync(releaseFile, String(++releases)); } catch (_) { /* the turn waits all its seconds */ } };
  const other = t.window({ 'agentTower.chat.runInBackground': true });
  let b = null;
  try {
    // D1. A turn that waits a minute, in the host.
    b = await other.open();
    check(await b.ext('return api.test.usesHost();') === true, 'a window with agentTower.chat.runInBackground on runs its conversations in the host');
    await require('./window').helpers(b.call).setting('agentTower.chat.opencode.environment', { AGENT_TOWER_CHAT_FAKE_RELEASE: releaseFile }).catch(() => {});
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
    release();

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

    if (process.platform === 'darwin' && g && reply) await onlyTheWindow({ ...t, b, g, id, base, held, said, host: hosts[0].pid, release });
  } finally {
    if (b) await b.close().catch(() => {});
    await askHost('stop', { d }).catch(() => null);
    await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
  }
}

/* macOS: only the window closes, while a turn runs; VS Code goes on with no window and no extension host. */
async function onlyTheWindow(t) {
  const { check, until, frameWith, b, g, id, base, held, said, host, release } = t;
  // D6. Another turn, under way when the window closes.
  await g.fill('#input', ASK_AGAIN);
  await g.press('#input', 'Enter');
  const busy = await until(async () => { const h = await held(id); return h.length === 1 && h[0].state === 'working' ? h : null; }, 30000);
  /* The fake backend runs inside the host, so it may have no runner of its own; what there is has to stay. */
  const runners = runnerProcesses(base);
  console.log(`  note  macOS: ${runners.length} runner process(es) of this home while the turn runs`);
  check(!!busy, 'macOS: the next turn runs in the host', await held(id));
  await b.call('setTimeout(() => vscode.commands.executeCommand("workbench.action.closeWindow"), 200); return true;').catch(() => {});
  const closed = await until(() => (b.page.isClosed() ? true : null), 30000, 250);
  check(!!closed && b.proc.exitCode === null && b.proc.signalCode === null, 'macOS: the window closes and VS Code goes on running with no window',
    { closed: !!closed, exitCode: b.proc.exitCode, signal: b.proc.signalCode });
  const away = await until(async () => { const h = await held(id); return h.length === 1 && h[0].attached === 0 ? h : null; }, 20000);
  check(!!away && away[0].state === 'working' && hostProcesses(base).some((h) => h.pid === host) && runners.every((r) => alive(r.pid)),
    'macOS: with only the window closed the same host still runs the turn, every runner it had still there, and no window shows it',
    { away: away || await held(id), hosts: hostProcesses(base), runners, left: runners.filter((r) => !alive(r.pid)) });
  release();

  // D7. The turn ends with no window; a window opened again in the same VS Code lists it once and shows the reply once.
  const done = await until(async () => { const h = await held(id); return h.length === 1 && h[0].state !== 'working' && said(id).includes(AGAIN) ? h : null; }, 60000, 1000);
  check(!!done, 'macOS: that turn ends while VS Code has no window', { held: await held(id), said: said(id).slice(-300) });
  const page = await b.another();
  await until(() => b.ext('return !!(api && api.test);').catch(() => false), 60000);
  const rows = await until(async () => { const r = await b.ext('return api.test.sessions();').catch(() => null); return Array.isArray(r) && r.some((x) => x.id === id) ? r : null; }, 30000);
  check(!!rows && rows.filter((x) => x.id === id).length === 1, 'macOS: a window opened again in the running VS Code lists the conversation once',
    rows ? rows.filter((x) => x.id === id).length : null);
  await b.call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', id).catch(() => {});
  const f = await frameWith(page, '#input', 30000, id);
  const seen = f ? await until(() => f.evaluate((w) => { const n = [...document.querySelectorAll('#log .msg.reply')].filter((r) => r.textContent.includes(w)).length; return n ? n : null; }, AGAIN), 30000) : null;
  check(seen === 1, 'macOS: and its page shows the reply that came while VS Code had no window, once', seen);
  const after = hostProcesses(base);
  check(after.length === 1 && after[0].pid === host, 'macOS: and the same host process serves it', after);
}

module.exports = { run };
