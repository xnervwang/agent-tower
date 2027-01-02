// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The notice that a managed conversation's latest turn ended with an error (src/supervisors/notices.js `failed`): its
 * lead is told once FAILED_MS have passed with no turn started since and its plan has rows in progress, once per failed
 * turn, quoting the first line of the error. Not when a turn started within FAILED_MS, nor when a later turn's end is
 * known, nor when its plan has no row in progress, nor again for the same failed turn, also as another place heard it a
 * moment later; a held one is dropped once a turn starts. The end of a turn a supervisor's message started that ended
 * with an error (`done`) quotes the error, and no `failed` notice follows for that turn.
 */
const fs = require('fs');
const path = require('path');

const SUP = '64ffffff-0000-4000-8000-0000000000a1', M = '64ffffff-0000-4000-8000-0000000000a2';
const ERROR = 'API Error: 529 Overloaded';
const FAILED = /^- "Build" \(([^)]+)\) ended its last turn with an error at (\d\d:\d\d) UTC, (\d+) minutes? ago, and no turn has started since: "([^"]*)"\. Rows of its plan still in progress: (.*)\. See whether it should try again\.$/m;

module.exports = async ({ eq, tmp, root }) => {
  const notices = require(path.join(root, 'src', 'supervisors', 'notices.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  eq(notices.FAILED_MS, 2 * 60000, 'the lead is told 2 minutes after the failed turn ended');

  const setup = ({ nodes = [{ title: 'Port the lexer', state: 'doing' }, { title: 'Write the tests', state: 'todo' }], m = {}, dir = tmp('sup-failed'), started = () => '', batchMs = 0 } = {}) => {
    const box = { clock: 2.2e12 };
    const plan = path.join(dir, `${M}.json`);
    fs.writeFileSync(plan, JSON.stringify({ nodes }));
    const rows = [{ key: SUP, title: 'Lead', activity: 'stopped', running: true, open: true },
      Object.assign({ key: M, title: 'Build', activity: 'stopped', running: true, open: true, plan, lastActiveAt: box.clock - 30000 }, m)];
    const sent = [];
    table.setManaged(SUP, [M], { [M]: 'Build' }, { dir, title: 'Lead', now: box.clock });
    const n = notices.create({ dir, now: () => box.clock, sessions: () => rows, actsFor: (k) => k === SUP, started, batchMs,
      send: async (k, text) => { sent.push([k, text]); return true; } });
    const step = async (ms) => { box.clock += ms; await n.pass(); };
    const failedLines = () => sent.filter(([k]) => k === SUP).map(([, t]) => FAILED.exec(t)).filter(Boolean);
    return { box, rows, sent, n, step, failedLines, dir };
  };

  /* ── Told once FAILED_MS have passed with no turn since ── */
  {
    const { box, rows, step, failedLines, n, sent, dir } = setup();
    rows[1].failed = { at: box.clock - 30000, error: ERROR };
    rows[1].endedAt = box.clock - 30000;
    await n.pass();
    await step(61000);
    eq(failedLines().length, 0, 'not within 2 minutes of the failed turn\'s end');
    await step(61000);
    const got = failedLines();
    eq(got.map((g) => [g[1], g[3], g[4], g[5]]), [[M, '3', ERROR, '1 "Port the lexer"']],
      'told once 2 minutes have passed with no turn started since: the first line of the error and the rows in progress');
    await step(61000); await step(61000); await step(10 * 60000);
    eq(failedLines().length, 1, 'and not again for the same failed turn');
    eq(sent.filter(([k]) => k !== SUP).length, 0, 'only the lead is told');

    /* Another place, or this one after a restart, heard the same turn end a second later: no notice again. */
    rows[1].failed = { at: rows[1].failed.at + 1000, error: ERROR };
    const again = notices.create({ dir, now: () => box.clock, sessions: () => rows, actsFor: (k) => k === SUP, started: () => '', batchMs: 0,
      send: async (k, text) => { sent.push([k, text]); return true; } });
    await again.pass(); box.clock += 61000; await again.pass();
    eq(failedLines().length, 1, 'nor when another place heard the same turn end a moment later');

    /* A later turn that failed too is told of. */
    rows[1].failed = { at: box.clock, error: 'Credit balance is too low' };
    rows[1].endedAt = box.clock;
    box.clock += 61000; await again.pass();
    box.clock += 61000; await again.pass();
    box.clock += 61000; await again.pass();
    eq(failedLines().map((g) => g[4]), [ERROR, 'Credit balance is too low'], 'a later failed turn is told of in its turn');
  }

  /* ── A turn started within FAILED_MS ── */
  {
    const { box, rows, step, failedLines, n } = setup();
    rows[1].failed = { at: box.clock - 30000, error: ERROR };
    await n.pass();
    await step(61000);
    delete rows[1].failed;
    rows[1].activity = 'working';
    await step(3000); await step(61000); await step(61000);
    eq(failedLines().length, 0, 'none while the turn that started within 2 minutes works');
    rows[1].activity = 'stopped';
    rows[1].endedAt = box.clock;
    await step(3000); await step(3000); await step(3 * 61000);
    eq(failedLines().length, 0, 'nor once that turn has ended without an error');
  }
  /* A place still has the failed turn while another knows of a later turn's end. */
  {
    const { box, rows, step, failedLines, n } = setup();
    rows[1].failed = { at: box.clock - 30000, error: ERROR };
    rows[1].endedAt = box.clock - 20000;
    await n.pass(); await step(61000); await step(61000); await step(61000);
    eq(failedLines().length, 0, 'none once a later turn\'s end is known, though one place still has the failed turn');
  }
  /* Waiting for the user. */
  {
    const { box, rows, step, failedLines, n } = setup({ m: { activity: 'waiting', waitingFor: { kind: 'permission', tool: 'Bash' } } });
    rows[1].failed = { at: box.clock - 30000, error: ERROR };
    await n.pass(); await step(61000); await step(61000); await step(61000);
    eq(failedLines().length, 0, 'none while it waits for the user, as a turn has started');
  }
  /* No row in progress. */
  {
    const { box, rows, step, failedLines, n } = setup({ nodes: [{ title: 'Port the lexer', state: 'done' }, { title: 'Write the tests', state: 'todo' }] });
    rows[1].failed = { at: box.clock - 30000, error: ERROR };
    await n.pass(); await step(61000); await step(61000); await step(61000);
    eq(failedLines().length, 0, 'none when its plan has no row in progress');
  }
  /* Background work, a question for the user and an alarm do not hold it back. */
  {
    const { box, rows, step, failedLines, n } = setup({ nodes: [{ title: 'Port the lexer', state: 'doing' }, { title: 'Pick a name', state: 'waiting', waitingOn: 'user', question: 'Which name?' }],
      m: { activity: 'background', alarm: true } });
    rows[1].failed = { at: box.clock - 30000, error: ERROR };
    await n.pass(); await step(61000); await step(61000);
    eq(failedLines().length, 1, 'told while background work runs, with a question for the user and an alarm set');
  }
  /* Held for its batch, then a turn starts. */
  {
    const { box, rows, step, failedLines, n, sent } = setup({ batchMs: 10 * 60000 });
    rows[1].failed = { at: box.clock - 30000, error: ERROR };
    await n.pass(); await step(61000); await step(61000);
    eq(failedLines().length, 1, 'the first notice after a quiet batch goes out at once');
    rows[1].failed = { at: box.clock, error: 'Request timed out' };
    rows[1].endedAt = box.clock;
    await step(61000); await step(61000); await step(61000);
    eq(failedLines().length, 1, 'a second failed turn waits for its batch');
    delete rows[1].failed;
    rows[1].activity = 'working';
    await step(3000);
    rows[1].activity = 'stopped';
    rows[1].endedAt = box.clock;
    await step(3000); await step(3000); await step(8 * 61000);
    eq([failedLines().length, sent.filter(([, t]) => /Request timed out/.test(t)).length], [1, 0], 'and is dropped once a turn has started since');
  }

  /* ── The end of a turn a supervisor's message started ── */
  {
    let by = '';
    const { box, rows, step, failedLines, n, sent } = setup({ started: () => by });
    rows[1].activity = 'working';
    await n.pass();
    by = { s: SUP, at: box.clock - 1000 };
    await step(3000);
    rows[1].activity = 'stopped';
    rows[1].endedAt = box.clock;
    rows[1].failed = { at: box.clock, error: ERROR };
    await step(3000); await step(3000);
    const done = sent.map(([, t]) => t).find((t) => /finished its turn/.test(t)) || '';
    eq(new RegExp(`^- "Build" \\(${M}\\) finished its turn\\. It ended with an error: "${ERROR}"\\.`, 'm').test(done), true,
      'the end of the turn the supervisor\'s message started says it ended with an error, quoting it', done);
    await step(61000); await step(61000); await step(61000); await step(10 * 60000);
    eq(failedLines().length, 0, 'and no separate notice of that failed turn follows');
  }
  /* The same, the end held for its batch past FAILED_MS: one line for both. */
  {
    let by = '';
    const { box, rows, step, failedLines, n, sent } = setup({ started: () => by, batchMs: 10 * 60000 });
    rows[1].failed = { at: box.clock - 30 * 60000, error: 'Earlier' };
    rows[1].endedAt = box.clock - 30 * 60000;
    await n.pass(); await step(61000);
    eq(failedLines().length, 1, 'an earlier failed turn is told, which starts a batch');
    rows[1].activity = 'working';
    delete rows[1].failed;
    await step(3000);
    by = { s: SUP, at: box.clock - 1000 };
    await step(3000);
    rows[1].activity = 'stopped';
    rows[1].endedAt = box.clock;
    rows[1].failed = { at: box.clock, error: ERROR };
    await step(3000); await step(3000); await step(3 * 61000);
    eq(sent.length, 1, 'the end of the turn waits for its batch past the 2 minutes');
    await step(8 * 61000);
    const last = sent.length > 1 ? sent[sent.length - 1][1] : '';
    eq([/finished its turn\. It ended with an error: "API Error: 529 Overloaded"\./.test(last), FAILED.test(last)], [true, false],
      'then one notice says that turn finished with the error, with no separate line about the failed turn', last);
  }
};
