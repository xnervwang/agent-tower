// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two windows on the same home whose conversations run in the background, for test/vscode/chat/run.js on the stand-in
 * claude program (lib/t3-replies-common.js), each starting Claude Code its own way: each window's
 * agentTower.chat.claude.channels starts the stand-in with variables of its own, so the two launches differ. A Claude
 * Code conversation in each window answers a message; then a setting of Claude Code's changes in one window
 * (agentTower.chat.claude.initialPermissionMode, which its conversations read), so that window configures the
 * conversation host again, and each conversation answers once more.
 *
 * Neither conversation's program is stopped: the host keeps each window's launch for that window's conversations
 * (src/agent-host/context.js), and each conversation compares its program with its own window's launch, not with that
 * of the window that configured last (src/engines/claude/index.js through ctx.inConversation). The host's log has no
 * "the program its channel starts changed" line for the step, each stand-in's log has one program start, and the host
 * logs each window's launch with the window's process. The two windows are closed afterwards.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const RELAUNCH = 'the program its channel starts changed';

const linesOf = (file) => { try { return fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };
/* The pids of the programs a stand-in's log says started for a conversation (not those asked their version). */
const startsIn = (log) => [...new Set(linesOf(log).filter((l) => Array.isArray(l.args) && l.args.includes('--input-format')).map((l) => l.pid))];

/* t: { check, shot, until, sleep, second, folder, home, root } where second(settings, name) opens another window on the
   same home. */
async function run(t) {
  const { check, until, sleep } = t;
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const hostLog = path.join(dirs(path.join(t.home, '.agent-tower')).run, 'host.log');
  const sizeOf = (f) => { try { return fs.statSync(f).size; } catch (_) { return 0; } };
  /* What the host logged since this step began, the log having been moved aside or not. */
  const from = sizeOf(hostLog);
  const since = () => { try { const b = fs.readFileSync(hostLog); return b.length >= from ? b.subarray(from).toString('utf8') : b.toString('utf8'); } catch (_) { return ''; } };
  const a = await t.second({ 'agentTower.chat.runInBackground': true }, 'hwl-a');
  const b = await t.second({ 'agentTower.chat.runInBackground': true }, 'hwl-b');
  const opened = [];
  try {
    const tOf = (w) => ({ page: w.page, call: w.call, check, until, folder: t.folder, root: t.root });
    const ca = await common.open(tOf(a), 'hwl-a', { HOST_WINDOW_LAUNCH: 'a' });
    if (ca) opened.push(ca);
    if (ca) { await ca.send('Say the single word launcha'); check(!!(await ca.ended('launcha')), "the first window's Claude Code conversation answers"); }
    const cb = await common.open(tOf(b), 'hwl-b', { HOST_WINDOW_LAUNCH: 'b' });
    if (cb) opened.push(cb);
    if (!ca || !cb) return;
    await cb.send('Say the single word launchb');
    check(!!(await cb.ended('launchb')), "the second window's, whose launch differs, answers as well");
    /* The first window configures the host again. */
    await a.call('await vscode.workspace.getConfiguration().update("agentTower.chat.claude.initialPermissionMode", "plan", vscode.ConfigurationTarget.Global); return true;');
    /* A process to go is stopped once it is idle, after its background work and five more seconds
       (src/engines/claude/conversation.js RELAUNCH_SETTLE_MS). */
    await until(() => (since().includes(RELAUNCH) ? true : null), 15000);
    await sleep(1000);
    await ca.send('Say the single word launchaagain');
    await cb.send('Say the single word launchbagain');
    check(!!(await ca.ended('launchaagain')) && !!(await cb.ended('launchbagain')), 'both conversations answer again after the first window configured the host again');
    await t.shot('host-window-launch-01', { on: b.page, part: common.EDITOR, features: ['host-window-launch'],
      expect: 'A Claude Code chat page in the second window: the message "Say the single word launchb" with the reply "launchb", then "Say the single word launchbagain" with the reply "launchbagain"; the message box at the foot is empty and idle. No error.' });
    const text = since();
    const stopped = text.split('\n').filter((l) => l.includes(RELAUNCH));
    check(!stopped.length, "the host stops neither conversation's program for a launch that changed", stopped.slice(0, 6));
    const starts = [startsIn(ca.log), startsIn(cb.log)];
    check(starts[0].length === 1 && starts[1].length === 1, "each conversation's program started once: neither was stopped and started again", starts);
    const pids = await Promise.all([a, b].map((w) => w.call('return process.pid;').catch(() => 0)));
    const logged = pids.map((pid) => text.split('\n').some((l) => l.includes(`window ${pid} (`) && l.includes('starts Claude Code: ')));
    check(logged[0] && logged[1], "the host logs each window's launch of Claude Code with the window's process", { pids, lines: text.split('\n').filter((l) => l.includes('starts Claude Code: ')).slice(0, 6) });
  } finally {
    for (const c of opened) await c.close().catch(() => {});
    await a.call('await vscode.workspace.getConfiguration().update("agentTower.chat.claude.initialPermissionMode", undefined, vscode.ConfigurationTarget.Global); return true;').catch(() => {});
    for (const w of [a, b]) await w.close().catch(() => {});
  }
}

module.exports = { run };
