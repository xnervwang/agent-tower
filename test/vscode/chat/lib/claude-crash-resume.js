// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation whose conversation host is killed while its turn runs, for test/vscode/chat/run.js (step
 * claude-crash-resume) on the stand-in claude program (helper/claude-stand-in.js, its turn
 * stand-in-turns/claude-crash-resume.js, whose model writes numbered lines a moment apart). A window of its own on the
 * same home, with agentTower.chat.runInBackground on and its Claude Code channel the stand-in, sends the message that
 * plays that turn. Once the page shows KILL_AT of the lines, the step kills the host process outright (SIGKILL), so
 * that it hands nothing over and writes no last checkpoint. The window starts another host, which takes the program on
 * from the checkpoint the conversation kept while it ran (src/engines/claude/conversation.js), cuts its journal of the
 * conversation at that checkpoint's mark, and tells again what the program said after it. The program is the same
 * throughout: the stand-in's log names one process for the conversation. The turn goes on there to its end; the page
 * then shows each line once, in order, and the turn's last words once, and the new host's log names the program as
 * one an earlier host left running as it stopped without handing over.
 *
 * The step takes the picture cr1-after-crash of the page once the turn has ended, copies the host's log into the run's
 * folder, and stops the host at the end.
 */
const fs = require('fs');
const path = require('path');
const { hostProcesses } = require('./agent-host');
const { hostLines } = require('./host-handover');
const { LINES, lineOf } = require('../helper/stand-in-turns/claude-crash-resume');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const ASK = '[turn:claude-crash-resume] Write the lines.';
const EDITOR = '#workbench\\.parts\\.editor';
/* How many lines the page shows when the host is killed. */
const KILL_AT = 8;
const TOOK_ON = /left running \S+ as it stopped without handing over, goes on here with its conversation/;

const records = (file) => { try { return fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };

/* The count of each line on the page, from 1, and where the first of each is in the page's words; and how many times the
   turn's last words show. */
async function linesOn(f) {
  return f.evaluate(({ count, done, words }) => {
    const text = [...document.querySelectorAll('#log .msg.reply')].map((r) => r.textContent).join('\n');
    const at = [];
    const seen = [];
    for (let n = 1; n <= count; n++) {
      const w = words[n - 1];
      seen.push(text.split(w).length - 1);
      at.push(text.indexOf(w));
    }
    return { seen, at, done: text.split(done).length - 1 };
  }, { count: LINES.count, done: LINES.done, words: Array.from({ length: LINES.count }, (_, i) => lineOf(i + 1)) });
}

/* t: { check, shot, until, sleep, frameWith, home, window(settings), out }: window(settings) gives { open() }, a window of
   its own on the same home with `settings`, as lib/window.js open() returns it with ext() for the chat's handle. */
async function run(t) {
  const { check, shot, until, frameWith, home, out } = t;
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const base = path.join(home, '.agent-tower');
  const d = dirs(base);
  const hostLog = path.join(d.run, 'host.log');
  let logFrom = 0;
  try { logFrom = fs.statSync(hostLog).size; } catch (_) { logFrom = 0; }
  const standInLog = path.join(out, 'claude-crash-resume-stand-in.jsonl');
  const other = t.window({ 'agentTower.chat.runInBackground': true,
    'agentTower.chat.claude.channels': [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN], env: { CLAUDE_STAND_IN_LOG: standInLog, CLAUDE_STAND_IN_TRANSCRIPT: '1' } }] });
  let b = null;
  try {
    // CR1. A Claude Code conversation in the host, its turn writing line after line.
    b = await other.open();
    check(await b.ext('return api.test.usesHost();') === true, 'claude-crash-resume: a window with agentTower.chat.runInBackground on runs its conversations in the host');
    await b.call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");').catch(() => {});
    const f = await frameWith(b.page, '#input', 30000);
    const id = f ? await until(async () => (await b.call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom ? t.input.uri.path.split("/")[1] : "";')) || null, 10000) : '';
    check(!!id, 'claude-crash-resume: a new Claude Code conversation opens in a chat tab', id);
    if (!f || !id) return;
    await f.fill('#input', ASK);
    await f.press('#input', 'Enter');
    const shown = await until(async () => { const s = await linesOn(f).catch(() => null); return s && s.seen.slice(0, KILL_AT).every((n) => n >= 1) ? s : null; }, 60000, 50);
    const hosts = hostProcesses(base);
    check(!!shown && hosts.length === 1, `claude-crash-resume: the turn runs in the host and the page shows ${KILL_AT} of its lines`, { shown, hosts });
    if (!shown || hosts.length !== 1) return;

    // CR2. The host is killed in the middle of the turn: it hands nothing over.
    try { process.kill(hosts[0].pid, 'SIGKILL'); } catch (e) { check(false, 'claude-crash-resume: the host process can be killed', e.message); return; }
    const next = await until(async () => {
      const h = hostProcesses(base).filter((x) => x.pid !== hosts[0].pid);
      if (h.length) return h;
      /* A request through the host starts another once none answers (src/agent-host/client.js). */
      await b.ext('return api.test.sessions();').catch(() => null);
      return null;
    }, 60000, 500);
    check(!!next && next.length === 1, 'claude-crash-resume: the window starts another host once the first one is gone', { before: hosts, after: hostProcesses(base) });

    // CR3. The turn goes on under the new host, on the same program, to its end: each line once, in order.
    const ended = await until(async () => { const s = await linesOn(f).catch(() => null); return s && s.done >= 1 ? s : null; }, 90000, 250);
    const last = ended || await linesOn(f).catch(() => null);
    const once = !!last && last.seen.every((n) => n === 1) && last.done === 1;
    const inOrder = !!last && last.at.every((x, i) => i === 0 || x > last.at[i - 1]);
    check(once && inOrder, 'claude-crash-resume: once the turn has ended under the new host, the page shows each line once, in order, and its last words once',
      last ? { seen: last.seen, done: last.done, inOrder } : null);
    const programs = [...new Set(records(standInLog).filter((l) => Array.isArray(l.args) && l.args.includes('--input-format') && l.args.includes(id)).map((l) => l.pid))];
    check(programs.length === 1, 'claude-crash-resume: one program runs the conversation throughout, started before the host was killed and taken on after', programs);
    const lines = hostLines(hostLog, logFrom);
    check(lines.some((l) => TOOK_ON.test(l.text)), 'claude-crash-resume: the new host says it took the program on from a host that stopped without handing over',
      lines.filter((l) => /goes on here with its conversation|is not taken on here/.test(l.text)).map((l) => l.text));
    await shot('cr1-after-crash', { on: b.page, part: EDITOR, features: ['claude-crash-resume'],
      expect: 'A Claude Code page whose reply lists Crash line 01 to Crash line 30 once each, in order, and ends with "Every line is written."; no line twice and no error card' });
  } finally {
    try { fs.writeFileSync(path.join(out, 'claude-crash-resume-host.log'), fs.readFileSync(hostLog).subarray(logFrom)); } catch (_) { /* none */ }
    if (b) await b.close().catch(() => {});
    await askHost('stop', { d }).catch(() => null);
    await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
  }
}

module.exports = { run, KILL_AT };
