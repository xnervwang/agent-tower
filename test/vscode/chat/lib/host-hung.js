// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation host that stops answering with a Claude Code conversation open in it, for test/vscode/chat/run.js
 * (step host-hung) on the stand-in claude program (helper/claude-stand-in.js). A window of its own, with
 * agentTower.chat.runInBackground on, has a conversation whose turn runs a command that does not end until the step lets
 * it (stand-in-turns/host-mix.js `hold`). The step stops the host process (SIGSTOP) and reloads the window: the window
 * finds no host that answers and starts the next one, which takes the lock once it has waited LOCK_STALE_MS
 * (src/agent-host/host.js takeLock()), while the stopped host goes on holding the conversation (leases.js). Opened
 * again, the conversation's tab says that an earlier background process, named by its process number, has it, with a
 * button to end that process, and no second claude program starts for it.
 *
 *   HH1  the stopped host goes on (SIGCONT): it finds its lock taken and hands the conversation over one at a time
 *        (reviewLock(), retire()); the tab opens it through the next host, the turn goes on there and ends with its
 *        reply once, the conversation goes to the next host, and the earlier host exits.
 *   HH2  that host is stopped in its turn, the window reloaded again, and the conversation's tab shows the button: the
 *        step presses it, the dialog names the process and what becomes of its conversations, and once its End Process
 *        is pressed the next host ends that process (endHeld) and takes the conversation on as after a crash, the same
 *        claude program going on; the turn ends with its reply once.
 *
 * Windows has no SIGSTOP: there the step says so and does nothing. It takes the pictures hg1-held (the tab that says
 * which process has the conversation) and hg2-ask (the dialog), prints a timeline, and copies the hosts' log and the
 * stand-in's log into the run's folder.
 */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const common = require('./t3-replies-common');
const { hostProcesses, stopHostFirstOnWindows } = require('./agent-host');
const { hostLines } = require('./host-handover');
const { HOLD } = require('../helper/stand-in-turns/host-mix');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const EDITOR = '#workbench\\.parts\\.editor';
const TRANSCRIPT = { CLAUDE_STAND_IN_TRANSCRIPT: '1' };
/* How long the next host may take to start: the window's hello to the stopped host times out, and the next host waits
   out the stale lock (host.js LOCK_STALE_MS) before it listens. */
const HOST_MS = 150000;
const HELD_WORDS = 'earlier Agent Tower background process';
/* What the page shows while a `hold` turn's command runs. */
const RUNNING = 'Running a long command';

