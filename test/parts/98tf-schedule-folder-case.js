// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A scheduled task's run looking at its folder (src/agent-host/schedule-dispatch.js, step 4), as Windows spells one
 * folder: its real path is compared with the one the task was made for (task.trust.realPath) without regard to case on
 * Windows, whose paths are compared so (src/agent-host/folder-key.js), and with it elsewhere. VS Code gives a folder's
 * drive letter in lower case (c:\work), and the real path has it as the disk keeps it (C:\work). One case for each rule:
 *   - on Windows, the folder the task was made for written with a lower-case drive letter, or with a folder's name in
 *     another case, is the same folder: the prompt is sent and the run ends done;
 *   - on Windows, another folder is folder-changed, and the task is not sent to;
 *   - on Linux and macOS, a folder whose name differs in case is another folder: folder-changed;
 *   - the same rule in folder-key.js sameFolder().
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const dispatchOf = require(path.join(root, 'src', 'agent-host', 'schedule-dispatch.js'));
  const { sameFolder } = require(path.join(root, 'src', 'agent-host', 'folder-key.js'));
  const ID = 'ses_0a1b2c3d4e5f6a7b8c9d';
  const key = `opencode:${ID}`;

  /* The module API of a host with one window and the conversation open in `cwd`; its deliver() is answered by a turn
     that replies PONG. */
  function fakeApi(cwd) {
    const listeners = new Set();
    const emit = (ev) => { for (const fn of [...listeners]) fn({ key, ev }); };
    return {
      windows: () => 1,
      record: (k) => (k === key ? { key, id: ID, engine: 'opencode', cwd, status: 'idle', permission: null } : null),
      open: async () => {},
      onEvent: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
      deliver: async () => {
        setImmediate(() => { emit({ type: 'turnStart' }); emit({ type: 'text', delta: 'PONG' }); emit({ type: 'turnEnd', reason: 'endTurn' }); });
        return { outcome: 'submitted' };
      },
    };
  }
  /* A run of a task made for `was`, in folder `cwd` whose real path is `real` now, on `platform`. */
  const runIn = async ({ platform, cwd, real, was }) => {
    const dispatch = dispatchOf.create({ api: fakeApi(cwd), settleMs: 0, pollMs: 10, platform, home: '', trustOf: () => ({ state: 'trusted' }),
      archived: () => false, closedTemporary: () => false, realpath: (p) => (p === cwd ? real : p) });
    const task = { id: 'aaaaaaaaaaa1', name: 'Morning triage', revision: 1, target: { kind: 'conversation', key, engine: 'opencode', sessionId: ID, cwd },
      permission: { recorded: '' }, trust: { trusted: true, realPath: was, at: 1 } };
    const r = await dispatch(task, { prompt: 'Look at the queue.' });
    return [r.outcome, String(r.reason || '').split(':')[0], r.summary || ''];
  };

  eq(await runIn({ platform: 'win32', cwd: 'c:\\work\\proj', real: 'C:\\work\\proj', was: 'c:\\work\\proj' }), ['done', '', 'PONG'],
    'Windows: a task made for its folder with a lower-case drive letter, as VS Code gives it, is sent to, and the run ends done');
  eq(await runIn({ platform: 'win32', cwd: 'C:\\work\\proj', real: 'C:\\work\\proj', was: 'C:\\Work\\Proj' }), ['done', '', 'PONG'],
    'Windows: a folder whose name the task has in another case is the same folder');
  eq(await runIn({ platform: 'win32', cwd: 'C:\\work\\proj', real: 'C:\\work\\proj', was: 'C:\\work\\other' }), ['skipped', 'folder-changed', ''],
    'Windows: another folder is folder-changed, and nothing is sent');
  eq(await runIn({ platform: 'linux', cwd: '/work/proj', real: '/work/proj', was: '/work/Proj' }), ['skipped', 'folder-changed', ''],
    'Linux: a folder whose name differs in case is another folder');
  eq(await runIn({ platform: 'darwin', cwd: '/Users/someone/proj', real: '/Users/someone/proj', was: '/Users/someone/Proj' }), ['skipped', 'folder-changed', ''],
    'macOS: so it is there too, as folder-key.js compares its paths');
  eq(await runIn({ platform: 'linux', cwd: '/work/proj', real: '/work/proj', was: '/work/proj' }), ['done', '', 'PONG'],
    'Linux: the folder the task was made for is sent to');

  const same = (a, b, platform) => (typeof sameFolder === 'function' ? sameFolder(a, b, { platform }) : 'no sameFolder');
  eq([same('c:\\a\\B', 'C:\\A\\b', 'win32'), same('C:\\a', 'C:\\b', 'win32'), same('/a/B', '/a/b', 'linux'), same('/a/B', '/a/b', 'darwin'), same('/a/b', '/a/b', 'linux'),
    same('', '', 'linux')],
  [true, false, false, false, true, false],
  'sameFolder(): without regard to case on Windows alone, and never for a path that is not there');
};
