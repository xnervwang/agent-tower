// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host stopping an old process on its own once a VS Code window is closed, on Linux.
 * A window of its own, with agentTower.chat.runInBackground on, runs two Claude Code conversations in the conversation
 * host on the stand-in claude program (helper/claude-stand-in.js): "Release notes", and "Autostop lead", which the
 * supervisors' table makes its lead. A terminal (script(1) gives one) runs the stand-in with --resume on Release notes,
 * named by a session record as Claude Code names its own process. Once both processes have been idle long enough
 * (AGENT_TOWER_CHAT_TEST_PROC_IDLE_MS shortens that) VS Code quits, which ends the window and its extension host; the
 * host stays and, once the window has also been gone that long (a reloading window comes back sooner), stops the
 * process of Release notes that the window started, and tells Autostop lead.
 * The terminal's process goes on. The window opens again: Autostop lead's page has the notice, once, and the Supervisor
 * panel's row of Release notes no longer says it runs in two processes, nor offers to stop the old one. The window, its
 * home and its processes are this step's own; its host is stopped at the end.
 */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const { hostProcesses } = require('./agent-host');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const { TURN, VERSION } = require('../helper/claude-stand-in');
const EDITOR = '#workbench\\.parts\\.editor';
const CORE = 'const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const ap = (e.isActive ? e.exports : await e.activate()).agentTower;';
const SOURCE = 'claude-code';
const AUTO = /Agent Tower stopped its process pid (\d+), started [^,]+, in an extension host whose window is gone, as it was idle and its window was gone\./;
/* What the engine logs as it stops its program for the supervisors (src/engines/claude/process-stop.js), and as it stops
   one no window has shown for five minutes. */
const SUPERVISORS_STOP = 'another process also runs this conversation, and the supervisors stop this one';
const NO_WINDOW_STOP = /no window showed it for \d+ min/;

/* Whether process `pid` runs, not counting one that has ended and waits to be reaped. */
const alive = (pid) => { try { const s = fs.readFileSync(`/proc/${pid}/stat`, 'latin1'); return s.slice(s.lastIndexOf(')') + 2)[0] !== 'Z'; } catch (_) { return false; } };
const lines = (file) => { try { return fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };
const read = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch (_) { return ''; } };
const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

/* t: { check, shot, until, sleep, frameWith, open, home, folder, env, log, termLog }: open() a window of this step's own on
   home `home` with environment `env`, as lib/window.js open() returns it with ext() for the chat's handle; `log` and
   `termLog` the stand-in's logs of the window's channel and of the terminal; `out` the run's results folder, which
   gets a picture of this step's window when its conversations do not start. */