/* t: { check, shot, until, sleep, frameWith, second, root, folder, home, out } */
async function run(t) {
  const { check, until, sleep } = t;
  const label = 'host-hung';
  if (process.platform === 'win32') { console.log(`  note  ${label}: Windows has no SIGSTOP to stop the conversation host with; the step runs on Linux and macOS`); return null; }
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const base = path.join(t.home, '.agent-tower');
  const d = dirs(base);
  const hostLog = path.join(d.run, 'host.log');
  await askHost('stop', { d }).catch(() => null);
  await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
  let logFrom = 0;
  try { logFrom = fs.statSync(hostLog).size; } catch (_) { logFrom = 0; }
  const marks = [];
  const mark = (what) => { marks.push({ at: Date.now(), what }); };
  const name = 'hg';
  const holds = [path.join(t.root, `${name}-hold-1`), path.join(t.root, `${name}-hold-2`)];
  const standInLog = path.join(t.root, `t3-replies-${name}-stand-in.jsonl`);
  const stopped = new Set();
  const w = await t.second({ 'agentTower.chat.runInBackground': true }, name);
  const tOf = { page: w.page, call: w.call, check, until, folder: t.folder, root: t.root };
  const hostLogLines = () => hostLines(hostLog, logFrom);
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; } };
  /* Whether process `pid` is stopped (its state T). */
  const isStopped = (pid) => {
    if (process.platform === 'linux') { try { const s = fs.readFileSync(`/proc/${pid}/stat`, 'latin1'); return s.slice(s.lastIndexOf(')') + 2).startsWith('T'); } catch (_) { return false; } }
    const r = cp.spawnSync('ps', ['-o', 'state=', '-p', String(pid)], { encoding: 'utf8' });
    return /T/.test(String(r.stdout || ''));
  };
  const stop = (pid) => { process.kill(pid, 'SIGSTOP'); stopped.add(pid); };
  const goOn = (pid) => { try { process.kill(pid, 'SIGCONT'); } catch (_) { /* gone */ } stopped.delete(pid); };
  /* The stand-in processes started for conversation `id`, by process id, in the order they started. */
  const programsOf = (id) => {
    let lines = [];
    try { lines = fs.readFileSync(standInLog, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { lines = []; }
    return [...new Set(lines.filter((l) => Array.isArray(l.args) && l.args.includes('--input-format') && l.args.includes(id)).map((l) => l.pid))];
  };
  /* The chat page of `id`, or the page its tab shows in its place: { f, held, text, button }. */
  const tabOf = async (id) => {
    for (const fr of w.page.frames()) {
      try {
        const s = await fr.evaluate((x) => {
          const chat = !!document.getElementById('input') && document.body.dataset.conversation === x;
          const button = document.getElementById('failAction');
          const again = document.getElementById('atTryAgain');
          const wait = document.querySelector('.at-fail-wait');
          /* Whether the button is drawn as Try again is, a secondary one: the same background. */
          const same = !!button && !!again && getComputedStyle(button).backgroundColor === getComputedStyle(again).backgroundColor;
          return { chat, text: document.body ? document.body.innerText : '', button: button ? button.textContent : '', wait: wait ? wait.textContent : '', same };
        }, id);
        if (s.chat) return { f: fr, chat: true };
        if (s.text.includes(HELD_WORDS)) return { f: fr, chat: false, text: s.text, button: s.button, wait: s.wait, same: s.same };
      } catch (_) { /* not ready */ }
    }
    return null;
  };
  const openIt = (id) => w.call('await vscode.commands.executeCommand("agentTower.chat.openConversation", { id: arg }); return true;', id).catch(() => false);
  /* The page of `id` once it is the chat page, its status and how many times `word` is in its log. */
  const look = async (id, word) => {
    const at = await tabOf(id);
    if (!at || !at.chat) return null;
    return at.f.evaluate((x) => {
      const log = document.getElementById('log');
      const kept = log ? [...log.children].map((r) => [r, r.style.contentVisibility]) : [];
      for (const [r] of kept) r.style.contentVisibility = 'visible';
      const text = log ? log.innerText : '';
      for (const [r, v] of kept) r.style.contentVisibility = v;
      return { status: document.body.dataset.status || '', count: x ? text.split(x).length - 1 : 0, running: /Running a long command/.test(text) };
    }, word).catch(() => null);
  };
  /* The host that runs after `was` stopped answering: one other than `was` that logged it listens. */
  const nextHost = (was) => until(async () => {
    const l = hostLogLines().filter((x) => x.pid !== was && /^listening on /.test(x.text)).pop();
    if (l && alive(l.pid)) return l.pid;
    /* A request starts a host once none answers (src/agent-host/client.js). */
    w.ext('return api.test.sessions();').catch(() => null);
    return null;
  }, HOST_MS, 2000);
  /* The tab of `id` once it says an earlier process has it, opened again as from a list until it does. */
  const heldTab = (id) => until(async () => {
    const at = await tabOf(id);
    if (at && !at.chat) return at;
    await openIt(id);
    return null;
  }, 90000, 3000);
  let conv = null;
  try {
    check(await w.ext('return api.test.usesHost();') === true, `${label}: the window runs its conversations in the conversation host`);
    conv = await common.open(tOf, name, TRANSCRIPT);
    if (!conv) return null;
    await conv.send(`[turn:host-mix] hold ${holds[0]}`);
    const running = await until(() => conv.f.evaluate(() => /Running a long command/.test(document.getElementById('log').textContent) || null).catch(() => null), 30000);
    const first = hostProcesses(base);
    const hostA = first.length === 1 ? first[0].pid : 0;
    const programs = programsOf(conv.id);
    check(!!running && !!hostA && programs.length === 1, `${label}: in the host a Claude Code conversation runs a command that does not end, in one stand-in process`, { hosts: first, programs });
    if (!running || !hostA || programs.length !== 1) return null;

    // HH1. The host stops answering; the window is reloaded and opens the conversation again.
    stop(hostA);
    mark(`host ${hostA} stopped (SIGSTOP)`);
    check(!!(await until(() => isStopped(hostA) || null, 5000, 50)), `${label}: the host process is stopped`);
    await w.reload();
    const hostB = await nextHost(hostA);
    mark(`the next host is ${hostB || 'not there'}`);
    check(!!hostB, `${label}: the window starts the next host, which takes the lock of the one that does not answer`, { now: hostProcesses(base) });
    if (!hostB) return null;
    const held = await heldTab(conv.id);
    mark(held ? 'the tab says an earlier process has the conversation' : 'the tab does not say so');
    check(!!held && held.text.includes(`(process ${hostA})`) && /stopped answering/.test(held.text) && /hands the conversation over/.test(held.text) && /End the Earlier Background Process/i.test(held.button),
      `${label}: the conversation's tab says that an earlier background process, process ${hostA}, has it and has stopped answering, that it hands it over when it answers again, and has a button to end it`,
      held ? { text: held.text.slice(0, 600), button: held.button } : null);
    check(!!held && held.wait === `Waiting for process ${hostA} to answer…` && held.same,
      `${label}: a line over the buttons says the tab waits for process ${hostA}, and the button that ends it is drawn as Try again is`, held);
    const during = programsOf(conv.id);
    check(during.length === 1 && during[0] === programs[0] && alive(programs[0]) && alive(hostA) && isStopped(hostA),
      `${label}: no second claude program starts for the conversation, and the stopped host still runs it`, { programs: during, stopped: isStopped(hostA) });
    if (held) await t.shot('hg1-held', { on: w.page, part: EDITOR, features: ['host-hung'],
      expect: `An editor tab of a Claude Code conversation whose page is a short text, not a chat: "This conversation could not be opened: it is still open in an earlier Agent Tower background process (process ${hostA}), which has stopped answering. When that process answers again it hands the conversation over, and this tab opens it then. Or end that process." Under it a fainter line "Waiting for process ${hostA} to answer…", then two buttons drawn alike, "End the Earlier Background Process" and "Try again". No error notice.` });

    goOn(hostA);
    mark(`host ${hostA} goes on (SIGCONT)`);
    const relayed = await until(async () => { const s = await look(conv.id); return s && s.running ? s : null; }, 90000, 1000);
    check(!!relayed, `${label}: once the earlier host goes on, the tab opens the conversation through the next host, its turn still running`, relayed);
    fs.writeFileSync(holds[0], 'go');
    const ended = await until(async () => { const s = await look(conv.id, HOLD.done); return s && s.status === 'idle' && s.count >= 1 ? s : null; }, 60000, 500);
    await sleep(1500);
    const once = await look(conv.id, HOLD.done);
    check(!!ended && !!once && once.count === 1, `${label}: the turn ends there with its reply, once`, once);
    const gone = await until(() => !alive(hostA) || null, 60000, 500);
    mark(gone ? `host ${hostA} exited` : `host ${hostA} still runs`);
    const said = (pid, re) => hostLogLines().some((l) => l.pid === pid && re.test(l.text));
    check(!!gone && said(hostA, /taken while this host did not answer; handing the conversations over to it one at a time/) && said(hostB, /hands its conversations over to this one/),
      `${label}: the earlier host hands the conversation over to the next one, which relays it, and exits once it has gone there`,
      hostLogLines().filter((l) => /hand|relay|lock|held|exits|stopped/.test(l.text)).map((l) => `${l.pid}: ${l.text}`).slice(-20));

    // HH2. The next host stops answering in its turn; the window is reloaded, and its user ends that host.
    await conv.again();
    await conv.send(`[turn:host-mix] hold ${holds[1]}`);
    /* The page has the first turn's words too: the second turn runs once they are there twice. */
    const again = await until(async () => { const s = await look(conv.id, RUNNING); return s && s.status !== 'idle' && s.count >= 2 ? s : null; }, 90000, 500);
    const before = programsOf(conv.id);
    const now = before[before.length - 1];
    check(!!again && hostProcesses(base).map((x) => x.pid).includes(hostB) && alive(now), `${label}: a turn runs again, now in the next host`, { programs: before });
    stop(hostB);
    mark(`host ${hostB} stopped (SIGSTOP)`);
    check(!!(await until(() => isStopped(hostB) || null, 5000, 50)), `${label}: that host process is stopped`);
    await w.reload();
    const hostC = await nextHost(hostB);
    mark(`the next host is ${hostC || 'not there'}`);
    const held2 = hostC ? await heldTab(conv.id) : null;
    check(!!held2 && held2.text.includes(`(process ${hostB})`), `${label}: its tab says that process ${hostB} has the conversation`, held2 ? held2.text.slice(0, 400) : null);
    if (!held2) return null;
    await held2.f.click('#failAction').catch(() => {});
    const dialog = () => w.page.evaluate(() => { const b = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent); return b ? b.innerText : ''; }).catch(() => '');
    const asked = await until(async () => { const x = await dialog(); return x.includes('End the earlier Agent Tower background process') ? x : null; }, 15000, 250);
    check(!!asked && asked.includes(`(process ${hostB})`) && /still has this conversation open/.test(asked) && /takes it over as after a crash/.test(asked) && /End Process/.test(asked),
      `${label}: the button asks first, in a dialog that names process ${hostB}, the conversation it has open, and that it is taken over as after a crash`, asked);
    if (asked) await t.shot('hg2-ask', { on: w.page, features: ['host-hung'],
      expect: `A modal dialog over the window titled "End the earlier Agent Tower background process (process ${hostB})?" with an End Process button and Cancel. Its detail says it has stopped answering and still has this conversation open, naming it in quotes, and that once it has ended the background process this window uses takes it over as after a crash. No error.` });
    await w.page.locator('.monaco-dialog-box .monaco-button', { hasText: 'End Process' }).first().click().catch(() => {});
    const endedB = await until(() => !alive(hostB) || null, 30000, 250);
    if (endedB) stopped.delete(hostB);
    mark(endedB ? `host ${hostB} ended` : `host ${hostB} still runs`);
    check(!!endedB && said(hostC, /as a window's user asked/), `${label}: confirmed, the next host ends process ${hostB}`, { alive: alive(hostB) });
    const back = await until(async () => { const s = await look(conv.id, RUNNING); return s && s.status !== 'idle' && s.count >= 2 ? s : null; }, 60000, 1000);
    const after = programsOf(conv.id);
    check(!!back && JSON.stringify(after) === JSON.stringify(before) && alive(now), `${label}: the tab opens the conversation, taken over with the same claude program and its turn still running`, { before, after, back });
    fs.writeFileSync(holds[1], 'go');
    const done2 = await until(async () => { const s = await look(conv.id, HOLD.done); return s && s.status === 'idle' && s.count >= 2 ? s : null; }, 60000, 500);
    await sleep(1500);
    const twice = await look(conv.id, HOLD.done);
    check(!!done2 && !!twice && twice.count === 2, `${label}: its turn ends with its reply once: the page has the reply of each turn, once each`, twice);
    return { hostA, hostB, hostC };
  } finally {
    for (const pid of [...stopped]) goOn(pid);
    for (const l of hostLogLines().filter((x) => /listening on|stale|held|hand|relay|ending|took on|lock|exits|stopped/.test(x.text))) {
      marks.push({ at: l.at, what: `host ${l.pid}: ${l.text.replace(/ on \S+host\.sock/, '')}` });
    }
    const t0 = marks.length ? Math.min(...marks.map((m) => m.at)) : 0;
    for (const m of marks.sort((a, b) => a.at - b.at)) console.log(`  note  ${label} ${new Date(m.at).toISOString().slice(11, 23)} (+${((m.at - t0) / 1000).toFixed(1)} s) ${m.what}`);
    if (w && w.page) await w.page.screenshot({ path: path.join(t.out, `${name}-last.png`) }).catch(() => {});
    try { fs.writeFileSync(path.join(t.out, `${name}-host.log`), fs.readFileSync(hostLog).subarray(logFrom)); } catch (_) { /* none */ }
    try { fs.copyFileSync(standInLog, path.join(t.out, `${name}-stand-in.jsonl`)); } catch (_) { /* none */ }
    for (const f of holds) { try { fs.writeFileSync(f, 'go'); } catch (_) { /* gone */ } }
    if (conv) await conv.close().catch(() => {});
    await stopHostFirstOnWindows({ askHost, d, base, until });
    await w.close().catch(() => {});
    await askHost('stop', { d }).catch(() => null);
    await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
    for (const x of hostProcesses(base)) { try { process.kill(x.pid, 'SIGKILL'); } catch (_) { /* gone */ } }
  }
}

module.exports = { run };
