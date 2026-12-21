// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code conversations with work going as the conversation host is killed, for test/vscode/chat/run.js (step
 * claude-crash-resume) on the stand-in claude program (helper/claude-stand-in.js), as the crash pass of
 * host-handover-codex.js does it for Codex. A window of its own, with agentTower.chat.runInBackground on, runs four
 * Claude Code conversations in its host: one runs a command that has not ended, one waits for a permission, one is idle
 * (stand-in-turns/host-mix.js), and one has a turn whose model writes numbered lines a moment apart
 * (stand-in-turns/claude-crash-resume.js). Once that page shows KILL_AT of the lines, the step kills the host process
 * outright (SIGKILL), so that it hands nothing over and writes no last checkpoint, and the window starts the next host.
 * That host takes each program on from the checkpoint its conversation kept while it ran
 * (src/engines/claude/conversation.js), cuts its journal of the conversation at that checkpoint's mark, and has the
 * conversation tell again what the program said after it. Each program is the same process throughout, as the
 * stand-in's log names them, and the next host's log names each one taken on from a host that stopped without handing
 * over. The lines' turn ends there with each line on its page once, in order; the command is released and its turn
 * ends with its reply once; the permission still waits there, is answered, and its turn ends with its reply once; the
 * idle conversation answers its next message through the same program.
 *
 * It takes the picture cr1-after-crash of the lines' page once its turn has ended. The step prints a timeline of what it
 * did and what the host logged, and copies the host's log and the stand-in's log into the run's folder.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { hostProcesses, stopHostFirstOnWindows } = require('./agent-host');
const { hostLines } = require('./host-handover');
const { pointerAway } = require('./pointer-away');
const { HOLD, ASK } = require('../helper/stand-in-turns/host-mix');
const { LINES, lineOf } = require('../helper/stand-in-turns/claude-crash-resume');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const EDITOR = '#workbench\\.parts\\.editor';
const TRANSCRIPT = { CLAUDE_STAND_IN_TRANSCRIPT: '1' };
const ALLOW = '#log .permission:not(.settled) button[data-decision="allowOnce"]';
const WRITE = '[turn:claude-crash-resume] Write the lines.';
/* The idle conversation's message after the host is killed, and the word its reply is: the message has the word too, so
   the page has it once more than the replies (IDLE.word's count less IDLE.say's). */
const IDLE = Object.freeze({ say: 'Say the single word idleafter', word: 'idleafter' });
/* How many of the lines the page shows when the host is killed, and how long the next host may take to start. */
const KILL_AT = 8;
const HOST_MS = 90000;

