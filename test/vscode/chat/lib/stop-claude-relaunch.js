// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation whose channel changes how it starts the program while the conversation has something to
 * do (src/engines/claude/conversation.js launchChanged), for test/vscode/chat/run.js on the stand-in claude program
 * (helper/claude-stand-in.js with helper/stand-in-turns/stop-relaunch.js). The channel's variables change, which is a
 * change of how it starts the program as much as another program path is:
 *   a turn running a long command   the command runs to its end in the program that started it, the turn ends with its
 *                                   last reply, and the page shows no "Claude Code stopped unexpectedly"; the next
 *                                   message goes to a program started anew
 *   a question waiting for you      the program goes on with the question shown; once answered, the turn ends in that
 *                                   program, and the next message goes to a program started anew
 *   nothing to do                   the program stops at once, and the next message starts it anew
 * The channel setting and the tab are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const { kit, startsIn, sentIn } = require('./t1-menu');
const { LONG, ASK } = require('../helper/stand-in-turns/stop-relaunch');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const EDITOR = '#workbench\\.parts\\.editor';
const STOPPED = /stopped unexpectedly/i;
const ask = (word) => `Answer with the single word ${word}`;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; } };

/* What the page shows: its status, the text of its log, and whether a question card is open. */
function readPage() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const status = document.getElementById('status');
  return { idle: !status || status.hidden, status: document.body.dataset.status || '', log: text(document.getElementById('log')),
    asking: !!document.querySelector('.question.cc-ask.docked:not(.settled)') };
}

/* t: { page, call, check, shot, until, sleep, folder, root, out } */
async function run(t) {
  const { check, shot, until, sleep, folder, out } = t;
  const k = kit(t);
  const was = await k.channels();
  const work = path.join(out || path.dirname(STAND_IN), 'stop-claude-relaunch');
  fs.mkdirSync(work, { recursive: true });
  const log = path.join(work, 'stand-in.jsonl');
  let mark = 0;
  /* The one channel; each change to its variables changes how the program starts from then on. */
  const change = () => k.setting('agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN],
    env: { CLAUDE_STAND_IN_LOG: log, STOP_MARK: String(++mark) } }]);
  /* The pid of the stand-in that read message `words` last, and of the newest start. */
  const readerOf = (words) => { const l = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((x) => JSON.parse(x)) : []; const r = l.filter((x) => x.received === words).pop(); return r ? r.pid : 0; };
  const lastStart = () => { const s = startsIn(log); return s.length ? s[s.length - 1].pid : 0; };
  let id = '';
  try {
    await change();
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code', trust);
    const o = await k.open();
    id = o.id;
    const f = o.f;
    if (!check(!!f, 'New Claude Code Conversation opens a chat page')) return;

    // SR1. A turn running a long command: the channel changes, and the command runs to its end in that program.
    const longWords = '[turn:stop-relaunch] long 8000';
    await k.send(f, log, longWords);
    const running = await until(async () => { const r = await f.evaluate(readPage); return r.log.includes(LONG.said) ? r : null; }, 30000);
    const longPid = readerOf(longWords);
    check(!!running && longPid > 0, 'the long command\'s turn runs in the stand-in program', { page: running, pid: longPid });
    await change();
    await sleep(2000);
    check(alive(longPid) && !(await f.evaluate(readPage)).idle, 'with the channel changed during the turn, its program goes on running the command', { pid: longPid, alive: alive(longPid) });
    const ended = await until(async () => { const r = await f.evaluate(readPage); return r.idle && r.log.includes(LONG.done) ? r : null; }, 40000, 500);
    const seen = ended || await f.evaluate(readPage);
    check(!!ended && seen.log.includes(LONG.output) && !STOPPED.test(seen.log),
      'the long command finishes and its output shows, the turn ends with its last reply, and no "Claude Code stopped unexpectedly" appears', { log: seen.log.slice(-1500) });
    await shot('stop-claude-relaunch-01-long', { features: ['stop-claude-relaunch'], part: EDITOR,
      expect: `A Claude Code chat tab: the message "${longWords}", the reply "${LONG.said}", a Bash row "${LONG.description}" done, with "${LONG.output}" under its command, and the last reply "${LONG.done}". No red card saying "Claude Code stopped unexpectedly" anywhere.` });
    await until(() => !alive(longPid), 20000);
    const next1 = ask('AFTERLONG');
    await k.send(f, log, next1);
    await until(async () => (await f.evaluate(readPage)).idle && readerOf(next1) > 0, 30000);
    check(!alive(longPid) && readerOf(next1) > 0 && readerOf(next1) !== longPid, 'once the turn has ended its program exits, and the next message is sent to a program started with the new channel settings',
      { before: longPid, after: readerOf(next1) });

    // SR2. A question waiting for the answer: the channel changes, the program goes on; answered, the turn ends there.
    const askWords = '[turn:stop-relaunch] ask';
    await k.send(f, log, askWords);
    const asking = await until(async () => { const r = await f.evaluate(readPage); return r.asking ? r : null; }, 30000);
    const askPid = readerOf(askWords);
    check(!!asking && askPid > 0, 'the question card waits for an answer', { pid: askPid });
    await change();
    await sleep(2500);
    check(alive(askPid) && (await f.evaluate(readPage)).asking, 'with the channel changed while the question is open, its program keeps running and the question stays shown', { pid: askPid, alive: alive(askPid) });
    await f.locator('.question.cc-ask.docked:not(.settled) label.q-option', { hasText: 'Left' }).first().click();
    const submit = f.locator('.question.cc-ask.docked:not(.settled) .perm-actions button.q-submit').first();
    if (await submit.count().catch(() => 0)) await submit.click().catch(() => {});
    const answered = await until(async () => { const r = await f.evaluate(readPage); return r.idle && r.log.includes(`${ASK.done} Left`) ? r : null; }, 30000, 500);
    check(!!answered && !STOPPED.test(answered.log), 'answered, the turn ends in the program that asked, with no Claude Code stopped unexpectedly', answered || await f.evaluate(readPage));
    await until(() => !alive(askPid), 20000);
    const next2 = ask('AFTERASK');
    await k.send(f, log, next2);
    await until(async () => (await f.evaluate(readPage)).idle && readerOf(next2) > 0, 30000);
    check(!alive(askPid) && readerOf(next2) > 0 && readerOf(next2) !== askPid, 'then that program exits, and the next message is sent to a newly started one', { before: askPid, after: readerOf(next2) });

    // SR3. Nothing to do: the program stops at once.
    const idlePid = lastStart();
    check(alive(idlePid), 'the conversation\'s program runs, with nothing to do', { pid: idlePid });
    await change();
    check(!!await until(() => !alive(idlePid), 15000), 'with nothing to do, a change of the channel stops its program at once', { pid: idlePid });
    const next3 = ask('AFTERIDLE');
    await k.send(f, log, next3);
    await until(async () => (await f.evaluate(readPage)).idle && readerOf(next3) > 0, 30000);
    check(readerOf(next3) > 0 && readerOf(next3) !== idlePid && sentIn(log).includes(next3), 'and the next message starts it anew', { before: idlePid, after: readerOf(next3) });
  } finally {
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run };
