// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The marks the work plan plugin's PermissionRequest hook leaves for an approval asked for in another window or in the
 * terminal interface, judged by the conversation's rollout, against the stand-in app-server with
 * test/fake-codex/fix-marks.js: a conversation whose approvals automatic review decides waits for none of its marks; a
 * mark counts while its turn runs and is over, and removed, once that turn ends or another starts after it; a mark of
 * another turn than the one running is kept and not counted; a mark older than a day is removed; and a conversation
 * whose rollout cannot be read is judged by when Codex last wrote it.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'fix-marks.js');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const names = require(path.join(dir, 'plugin-names.js'));
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };

  await section('marks judged by the rollout', async () => {
    const codexHome = tmp('codex-fix-marks-home');
    const marksDir = path.join(names.planDir(codexHome), 'waiting');
    fs.mkdirSync(marksDir, { recursive: true });
    const rollouts = tmp('codex-fix-marks-rollouts');
    /* The stand-in lists each conversation as last written at 1797000100 s; the turns here come after that. */
    const t0 = 1797000110000;
    const iso = (ms) => new Date(ms).toISOString();
    const started = (turn, ms) => JSON.stringify({ timestamp: iso(ms), type: 'event_msg', payload: { type: 'task_started', turn_id: turn, started_at: Math.floor(ms / 1000) } });
    const settings = (turn, reviewer, ms) => JSON.stringify({ timestamp: iso(ms), type: 'turn_context',
      payload: { turn_id: turn, cwd: '/marks-project', approval_policy: 'on-request', approvals_reviewer: reviewer, model: 'gpt-test' } });
    const ended = (turn, ms, type = 'task_complete') => JSON.stringify({ timestamp: iso(ms), type: 'event_msg', payload: { type, turn_id: turn, completed_at: Math.floor(ms / 1000) } });
    const rollout = (name, rows) => { const f = path.join(rollouts, name); fs.writeFileSync(f, rows.map((r) => `${r}\n`).join('')); return f; };
    const append = (file, rows) => fs.appendFileSync(file, rows.map((r) => `${r}\n`).join(''));
    const markFile = (id, key) => path.join(marksDir, `${id}.${key}.json`);
    const mark = (id, at, turn, tool, key = 'a1b2c3d4e5f60718') => fs.writeFileSync(markFile(id, key), JSON.stringify({ at, session: id, thread: id, turn, tool }));

    const id = (tail) => `01a2ffff-0000-7000-8000-0000000000${tail}`;
    const auto = id('a1');
    const running = id('b2');
    const next = id('c3');
    const other = id('d4');
    const old = id('e5');
    const packed = id('f6');
    const autoRollout = rollout('auto.jsonl', [started('ta', t0), settings('ta', 'auto_review', t0)]);
    const runningRollout = rollout('running.jsonl', [started('tb', t0), settings('tb', 'user', t0)]);
    const nextRollout = rollout('next.jsonl', [started('tc1', t0), settings('tc1', 'user', t0)]);
    const otherRollout = rollout('other.jsonl', [started('td', t0), settings('td', 'user', t0)]);
    const packedRollout = rollout('packed.jsonl.zst', [started('tf', t0), settings('tf', 'auto_review', t0)]);
    mark(auto, t0 + 1000, 'ta', 'Bash');
    mark(running, t0 + 1000, 'tb', 'Bash');
    mark(next, t0 + 1000, 'tc1', 'apply_patch');
    mark(other, t0 + 1000, 'tz', 'Bash');
    mark(packed, t0 + 1000, 'tf', 'Bash');

    let clock = t0 + 5000;
    mark(old, clock - 25 * 3600e3, 't', 'Bash');
    const listed = [auto, running, next, other, packed].map((x, i) => ({ id: x, path: [autoRollout, runningRollout, nextRollout, otherRollout, packedRollout][i] }));
    const channel = { name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, CODEX_HOME: codexHome, FAKE_CODEX_MARKS: JSON.stringify(listed) } };
    const e = createEngine({ listReuseMs: 0,  channels: () => [channel], env: process.env, waitingPollMs: 0, now: () => clock });
    const waitingOf = async () => {
      /* The stand-in's thread/read answers that a conversation whose folder is not there went on in /w, so /w is one of the
         window's folders too: the engine lists only the rows of the window's folders. */
      const rows = await e.listSessions({ folders: ['/marks-project', '/w'] });
      const of = (x) => { const r = rows.find((row) => row.id === x); return r ? (r.status === 'waiting' ? r.waitingFor : null) : 'not listed'; };
      return { auto: of(auto), running: of(running), next: of(next), other: of(other), packed: of(packed) };
    };
    try {
      const first = await waitingOf();
      eq(first.auto, null, 'a conversation whose rollout has automatic review decide its approvals waits for none of its marks: the review decides without the user');
      eq([first.running, first.next], [{ kind: 'permission', tool: 'Bash' }, { kind: 'permission', tool: 'apply_patch' }],
        'a mark of the turn the rollout shows running counts as an approval asked for');
      eq([first.other, fs.existsSync(markFile(other, 'a1b2c3d4e5f60718'))], [null, true], 'a mark of another turn than the one running is kept and not counted');
      eq(first.packed, { kind: 'permission', tool: 'Bash' }, 'a conversation whose rollout cannot be read (compressed) has its marks judged by when Codex last wrote it');
      eq(fs.existsSync(markFile(old, 'a1b2c3d4e5f60718')), false, 'a mark older than a day is removed once read');

      append(runningRollout, [ended('tb', t0 + 3000)]);
      append(nextRollout, [ended('tc1', t0 + 2000, 'turn_aborted'), started('tc2', t0 + 3000), settings('tc2', 'user', t0 + 3000)]);
      clock += 2000;
      const second = await waitingOf();
      eq([second.running, fs.existsSync(markFile(running, 'a1b2c3d4e5f60718'))], [null, false],
        'once the turn of a mark ends, as it does after a denied call, the mark is over and removed');
      eq([second.next, fs.existsSync(markFile(next, 'a1b2c3d4e5f60718'))], [null, false],
        'and so is one whose conversation started another turn after it');

      mark(next, t0 + 4000, 'tc2', 'Bash', '0123456789abcdef');
      clock += 2000;
      const third = await waitingOf();
      eq(third.next, { kind: 'permission', tool: 'Bash' }, 'a mark of the new turn counts again');
    } finally { await e.dispose(); }
  });
};