/* t: { check, shot, until, sleep, frameWith, second, root, folder, home, out } */
async function run(t) {
  const { check, until, sleep } = t;
  const label = 'claude-crash-resume';
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const base = path.join(t.home, '.agent-tower');
  const d = dirs(base);
  const hostLog = path.join(d.run, 'host.log');
  /* No host of an earlier step on this home. */
  await askHost('stop', { d }).catch(() => null);
  await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
  let logFrom = 0;
  try { logFrom = fs.statSync(hostLog).size; } catch (_) { logFrom = 0; }
  const marks = [];
  const mark = (what) => { marks.push({ at: Date.now(), what }); };
  const name = 'cr';
  const held = path.join(t.root, `${name}-hold`);
  const standInLog = path.join(t.root, `t3-replies-${name}-stand-in.jsonl`);
  const w = await t.second({ 'agentTower.chat.runInBackground': true }, name);
  const tOf = { page: w.page, call: w.call, check, until, folder: t.folder, root: t.root };
  /* The page of conversation `id`, its tab brought to the front first. */
  const pageOf = async (id, ms = 20000) => {
    await w.call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg);
      if (t) await vscode.commands.executeCommand("vscode.openWith", t.input.uri, "agentTower.chat.chat", { viewColumn: t.group.viewColumn, preview: false }); return !!t;`, id).catch(() => {});
    return t.frameWith(w.page, '#input', ms, id);
  };
  /* The page of `id` in front: its status, how many times each of `words` is in it and where the first of each is, and
     whether a permission waits on it. The log's rows out of sight are drawn while the page is read, as
     host-handover-codex.js reads them. */
  const look = async (id, words = []) => {
    const f = id ? await pageOf(id) : null;
    return f ? f.evaluate((ws) => {
      const log = document.getElementById('log');
      const kept = log ? [...log.children].map((r) => [r, r.style.contentVisibility]) : [];
      for (const [r] of kept) r.style.contentVisibility = 'visible';
      const text = log ? log.innerText : '';
      for (const [r, v] of kept) r.style.contentVisibility = v;
      return { status: document.body.dataset.status || '', counts: ws.map((x) => text.split(x).length - 1), at: ws.map((x) => text.indexOf(x)),
        asking: !!document.querySelector('#log .permission:not(.settled)') };
    }, words).catch(() => null) : null;
  };
  const once = async (id, words, ms = 60000) => until(async () => { const s = await look(id, words); return s && s.status === 'idle' && s.counts.every((n) => n >= 1) ? s : null; }, ms, 300);
  /* The stand-in processes started for conversation `id` (with --input-format: a probe such as claude --version has
     none), by process id. */
  const programsOf = (id) => {
    let lines = [];
    try { lines = fs.readFileSync(standInLog, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { lines = []; }
    return [...new Set(lines.filter((l) => Array.isArray(l.args) && l.args.includes('--input-format') && l.args.includes(id)).map((l) => l.pid))];
  };
  const hostLogLines = () => hostLines(hostLog, logFrom);
  const opened = [];
  try {
    check(await w.ext('return api.test.usesHost();') === true, `${label}: the window runs its conversations in the conversation host`);
    // CR1. The work going: a command that has not ended, a permission waiting, an idle conversation, and a turn
    //      writing its lines.
    const busy = await common.open(tOf, name, TRANSCRIPT);
    if (busy) { opened.push(busy); await busy.send(`[turn:host-mix] hold ${held}`); }
    const running = !!busy && !!(await until(() => busy.f.evaluate(() => /Running a long command/.test(document.getElementById('log').textContent) || null).catch(() => null), 30000));
    const ask = await common.open(tOf, name, TRANSCRIPT);
    if (ask) { opened.push(ask); await ask.send('[turn:host-mix] ask'); }
    const asking = !!ask && !!(await until(() => ask.f.$(ALLOW), 30000));
    const idle = await common.open(tOf, name, TRANSCRIPT);
    if (idle) { opened.push(idle); await idle.send('Say the single word idlebefore'); }
    const quiet = !!idle && !!(await idle.ended('idlebefore'));
    const lines = await common.open(tOf, name, TRANSCRIPT);
    const words = Array.from({ length: LINES.count }, (_, i) => lineOf(i + 1));
    if (lines) { opened.push(lines); await lines.send(WRITE); }
    const writing = !!lines && !!(await until(() => lines.f.evaluate((ws) => {
      const text = document.getElementById('log').textContent;
      return ws.every((x) => text.includes(x)) || null;
    }, words.slice(0, KILL_AT)).catch(() => null), 60000, 50));
    const before = hostProcesses(base);
    const hostPid = before.length === 1 ? before[0].pid : 0;
    check(running && asking && quiet && writing && !!hostPid,
      `${label}: in the host a Claude Code conversation runs a command, another waits for a permission, a third is idle, and a fourth's turn has written ${KILL_AT} of its lines`,
      { running, asking, quiet, writing, hosts: before });
    if (!running || !asking || !quiet || !writing || !hostPid) return null;
    const programs = new Map(opened.map((c) => [c.id, programsOf(c.id)]));
    check([...programs.values()].every((p) => p.length === 1), `${label}: one stand-in process runs each conversation`, Object.fromEntries(programs));

    // CR2. The host is killed outright, and the window starts the next one, which takes each program on.
    mark(`the work goes on in host ${hostPid}; killing it`);
    try { process.kill(hostPid, 'SIGKILL'); } catch (e) { check(false, `${label}: the host process can be killed`, e.message); return null; }
    const next = await until(async () => {
      const now = hostProcesses(base);
      if (now.length === 1 && now[0].pid !== hostPid) return now;
      /* A request through the host starts the next one once none answers (src/agent-host/client.js). */
      await w.ext('return api.test.sessions();').catch(() => null);
      return null;
    }, HOST_MS, 500);
    const nextPid = next ? next[0].pid : 0;
    mark(`the next host is ${nextPid || 'not there'}`);
    check(!!next, `${label}: the window starts the next host`, { before, now: hostProcesses(base) });
    const tookOn = (id) => hostLogLines().some((l) => l.pid === nextPid && l.text.includes(`left running ${id} as it stopped without handing over, goes on here with its conversation`));
    const allOn = await until(() => opened.every((c) => tookOn(c.id)) || null, HOST_MS);
    check(!!allOn, `${label}: the next host takes each program on from a host that stopped without handing over`,
      { missing: opened.filter((c) => !tookOn(c.id)).map((c) => c.id), said: hostLogLines().filter((l) => /goes on here with its conversation|is not taken on here/.test(l.text)).map((l) => l.text) });

    // CR3. The work goes on there, each turn ending with its reply, once, and nothing on a page twice.
    const ended = await until(async () => { const s = await look(lines.id, [LINES.done]); return s && s.status === 'idle' && s.counts[0] >= 1 ? s : null; }, 90000, 300);
    const shown = await look(lines.id, [...words, LINES.done]);
    const each = !!shown && shown.counts.every((n) => n === 1);
    const inOrder = !!shown && shown.at.slice(0, LINES.count).every((x, i, a) => x >= 0 && (i === 0 || x > a[i - 1]));
    check(!!ended && each && inOrder, `${label}: the lines' turn ends under the next host, its page showing each line once, in order, with none missing, and its last words once`,
      shown ? { counts: shown.counts, inOrder } : null);
    fs.writeFileSync(held, 'go');
    const heldDone = await once(busy.id, [HOLD.done]);
    const stillAsks = await look(ask.id);
    const fa = await pageOf(ask.id);
    const allow = fa ? await until(() => fa.$(ALLOW), 15000) : null;
    if (allow) await allow.click().catch(() => {});
    const allowed = await once(ask.id, [ASK.allowed]);
    const fi = await pageOf(idle.id);
    if (fi) { await fi.fill('#input', IDLE.say).catch(() => {}); await fi.press('#input', 'Enter').catch(() => {}); }
    const after = await until(async () => { const s = await look(idle.id, [IDLE.say, IDLE.word]); return s && s.status === 'idle' && s.counts[1] > s.counts[0] ? s : null; }, 60000, 300);
    await sleep(1500);
    const idleNow = (await look(idle.id, [IDLE.say, IDLE.word])) || { counts: [] };
    const counts = { held: ((await look(busy.id, [HOLD.done])) || { counts: [] }).counts[0], allowed: ((await look(ask.id, [ASK.allowed])) || { counts: [] }).counts[0],
      idleSaid: idleNow.counts[0], idle: idleNow.counts[1] - idleNow.counts[0] };
    mark(`replies ${JSON.stringify(counts)}`);
    check(!!heldDone && counts.held === 1, `${label}: the command released, its turn ends with its reply, once`, counts);
    check(!!stillAsks && stillAsks.asking && !!allow && !!allowed && counts.allowed === 1, `${label}: the permission still waits under the next host, and answered there, its turn ends with its reply, once`,
      { stillAsks, allow: !!allow, counts });
    check(!!after && counts.idleSaid === 1 && counts.idle === 1, `${label}: the idle conversation answers its next message, the message and its reply each once on its page`, counts);
    const now = new Map(opened.map((c) => [c.id, programsOf(c.id)]));
    check(opened.every((c) => JSON.stringify(now.get(c.id)) === JSON.stringify(programs.get(c.id))), `${label}: each conversation's program is the same process before and after the host was killed`,
      { before: Object.fromEntries(programs), after: Object.fromEntries(now) });
    const fl = await pageOf(lines.id);
    await pointerAway(w.page, fl, until);
    await t.shot('cr1-after-crash', { on: w.page, part: EDITOR, features: ['claude-crash-resume'],
      expect: `A Claude Code chat tab in front, after its conversation host was killed while its turn ran: its page has the message "${WRITE}", the lines "${lineOf(1)}" to "${lineOf(LINES.count)}" each once, in order, and "${LINES.done}" once; its message box at the foot is empty and idle. No blank page, no error notice, no note that the turn was stopped or interrupted.` });
    return { counts };
  } finally {
    for (const l of hostLogLines().filter((x) => /found the runner|goes on here|is not taken on here|took on|listening on|could not|cut/.test(x.text))) {
      marks.push({ at: l.at, what: `host ${l.pid}: ${l.text.replace(/ on \S+host\.sock/, '')}` });
    }
    const t0 = marks.length ? Math.min(...marks.map((m) => m.at)) : 0;
    for (const m of marks.sort((a, b) => a.at - b.at)) console.log(`  note  ${label} ${new Date(m.at).toISOString().slice(11, 23)} (+${((m.at - t0) / 1000).toFixed(1)} s) ${m.what}`);
    if (w && w.page) await w.page.screenshot({ path: path.join(t.out, `${name}-last.png`) }).catch(() => {});
    try { fs.writeFileSync(path.join(t.out, `${name}-host.log`), fs.readFileSync(hostLog).subarray(logFrom)); } catch (_) { /* none */ }
    try { fs.copyFileSync(standInLog, path.join(t.out, `${name}-stand-in.jsonl`)); } catch (_) { /* none */ }
    try { fs.writeFileSync(held, 'go'); } catch (_) { /* gone */ }
    for (const c of opened) await c.close().catch(() => {});
    await stopHostFirstOnWindows({ askHost, d, base, until });
    await w.close().catch(() => {});
    await askHost('stop', { d }).catch(() => null);
    await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
  }
}

module.exports = { run, KILL_AT };