async function run(t) {
  const { check, shot, until, sleep, frameWith, home, folder, env, log, termLog } = t;
  if (process.platform !== 'linux') { console.log('  note  host-autostop runs on Linux: the terminal is script(1), and the session record\'s start is read from /proc'); return; }
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const { startOf } = require(path.join(ROOT, 'src', 'engines', 'claude', 'processes.js'));
  const { pidDomain } = require(path.join(ROOT, 'src', 'engines', 'claude', 'machine.js'));
  const base = path.join(home, '.agent-tower');
  const d = dirs(base);
  const supervisors = path.join(home, '.agent-work-plan', 'supervisors');
  const sessionsDir = path.join(home, '.claude', 'sessions');
  let w = null, term = null;
  /* The stand-in processes the window's channel started for conversation `id` (with --input-format: a probe such as
     claude --version has none), by pid. */
  const programsOf = (id) => lines(log).filter((l) => Array.isArray(l.args) && l.args.includes('--input-format') && l.args.includes(id)).map((l) => l.pid);
  /* The chat page of conversation `id` in window `b`, whichever frame it is in. */
  const pageOf = async (b, id) => {
    for (const f of b.page.frames()) {
      try { if (await f.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x, id)) return f; } catch (_) { /* not ready */ }
    }
    return null;
  };
  const tabs = (b) => b.call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  /* What a chat page says of itself, for a check that fails: its state, the end of its log and what its box holds. */
  const stateOf = (f) => f.evaluate(() => {
    const log = document.getElementById('log'), input = document.getElementById('input');
    return { status: document.body.dataset.status || '', agent: document.body.dataset.agent || '', input: input ? input.value : null,
      log: log ? log.textContent.replace(/\s+/g, ' ').trim().slice(-400) : null };
  }).catch((e) => ({ error: String((e && e.message) || e).slice(0, 200) }));
  /* A new Claude Code conversation in window `b` that has played the stand-in's turn: { id, f }, or { why, ... } saying
     where it stopped. */
  const fresh = async (b, words) => {
    const known = ((await tabs(b)) || []).map((x) => x.id);
    await b.call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");').catch(() => {});
    const id = await until(async () => { const x = ((await tabs(b)) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
    if (!id) return { why: 'no new tab', tabs: await tabs(b) };
    const f = await until(() => pageOf(b, id), 30000);
    if (!f) return { why: 'no chat page', id, frames: b.page.frames().map((x) => x.url().slice(0, 80)) };
    /* The words are taken once the box no longer holds them; an Enter the page did not take leaves them there, with a
       new line after them. */
    await f.fill('#input', words);
    await f.press('#input', 'Enter');
    const went = !!await until(() => f.evaluate((x) => (!document.getElementById('input').value.includes(x) ? true : null), words).catch(() => null), 10000, 200);
    const ended = await until(() => f.evaluate((closing) => (document.body.dataset.status === 'idle' && document.getElementById('log').textContent.includes(closing)) || null, TURN.closing), 60000, 500);
    if (ended) return { id, f };
    return { why: went ? 'the turn did not end' : 'the box did not let the words go', id, received: lines(log).filter((l) => typeof l.received === 'string').map((l) => [l.pid, l.received.slice(0, 60)]),
      started: lines(log).filter((l) => Array.isArray(l.args)).map((l) => [l.pid, l.args.includes(id), l.args.includes('--input-format')]), page: await stateOf(f) };
  };
  const rowOf = async (b, id) => ((await b.ext('return api.test.sessions();').catch(() => null)) || []).find((r) => r.id === id) || null;
  try {
    // HA1. A window of its own, its conversations in the host.
    w = await t.open();
    check(await w.ext('return api.test.usesHost();') === true, 'host-autostop: a window with agentTower.chat.runInBackground on runs its conversations in the conversation host');
    const trust = await w.call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      const t = require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg);
      return { trusted: t.trusted };`, folder);
    if (!check(!!trust && trust.trusted, 'host-autostop: the workspace folder is trusted for Claude Code, as Claude Code records it', trust)) return;

    // HA2. Release notes and its lead, Autostop lead, each with a turn of the stand-in in the host.
    const notes = await fresh(w, 'Show me the three calls.');
    const lead = notes.f ? await fresh(w, 'Reply when you are told something.') : null;
    if (!check(!!notes.f && !!lead && !!lead.f, 'host-autostop: two Claude Code conversations open in tabs of their own and each plays the stand-in\'s turn',
      { notes: notes.f ? notes.id : notes, lead: lead && (lead.f ? lead.id : lead) })) {
      if (t.out) await w.page.screenshot({ path: path.join(t.out, 'host-autostop-failed.png') }).catch(() => {});
      return;
    }
    const C = notes.id, L = lead.id;
    await w.ext('return api.test.rename(arg.id, arg.title);', { id: C, title: 'Release notes' }).catch(() => {});
    await w.ext('return api.test.rename(arg.id, arg.title);', { id: L, title: 'Autostop lead' }).catch(() => {});
    /* A Claude Code conversation's key in the supervisors' table is its session id (src/supervisors/keys.js). */
    const cKey = C.toLowerCase(), lKey = L.toLowerCase();
    const tableFile = path.join(supervisors, 'stewards.json');
    fs.mkdirSync(supervisors, { recursive: true });
    fs.writeFileSync(`${tableFile}.tmp`, JSON.stringify({ version: 5,
      stewards: { [lKey]: { manages: [cKey], at: Date.now(), title: 'Autostop lead', names: { [cKey]: 'Release notes' }, paths: {} } },
      leads: { [cKey]: { lead: lKey, term: 1, at: Date.now(), why: 'first' } }, tickets: {} }));
    fs.renameSync(`${tableFile}.tmp`, tableFile);
    const led = await until(async () => {
      const got = await w.call(`${CORE} return ap.stewardsOf(${JSON.stringify(SOURCE)}, arg);`, C).catch(() => null);
      return Array.isArray(got) && got.some((x) => x.sessionId === L && x.lead === true) ? got : null;
    }, 20000);
    check(!!led, 'host-autostop: the supervisors\' table makes Autostop lead the lead of Release notes', led);
    const own = await until(() => { const p = programsOf(C).filter(alive); return p.length === 1 ? p[0] : null; }, 10000);
    if (!check(!!own, 'host-autostop: the window\'s channel started one stand-in program for Release notes, which runs', { programs: programsOf(C), log: lines(log).slice(-6) })) return;

    // HA3. A terminal's claude on the same conversation, named by its session record.
    term = cp.spawn('script', ['-qfec', `${q(process.execPath)} ${q(STAND_IN)} --resume ${C} --input-format stream-json --output-format stream-json --verbose`, '/dev/null'],
      { cwd: folder, env: { ...env, CLAUDE_STAND_IN_LOG: termLog }, stdio: ['pipe', 'ignore', 'ignore'] });
    const other = await until(() => { const l = lines(termLog).find((x) => Array.isArray(x.args) && x.args.includes('--resume')); return l && alive(l.pid) ? l.pid : null; }, 15000);
    if (!check(!!other, 'host-autostop: a terminal runs the stand-in with --resume on Release notes', { log: lines(termLog) })) return;
    const tty = (() => { try { return fs.readlinkSync(`/proc/${other}/fd/0`); } catch (_) { return ''; } })();
    fs.mkdirSync(sessionsDir, { recursive: true });
    fs.writeFileSync(path.join(sessionsDir, `${other}.json`), JSON.stringify({ pid: other, sessionId: C, cwd: folder, startedAt: Date.now(), kind: 'interactive', entrypoint: 'cli',
      status: 'idle', statusUpdatedAt: Date.now(), procStart: startOf(other), pidDomain: pidDomain(), version: VERSION }));
    const both = await until(async () => {
      const r = await rowOf(w, C);
      const procs = (r && r.procs) || [];
      return procs.length === 2 && procs.every((p) => p.idle === true) ? r : null;
    }, 90000, 1000);
    const seen = both || await rowOf(w, C);
    const mine = ((seen && seen.procs) || []).find((p) => p.pid === own) || null, theirs = ((seen && seen.procs) || []).find((p) => p.pid === other) || null;
    if (!check(!!both && !!mine && mine.kind === 'here' && Number(mine.host) > 0 && !!theirs && theirs.kind !== 'here',
      'host-autostop: Release notes is run by two processes, the window\'s in Agent Tower and the terminal\'s, and both are idle', { tty, row: seen && { processes: seen.processes, procs: seen.procs } })) return;

    // HA4. VS Code quits, as when the user closes its window; the host stays and stops the window's process.
    const hosts = hostProcesses(base);
    const quitAt = Date.now();
    await w.call('setTimeout(() => vscode.commands.executeCommand("workbench.action.quit"), 200); return true;').catch(() => {});
    const quit = await until(() => (w.proc.exitCode !== null || w.proc.signalCode !== null ? true : null), 60000, 500);
    try { await w.browser.close(); } catch (_) { /* gone */ }
    w = null;
    check(!!quit && hosts.length === 1 && hostProcesses(base).some((h) => h.pid === hosts[0].pid), 'host-autostop: VS Code quits, and the conversation host goes on', { hosts, after: hostProcesses(base) });
    const stopLine = `supervisors: the old process ${own} of ${cKey} was stopped`;
    /* The host logs the stop once the program has ended. */
    const stopped = await until(() => (!alive(own) && read(path.join(d.run, 'host.log')).includes(stopLine) ? Date.now() : null), 150000, 1000);
    const hostLog = read(path.join(d.run, 'host.log'));
    if (stopped) console.log(`  note  host-autostop: the host stopped it ${Math.round((stopped - quitAt) / 1000)} s after VS Code quit (the idle time here is 15 s)`);
    const claims = (() => { try { return fs.readdirSync(path.join(supervisors, 'process-stops')); } catch (_) { return []; } })();
    check(!!stopped && hostLog.includes(stopLine) && hostLog.includes(`claude (pid ${own}): the engine stops it: ${SUPERVISORS_STOP}`) && !NO_WINDOW_STOP.test(hostLog.split('\n').filter((l) => l.includes(`pid ${own}`)).join('\n')),
      'host-autostop: the host stops the window\'s process of Release notes as an old one whose window is gone, and its log says so, not as one no window showed for five minutes',
      { seconds: stopped ? Math.round((stopped - quitAt) / 1000) : null, claims, log: hostLog.split('\n').filter((l) => /supervisors|stops it|pid /.test(l)).slice(-12) });
    check(alive(other) && claims.length === 1 && hostLog.split('\n').filter((l) => /^.*supervisors: the old process \d+ of .* was stopped$/.test(l)).length === 1,
      'host-autostop: the terminal\'s process goes on, and only that one process was stopped, claimed once', { terminal: alive(other), claims });
    /* The lead's stand-in reads the notice as a message. */
    const told = await until(() => {
      const got = lines(log).filter((l) => typeof l.received === 'string' && AUTO.test(l.received));
      return got.length ? got : null;
    }, 30000, 500);
    check(!!told && told.length === 1 && Number(AUTO.exec(told[0].received)[1]) === own && told[0].received.includes(`(${cKey})`) && programsOf(L).includes(told[0].pid),
      'host-autostop: Autostop lead is told once that Agent Tower stopped that process, as it was idle and its window was gone', told);

    // HA5. The window opens again: the lead's page has the notice, and the Supervisor panel no longer says two processes.
    w = await t.open();
    await w.call(`return vscode.commands.executeCommand("agentTower.openConversation", { sourceId: ${JSON.stringify(SOURCE)}, sessionId: arg, title: "Autostop lead" });`, L).catch(() => {});
    const lf = await frameWith(w.page, '#input', 30000, L);
    /* The page draws Agent Tower's notice to a supervisor with Agent Tower's mark and one line of what happened
       (details.tower-notice, chat.js paintTowerNotice), and once it is opened its whole text replaces that line; the other rows are
       looked through too, so that a notice drawn some other way is still found, and fails the check as not Agent
       Tower's. */
    const notice = lf ? await until(() => lf.evaluate((pid) => {
      const ROW = '#log details.tower-notice, #log .sys-line, #log .notice, #log .msg';
      const rows = [...document.querySelectorAll(ROW)].filter((e) => !(e.parentElement && e.parentElement.closest(ROW)));
      const said = (e) => `${e.textContent} ${e.getAttribute('title') || ''}`.replace(/\s+/g, ' ');
      const hits = rows.filter((e) => said(e).includes(`stopped its process pid ${pid}`));
      const log = document.getElementById('log');
      return hits.length ? { count: hits.length, gone: said(hits[0]).includes('in an extension host whose window is gone'), text: said(hits[0]).trim().slice(0, 600),
        classes: hits[0].className, tower: hits[0].matches('details.tower-notice'), button: /from the Stop the old process button/.test(log ? log.textContent : '') } : null;
    }, own), 30000, 500) : null;
    check(!!notice && notice.count === 1 && notice.tower && notice.gone && !notice.button,
      'host-autostop: Autostop lead\'s page shows the notice that its conversation\'s old process, in an extension host whose window is gone, was stopped, once, and none that the button stopped it', notice);
    if (lf) await lf.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; }).catch(() => {});
    await w.page.mouse.move(2, 450);
    await shot('ha1-lead-notice', { on: w.page, part: EDITOR, features: ['host autostop'],
      expect: `Autostop lead's chat tab, a Claude Code conversation: its first message "Reply when you are told something." and the stand-in's turn, then Agent Tower's notice: its mark at the left, and the name Agent Tower and the time over one grey line "\"Release notes\" Agent Tower stopped its process pid ${own}" with a chevron at its end, followed by the stand-in's turn for it. Only one such notice; none says "from the Stop the old process button".` });

    await w.call('await vscode.commands.executeCommand("agentTower.supervisor.focus"); return true;').catch(() => {});
    const rowSel = `input[data-key=${JSON.stringify(cKey)}]`;
    const panel = await frameWith(w.page, rowSel, 30000);
    const row = panel ? await until(() => panel.evaluate((sel) => {
      const box = document.querySelector(sel);
      const li = box && box.closest('li');
      return li ? { text: li.textContent.replace(/\s+/g, ' ').trim(), twice: !!li.querySelector('.twice'), stop: !!li.querySelector('.stop-old'), ticked: box.checked } : null;
    }, rowSel), 20000) : null;
    check(!!row && row.ticked && !row.twice && !row.stop && !/processes/.test(row.text),
      'host-autostop: with Autostop lead in front, the Supervisor panel lists Release notes as one it manages, with no "2 processes" and no Stop the old process button', row);
    await shot('ha2-supervisor-row', { on: w.page, features: ['host autostop'],
      expect: 'The window opened again, with Autostop lead\'s tab in front and the Supervisor panel open below it: a row for Release notes, ticked as a conversation Autostop lead manages, with its state and when it was last active. The row says nothing of processes: no "2 processes" and no Stop the old process button.' });
  } finally {
    if (w) await w.close().catch(() => {});
    if (term && term.exitCode === null) { try { term.kill('SIGTERM'); } catch (_) { /* gone */ } }
    await askHost('stop', { d }).catch(() => null);
    await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
    await sleep(300);
  }
}

module.exports = { run };
