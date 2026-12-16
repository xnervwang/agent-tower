// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A window that reloads with a Claude Code conversation's tab behind another, on Linux. VS Code puts the tab back but
 * builds its page only once the tab is shown, so no page of the conversation attaches to the conversation host, and the
 * host's own process of it goes on naming the extension host of the window before the reload. That window has not gone:
 * the window that came back has the tab, so the process is no old one whose window is gone (src/supervisors/process-stop.js
 * windowless), and the stop by itself of lib/host-autostop.js leaves it.
 *
 * A window of its own, with agentTower.chat.runInBackground on, runs two Claude Code conversations in the conversation
 * host on the stand-in claude program (helper/claude-stand-in.js): "Release notes", and "Reload lead", which the
 * supervisors' table makes its lead and which is opened last, so that its tab is in front. A terminal (script(1) gives
 * one) runs the stand-in with --resume on Release notes, named by a session record. Once both processes are idle the
 * window reloads, and Release notes' tab is not clicked. Once the host lists its process as idle again, which takes the
 * idle time after the reload (AGENT_TOWER_CHAT_TEST_PROC_IDLE_MS shortens it), and for WATCH_MS after, the host's passes
 * stop nothing: the process runs, the lead is told nothing, and the Supervisor panel's row still says two processes.
 * Then the tab is clicked: its page is built, attaches to the same program, shows the conversation so far, and a message
 * sent from it is answered by that program. The window, its home and its processes are this step's own; its host is
 * stopped at the end.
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
const STOPPED = /Agent Tower stopped its process pid (\d+)/;
/* What the engine logs as it stops its program for the supervisors (src/engines/claude/process-stop.js). */
const SUPERVISORS_STOP = 'another process also runs this conversation, and the supervisors stop this one';
/* How long the host's passes, every 3 s (src/agent-host/host-supervisors.js PASS_MS), are watched once the process is
   idle: each of them would have stopped it before the fix. */
const WATCH_MS = 30000;
const FIRST = 'Show me the three calls.';
const AFTER = 'Once more, after the reload.';

/* Whether process `pid` runs, not counting one that has ended and waits to be reaped. */
const alive = (pid) => { try { const s = fs.readFileSync(`/proc/${pid}/stat`, 'latin1'); return s.slice(s.lastIndexOf(')') + 2)[0] !== 'Z'; } catch (_) { return false; } };
const lines = (file) => { try { return fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };
const read = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch (_) { return ''; } };
const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

/* t: { check, shot, until, sleep, frameWith, open, home, folder, env, log, termLog, out }: open() a window of this step's
   own on home `home` with environment `env`, as lib/window.js open() returns it with ext() for the chat's handle and
   reload(); `log` and `termLog` the stand-in's logs of the window's channel and of the terminal; `out` the run's results
   folder, which gets a picture of this step's window when its conversations do not start. */
