// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/plan-archive.js on its own: which plugin's plan-row.js archives a source's plans, which plans it may change, how
 * many rows the Work plan view's button expects to move against what the command moves, and what a run that cannot
 * finish comes to.
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');

module.exports = async ({ eq, tmp, root }) => {
  const A = require(path.join(root, 'src', 'plan-archive.js'));
  const { readPlanAt } = require(path.join(root, 'src', 'workplan.js'));
  const hooks = (agent) => path.join(root, 'chat', `${agent}-plugin`, 'agent-work-plan', 'hooks', 'plan-row.js');

  eq(['claude-code', 'codex', 'opencode', 'opencode-plus', 'antigravity', 'another-agent', ''].map((s) => A.scriptFor(s, root)),
    [hooks('claude'), hooks('codex'), hooks('opencode'), hooks('opencode'), hooks('antigravity'), '', ''],
    'each agent\'s plans are archived by its own plugin\'s command, OpenCode\'s under either of its ids; another source has none');
  eq(['claude', 'codex', 'opencode', 'antigravity'].map((a) => fs.existsSync(hooks(a))), [true, true, true, true], 'and the extension ships each of them');

  const dir = path.join(path.sep, 'plans', 'Here');
  eq([A.inOwnFolder(path.join(dir, 'a.json'), dir), A.inOwnFolder(path.join(dir, 'closed', 'a.json'), dir),
    A.inOwnFolder(path.join(path.sep, 'plans', 'other', 'a.json'), dir), A.inOwnFolder('', dir), A.inOwnFolder(path.join(dir, 'a.json'), ''),
    A.inOwnFolder(path.join(path.sep, 'plans', 'here', 'a.json'), dir, 'linux'), A.inOwnFolder(path.join(path.sep, 'plans', 'here', 'a.json'), dir, 'darwin')],
  [true, false, false, false, false, false, true], 'a plan may be archived only directly in its agent\'s own plan folder, letter case counting where the file system counts it');

  eq(['moved 3 closed rows to the archive: 1, 4.2\n', 'moved 1 closed row to the archive: 2', 'moved no rows: every closed row is ...', 'row 2: todo -> done', ''].map(A.movedOf),
    [3, 1, 0, null, null], 'the count is read from the first line the command writes');

  /* ── What the button expects against what the command moves ── */
  const at = new Date(Date.now() - 60000).toISOString();
  const SID = 'aaaaaaaa-0000-4000-8000-0000000000d1';
  const data = tmp('plan-archive-unit');
  const file = path.join(data, SID + '.json');
  fs.writeFileSync(file, JSON.stringify({ nodes: [
    { title: 'Closed tree', state: 'done', closed: at, children: [{ title: 'a', state: 'dropped', closed: at }, { title: 'b', state: 'done', children: [{ title: 'c', state: 'done' }] }] },
    { title: 'Open', state: 'todo', children: [{ title: 'Closed under open', state: 'done', closed: at }, { title: 'Open under open', state: 'waiting' }] },
    { title: 'Closed over open', state: 'dropped', children: [{ title: 'open', state: 'todo' }] },
    { title: 'Unknown state', state: 'someday', children: [] },
    { title: 'Closed, no time', state: 'dropped' }] }));
  const expected = A.toArchive(readPlanAt(file, SID).nodes);
  const r = await A.archiveClosed({ script: hooks('claude'), file, electron: false, env: { ...process.env } });
  eq([expected, r.outcome, r.moved, A.toArchive(readPlanAt(file, SID).nodes)], [6, 'moved', 6, 0],
    'the rows the button counts are the rows the command moves, and none are left to count after it');
  const again = await A.archiveClosed({ script: hooks('claude'), file, electron: false, env: { ...process.env } });
  eq([again.outcome, again.moved], ['none', 0], 'run again, there is nothing to move');
  const missing = await A.archiveClosed({ script: hooks('claude'), file: path.join(data, 'bbbbbbbb-0000-4000-8000-0000000000d2.json'), electron: false });
  eq([missing.outcome, /There is no plan at/.test(missing.said)], ['refused', true], 'a refusal is passed on with the command\'s reason');

  /* ── A run that cannot finish ── */
  const child = (behave) => () => { const c = new EventEmitter(); c.stdout = new EventEmitter(); c.stderr = new EventEmitter(); c.kill = () => { c.killed = true; }; behave(c); return c; };
  const runs = await Promise.all([
    A.archiveClosed({ script: 's', file: 'f', spawn: () => { throw new Error('no such program'); } }),
    A.archiveClosed({ script: 's', file: 'f', spawn: child((c) => setImmediate(() => c.emit('error', new Error('spawn failed')))) }),
    A.archiveClosed({ script: 's', file: 'f', spawn: child((c) => setImmediate(() => { c.stderr.emit('data', 'usage: ...'); c.emit('close', 2, null); })) }),
    A.archiveClosed({ script: 's', file: 'f', spawn: child((c) => setImmediate(() => c.emit('close', null, 'SIGKILL'))) }),
    A.archiveClosed({ script: 's', file: 'f', timeoutMs: 30, spawn: child(() => {}) }),
    A.archiveClosed({ script: '', file: 'f' }),
  ]);
  eq(runs.map((x) => [x.outcome, x.said]), [['failed', 'no such program'], ['failed', 'spawn failed'], ['failed', 'usage: ...'], ['failed', 'ended by SIGKILL'],
    ['failed', 'the plan command did not end within 0 seconds'], ['failed', 'no plan or no plan command']],
  'a command that cannot start, ends some other way or does not end in time comes to failed, with how');
  let given = null;
  await A.archiveClosed({ script: 's', file: 'f', electron: true, env: { X: '1' },
    spawn: (cmd, args, opts) => { given = [cmd, args, opts.env]; return child((c) => setImmediate(() => c.emit('close', 0, null)))(); }, execPath: '/vscode' });
  eq(given, ['/vscode', ['s', 'f', 'archive'], { X: '1', ELECTRON_RUN_AS_NODE: '1' }], 'VS Code\'s own program runs the command as Node');
};
