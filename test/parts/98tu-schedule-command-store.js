// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the store keeps of the runs of a task that runs a command (src/schedules/store.js): a record pushed out to the
 * history leaves its log, the tail of its output and the fingerprint of its files behind with its own file, and its
 * empty fields, but keeps its exit code even when it is 0 and says the log is gone; a record whose result still waits to
 * reach a conversation keeps its file; the logs of a task are kept under a total size, the oldest going first and
 * their records saying so, a run under way keeping its own; and a task removed while its command runs can keep its
 * claim folder for the keeper.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp }) => {
  const { createStore } = require(path.join(__dirname, '..', '..', 'src', 'schedules', 'store.js'));
  const base = tmp('cmd-store');
  const store = createStore({ base, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, now: () => Date.parse('2026-12-01T00:00:00Z') });
  store.ready();
  const id = 'c1c1c1c1c1c1';
  store.putTask({ id, kind: 'command', revision: 1, name: 'Check', command: { line: 'true', cwd: '/w', timeoutMinutes: 30, origin: 'user' }, target: { kind: 'none' } });
  store.putState(id, { status: 'active' });
  const runs = store.paths.runsOf(id);
  const at = (n) => Date.parse('2026-12-01T00:00:00Z') + n * 60e3;
  const rec = (n, more = {}) => Object.assign({ runId: `${id}-${n}`, slot: at(n), outcome: 'done', reason: 'exit: 0', endedAt: at(n) + 1000, summary: 'ok',
    command: { exitCode: 0, signal: null, timedOut: false, stopped: null, startError: null, activeMs: 1200, bytes: 3, truncated: false, leftBehind: false, logError: null,
      log: path.join(runs, `${at(n)}-1.log`), logGone: false, tail: 'ok\n', news: true, env: 'login-shell', fingerprint: { files: [], changed: false } } }, more);
  const put = (n, more) => { const d = rec(n, more); store.putRun(id, d.slot, 1, d); fs.writeFileSync(path.join(runs, `${d.slot}-1.log`), 'x'.repeat(100)); return d; };

  for (let n = 1; n <= 4; n++) put(n);
  put(5, { wake: { state: 'pending', payload: 'the message' } });
  put(6, { outcome: 'failed', reason: 'exit: 2', command: Object.assign({}, rec(6).command, { exitCode: 2, leftBehind: true }) });
  store.prune(id, 2);
  const kept = store.runs(id).map((r) => r.doc.runId);
  eq(kept, [`${id}-5`, `${id}-6`], 'pushed past the latest 2, the oldest go to the history; one whose result waits for a conversation keeps its file');
  eq(fs.readdirSync(runs).filter((f) => f.endsWith('.log')).sort(), [`${at(5)}-1.log`, `${at(6)}-1.log`], 'and the logs of those pushed out go with their files');
  const lines = fs.readdirSync(store.paths.historyOf(id)).flatMap((f) => fs.readFileSync(path.join(store.paths.historyOf(id), f), 'utf8').split('\n').filter(Boolean)).map((l) => JSON.parse(l));
  eq(lines.map((l) => l.command), Array.from({ length: 4 }, () => ({ exitCode: 0, activeMs: 1200, bytes: 3, news: true, env: 'login-shell', logGone: true })),
    'a history line keeps the exit code, 0 too, and what else the run says, not its log, its output\'s tail, its files\' fingerprint or its empty fields, and says the log is gone');
  eq([lines[0].f, lines[0].summary], [2, 'ok'], 'in the task\'s format, with its summary');
  store.prune(id, 0);
  eq(store.runs(id).map((r) => r.doc.runId), [`${id}-5`], 'a run whose result waits for a conversation stays even past every limit');
  const last = fs.readdirSync(store.paths.historyOf(id)).flatMap((f) => fs.readFileSync(path.join(store.paths.historyOf(id), f), 'utf8').split('\n').filter(Boolean)).map((l) => JSON.parse(l)).pop();
  eq([last.command.exitCode, last.command.leftBehind, last.reason], [2, true, 'exit: 2'], 'what is not empty stays in the line');

  /* The logs' total. */
  const id2 = 'c2c2c2c2c2c2';
  store.putTask({ id: id2, kind: 'command', revision: 1, name: 'Big', command: { line: 'true', cwd: '/w', timeoutMinutes: 30, origin: 'user' }, target: { kind: 'none' } });
  store.putState(id2, { status: 'active' });
  const runs2 = store.paths.runsOf(id2);
  for (let n = 1; n <= 4; n++) {
    const d = Object.assign(rec(n), { runId: `${id2}-${n}` }, n === 1 ? { outcome: 'dispatched', reason: null } : {});
    store.putRun(id2, d.slot, 1, d);
    fs.writeFileSync(path.join(runs2, `${d.slot}-1.log`), 'y'.repeat(1000));
  }
  const gone = store.capLogs(id2, 2500);
  eq([gone, fs.readdirSync(runs2).filter((f) => f.endsWith('.log')).length], [2, 2], 'over the total, the oldest logs go until the rest fits');
  eq(store.runs(id2).map((r) => [r.doc.runId.slice(-1), r.doc.command.logGone]), [['1', false], ['2', true], ['3', true], ['4', false]],
    'a run under way keeps its log, and the record of each log that went says so');
  eq(store.capLogs(id2, 2500), 0, 'once under, nothing more goes');

  /* Removed while the command runs. */
  fs.mkdirSync(store.paths.runningOf(id2));
  fs.writeFileSync(path.join(store.paths.runningOf(id2), 'owner.json'), '{}');
  store.remove(id2, { keepClaim: true });
  eq([fs.existsSync(store.paths.fileOf(id2)), fs.existsSync(runs2), fs.existsSync(store.paths.runningOf(id2))], [false, false, true],
    'a task removed while its command runs keeps the claim folder its keeper reads');
  store.remove(id2);
  eq(fs.existsSync(store.paths.runningOf(id2)), false, 'removed once more, the claim folder goes too');
};