async function run(t) {
  const { check, shot, until, sleep, frameWith, home, folder, env, log, termLog } = t;
  if (process.platform !== 'linux') { console.log('  note  host-autostop-reload runs on Linux: the terminal is script(1), and the session record\'s start is read from /proc'); return; }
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
    .map((x) => ({ id: x.input.uri.path.split("/")[1], label: x.label, active: x.isActive }));`);
  const stateOf = (f) => f.evaluate(() => {
    const log = document.getElementById('log'), input = document.getElementById('input');
    return { status: document.body.dataset.status || '', input: input ? input.value : null, log: log ? log.textContent.replace(/\s+/g, ' ').trim().slice(-400) : null };
  }).catch((e) => ({ error: String((e && e.message) || e).slice(0, 200) }));
  /* Sends `words` from page `f` and waits for the stand-in's turn to end there, its closing words then shown `n` times. */
  const say = async (f, words, n) => {
    await f.fill('#input', words);
    await f.press('#input', 'Enter');
    const went = !!await until(() => f.evaluate((x) => (!document.getElementById('input').value.includes(x) ? true : null), words).catch(() => null), 10000, 200);
    const ended = await until(() => f.evaluate(({ closing, n: times }) => (document.body.dataset.status === 'idle'
      && document.getElementById('log').textContent.split(closing).length - 1 >= times) || null, { closing: TURN.closing, n }), 60000, 500);
    return { went, ended: !!ended };
  };
  /* A new Claude Code conversation in window `b` that has played the stand-in's turn: { id, f }, or { why, ... }. */
  const fresh = async (b, words) => {
    const known = ((await tabs(b)) || []).map((x) => x.id);
    await b.call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");').catch(() => {});
    const id = await until(async () => { const x = ((await tabs(b)) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
    if (!id) return { why: 'no new tab', tabs: await tabs(b) };
    const f = await until(() => pageOf(b, id), 30000);
    if (!f) return { why: 'no chat page', id };
    const r = await say(f, words, 1);
    return r.ended ? { id, f } : { why: r.went ? 'the turn did not end' : 'the box did not let the words go', id, page: await stateOf(f) };
  };
  const rowOf = async (b, id) => ((await b.ext('return api.test.sessions();').catch(() => null)) || []).find((r) => r.id === id) || null;
  /* How many pages of conversation `id` are attached to the host (host.js conversations); -1 when the host does not
     have it open. */
  const attached = async (id) => {
    const got = await askHost('conversations', { d }).catch(() => null);
    const rec = (Array.isArray(got) ? got : []).find((x) => x.key === `claude:${id}`);
    return rec ? Number(rec.attached) || 0 : -1;
  };
  /* The windows' entries beside the supervisors' table (src/supervisors/window.js), as { pid, sessions }. */
  const entries = () => { try { return fs.readdirSync(path.join(supervisors, 'windows')).filter((n) => n.endsWith('.json')).map((n) => JSON.parse(read(path.join(supervisors, 'windows', n)))); } catch (_) { return []; } };
  const stopLines = () => read(path.join(d.run, 'host.log')).split('\n').filter((l) => /supervisors: the old process \d+ of .* was stopped/.test(l));
  const claims = () => { try { return fs.readdirSync(path.join(supervisors, 'process-stops')); } catch (_) { return []; } };
  try {
    // HR1. A window of its own, its conversations in the host.
    w = await t.open();
    check(await w.ext('return api.test.usesHost();') === true, 'host-autostop-reload: a window with agentTower.chat.runInBackground on runs its conversations in the conversation host');
    const trust = await w.call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      const t = require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg);
      return { trusted: t.trusted };`, folder);
    if (!check(!!trust && trust.trusted, 'host-autostop-reload: the workspace folder is trusted for Claude Code, as Claude Code records it', trust)) return;

    // HR2. Release notes and then its lead, each with a turn of the stand-in in the host; the lead's tab is in front.
    const notes = await fresh(w, FIRST);
    const lead = notes.f ? await fresh(w, 'Reply when you are told something.') : null;
    if (!check(!!notes.f && !!lead && !!lead.f, 'host-autostop-reload: two Claude Code conversations open in tabs of their own and each plays the stand-in\'s turn',
      { notes: notes.f ? notes.id : notes, lead: lead && (lead.f ? lead.id : lead) })) {
      if (t.out) await w.page.screenshot({ path: path.join(t.out, 'host-autostop-reload-failed.png') }).catch(() => {});
      return;
    }
    const C = notes.id, L = lead.id;
    await w.ext('return api.test.rename(arg.id, arg.title);', { id: C, title: 'Release notes' }).catch(() => {});
    await w.ext('return api.test.rename(arg.id, arg.title);', { id: L, title: 'Reload lead' }).catch(() => {});
    /* A Claude Code conversation's key in the supervisors' table is its session id (src/supervisors/keys.js). */
    const cKey = C.toLowerCase(), lKey = L.toLowerCase();
    const tableFile = path.join(supervisors, 'stewards.json');
    fs.mkdirSync(supervisors, { recursive: true });
    fs.writeFileSync(`${tableFile}.tmp`, JSON.stringify({ version: 5,
      stewards: { [lKey]: { manages: [cKey], at: Date.now(), title: 'Reload lead', names: { [cKey]: 'Release notes' }, paths: {} } },
      leads: { [cKey]: { lead: lKey, term: 1, at: Date.now(), why: 'first' } }, tickets: {} }));
    fs.renameSync(`${tableFile}.tmp`, tableFile);
    const led = await until(async () => {
      const got = await w.call(`${CORE} return ap.stewardsOf(${JSON.stringify(SOURCE)}, arg);`, C).catch(() => null);
      return Array.isArray(got) && got.some((x) => x.sessionId === L && x.lead === true) ? got : null;
    }, 20000);
    check(!!led, 'host-autostop-reload: the supervisors\' table makes Reload lead the lead of Release notes', led);
    const own = await until(() => { const p = programsOf(C).filter(alive); return p.length === 1 ? p[0] : null; }, 10000);
    if (!check(!!own, 'host-autostop-reload: the window\'s channel started one stand-in program for Release notes, which runs', { programs: programsOf(C) })) return;

    // HR3. A terminal's claude on the same conversation, named by its session record; both processes idle.
    term = cp.spawn('script', ['-qfec', `${q(process.execPath)} ${q(STAND_IN)} --resume ${C} --input-format stream-json --output-format stream-json --verbose`, '/dev/null'],
      { cwd: folder, env: { ...env, CLAUDE_STAND_IN_LOG: termLog }, stdio: ['pipe', 'ignore', 'ignore'] });
    const other = await until(() => { const l = lines(termLog).find((x) => Array.isArray(x.args) && x.args.includes('--resume')); return l && alive(l.pid) ? l.pid : null; }, 15000);
    if (!check(!!other, 'host-autostop-reload: a terminal runs the stand-in with --resume on Release notes', { log: lines(termLog) })) return;
    fs.mkdirSync(sessionsDir, { recursive: true });
    fs.writeFileSync(path.join(sessionsDir, `${other}.json`), JSON.stringify({ pid: other, sessionId: C, cwd: folder, startedAt: Date.now(), kind: 'interactive', entrypoint: 'cli',
      status: 'idle', statusUpdatedAt: Date.now(), procStart: startOf(other), pidDomain: pidDomain(), version: VERSION }));
    const bothIdle = async () => {
      const r = await rowOf(w, C);
      const procs = (r && r.procs) || [];
      return procs.length === 2 && procs.every((p) => p.idle === true) ? r : null;
    };
    const both = await until(bothIdle, 90000, 1000);
    const seen = both || await rowOf(w, C);
    const mine = ((seen && seen.procs) || []).find((p) => p.pid === own) || null;
    if (!check(!!both && !!mine && mine.kind === 'here' && Number(mine.host) > 0,
      'host-autostop-reload: Release notes is run by two processes, the window\'s in Agent Tower and the terminal\'s, and both are idle', { row: seen && { processes: seen.processes, procs: seen.procs } })) return;
    const before = Number(mine.host);

    // HR4. The window reloads with Release notes' tab behind Reload lead's; the tab is not clicked.
    const hostsBefore = hostProcesses(base);
    await w.reload();
    await until(() => w.ext('return !!(api && api.test);').catch(() => false), 60000);
    const lf = await frameWith(w.page, '#input', 30000, L);
    const after = (await tabs(w)) || [];
    const cTab = after.find((x) => x.id === C) || null, lTab = after.find((x) => x.id === L) || null;
    const unbuilt = !(await pageOf(w, C));
    const hostsAfter = hostProcesses(base);
    check(!!lf && !!cTab && !cTab.active && !!lTab && lTab.active && unbuilt && hostsBefore.length === 1 && hostsAfter.some((h) => h.pid === hostsBefore[0].pid) && alive(own),
      'host-autostop-reload: after the reload Reload lead\'s page is back in front, Release notes\' tab is back behind it with no page built, and the same conversation host still runs its program',
      { tabs: after, unbuilt, hostsBefore, hostsAfter, own: alive(own) });
    const listing = await until(() => { const e = entries().find((x) => Number(x.pid) !== before && Array.isArray(x.sessions) && x.sessions.includes(cKey)); return e || null; }, 30000, 500);
    check(!!listing && await attached(C) === 0, 'host-autostop-reload: the window that came back lists Release notes beside the supervisors\' table though no page of it is attached',
      { entries: entries().map((e) => ({ pid: e.pid, sessions: e.sessions })), attached: await attached(C) });

    // HR5. The host lists the process as idle again, naming the extension host from before the reload; its passes stop nothing.
    const idleAgain = await until(async () => { const r = await bothIdle(); const p = r && r.procs.find((x) => x.pid === own); return p ? p : null; }, 120000, 1000);
    check(!!idleAgain && Number(idleAgain.host) === before, 'host-autostop-reload: once the idle time has passed since the reload, the host lists Release notes\' own process as idle, still naming the extension host from before the reload',
      { proc: idleAgain, before });
    const watchFrom = Date.now();
    const broke = await until(() => (!alive(own) || stopLines().length || claims().length || lines(log).some((l) => typeof l.received === 'string' && STOPPED.test(l.received)) ? true : null), WATCH_MS, 1000);
    const hostLog = read(path.join(d.run, 'host.log'));
    check(!broke && alive(own) && alive(other) && !stopLines().length && !claims().length && !hostLog.includes(`claude (pid ${own}): the engine stops it: ${SUPERVISORS_STOP}`),
      `host-autostop-reload: for ${WATCH_MS / 1000} s after that, the host does not stop Release notes' program as an old one whose window is gone, nor claim it; the terminal's goes on`,
      { seconds: Math.round((Date.now() - watchFrom) / 1000), own: alive(own), other: alive(other), stops: stopLines(), claims: claims(), log: hostLog.split('\n').filter((l) => /supervisors|stops it/.test(l)).slice(-8) });
    const told = lines(log).filter((l) => typeof l.received === 'string' && STOPPED.test(l.received));
    const noticed = lf ? await lf.evaluate(() => /stopped its process pid/.test(document.getElementById('log').textContent)).catch(() => null) : null;
    check(!told.length && noticed === false, 'host-autostop-reload: Reload lead is told nothing, and its page shows no notice that a process was stopped', { told, noticed });

    await w.call('await vscode.commands.executeCommand("agentTower.supervisor.focus"); return true;').catch(() => {});
    const rowSel = `input[data-key=${JSON.stringify(cKey)}]`;
    const panel = await frameWith(w.page, rowSel, 30000);
    const row = panel ? await until(() => panel.evaluate((sel) => {
      const box = document.querySelector(sel);
      const li = box && box.closest('li');
      return li && li.querySelector('.twice') ? { text: li.textContent.replace(/\s+/g, ' ').trim(), twice: true, stop: !!li.querySelector('.stop-old'), ticked: box.checked } : null;
    }, rowSel), 20000) : null;
    check(!!row && row.ticked && row.twice && row.stop && /2 processes/.test(row.text),
      'host-autostop-reload: the Supervisor panel still lists Release notes as run by two processes, with its Stop the old process button', row);
    await w.page.mouse.move(2, 450);
    await shot('har1-restored-tab-kept', { on: w.page, features: ['host autostop reload'],
      expect: `The window after Developer: Reload Window, more than ${WATCH_MS / 1000} s after Release notes' process was idle again. Reload lead's tab is in front, with its first message "Reply when you are told something." and the stand-in's turn, and nothing after it: no message from Agent Tower saying it stopped a process. Release notes' tab is in the tab strip behind it, not clicked. The Supervisor panel below lists Release notes, ticked, with "2 processes" and a Stop the old process button: its program in Agent Tower and the terminal's both still run. Nothing anywhere says "its window was gone".` });

    // HR6. The tab is clicked: its page is built, attaches to the same program, and answers there.
    const tab = w.page.locator('.tabs-container .tab', { has: w.page.locator('.label-name', { hasText: 'Release notes' }) }).first();
    await tab.click();
    const cf = await until(() => pageOf(w, C), 30000);
    const on = cf ? await until(async () => (await attached(C)) > 0, 20000, 250) : false;
    const history = cf ? await until(() => cf.evaluate((x) => (document.getElementById('log').textContent.includes(x) ? true : null), FIRST).catch(() => null), 20000, 250) : null;
    if (!check(!!cf && !!on && !!history, 'host-autostop-reload: a click on Release notes\' tab builds its page, which attaches to the host and shows the conversation so far',
      { page: !!cf, attached: await attached(C), state: cf ? await stateOf(cf) : null })) return;
    const r = await say(cf, AFTER, 2);
    const got = lines(log).filter((l) => typeof l.received === 'string' && l.received.includes(AFTER));
    check(r.ended && got.length === 1 && got[0].pid === own && alive(own) && programsOf(C).filter(alive).length === 1 && !stopLines().length,
      'host-autostop-reload: a message sent from it goes to the program that ran all along, which answers it; no other program was started for it', { r, got, own, programs: programsOf(C), page: await stateOf(cf) });
    await cf.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; }).catch(() => {});
    await w.page.mouse.move(2, 450);
    await shot('har2-clicked-tab', { on: w.page, part: EDITOR, features: ['host autostop reload'],
      expect: `Release notes' chat tab in front, clicked after the reload: its first message "${FIRST}" and the stand-in's turn that ends "${TURN.closing}", then the message "${AFTER}" and a second such turn, answered. No error line, nothing saying the conversation is open in a terminal or that a process was stopped.` });
  } finally {
    if (w) await w.close().catch(() => {});
    if (term && term.exitCode === null) { try { term.kill('SIGTERM'); } catch (_) { /* gone */ } }
    await askHost('stop', { d }).catch(() => null);
    await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
    await sleep(300);
  }
}

module.exports = { run };
