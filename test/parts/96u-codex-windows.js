// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Windows does to the Codex engine's files and its checks, with stand-ins on any system: a rename onto a file
 * another process has open fails there with EPERM, EBUSY or EACCES for a moment, and the stand-in app-server's
 * test/fake-codex/replace-file.js tries it again; and the session list check, run with Windows' refusals
 * (test/fake-codex/windows-renames.js), gets past them, and when one does not pass, fails its steps rather than ending
 * the whole run with a rejection nobody handled.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

module.exports = async ({ eq, bad, tmp, root }) => {
  const replaceFile = require(path.join(root, 'test', 'fake-codex', 'replace-file.js'));
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };

  await section('a rename Windows refuses for a moment', async () => {
    /* A stand-in fs whose rename fails with the codes given, one per try, and then goes through. */
    const stand = (codes) => {
      const calls = [];
      return { calls, fs: { renameSync: (from, to) => { calls.push([from, to]); const code = codes.shift(); if (code) throw Object.assign(new Error(code), { code }); } } };
    };
    const tryWith = (codes, onWindows) => {
      const s = stand(codes);
      const slept = [];
      let error = '';
      try { replaceFile.renameSync('a.tmp', 'a', { fs: s.fs, onWindows, sleep: (ms) => slept.push(ms) }); } catch (e) { error = e.code; }
      return [s.calls.length, slept, error];
    };
    eq(tryWith(['EPERM', 'EBUSY'], true), [3, [10, 20], ''], 'on Windows, EPERM and then EBUSY are tried again, a little later each time, and the third try goes through');
    eq(tryWith(['EACCES'], true), [2, [10], ''], 'so is EACCES');
    const forever = Array(20).fill('EPERM');
    eq(tryWith(forever, true), [replaceFile.WAITS_MS.length + 1, replaceFile.WAITS_MS, 'EPERM'], 'a refusal that does not pass is thrown after about half a second of tries');
    eq(tryWith(['ENOENT'], true), [1, [], 'ENOENT'], 'a file that is not there is not tried again');
    eq(tryWith(['EPERM'], false), [1, [], 'EPERM'], 'elsewhere a refusal is thrown at once: it does not pass with time');
    const dir = tmp('codex-replace-file');
    fs.writeFileSync(path.join(dir, 'f'), 'old');
    fs.writeFileSync(path.join(dir, 'f.tmp'), 'new');
    replaceFile.renameSync(path.join(dir, 'f.tmp'), path.join(dir, 'f'));
    eq([fs.readFileSync(path.join(dir, 'f'), 'utf8'), fs.existsSync(path.join(dir, 'f.tmp'))], ['new', false], 'on this system it puts the file in place');
  });

  /* A run of the session list check with the stand-in preloaded, its own scratch folders, and the home folders of this
     run. */
  const run = (mode) => {
    const log = path.join(tmp(`codex-windows-${mode}`), 'refused.log');
    const r = spawnSync(process.execPath, ['-r', path.join(root, 'test', 'fake-codex', 'windows-renames.js'), path.join(root, 'test', 'check.js'), '96g-codex-session-list'],
      { cwd: root, env: { ...process.env, FAKE_WINDOWS_RENAMES: mode, FAKE_WINDOWS_RENAMES_LOG: log }, encoding: 'utf8', timeout: 120000 });
    const out = `${r.stdout || ''}${r.stderr || ''}`;
    const summary = /^(\d+) passed, (\d+) failed/m.exec(out);
    const refused = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean) : [];
    return { out, summary: summary ? { passed: Number(summary[1]), failed: Number(summary[2]) } : null, refused, status: r.status };
  };

  await section('the session list check with Windows\' refusals', async () => {
    const twice = run('twice');
    eq([twice.refused.length > 0, twice.refused.some((l) => l.startsWith('EBUSY')), twice.summary && twice.summary.failed, twice.status],
      [true, true, 0, 0], 'each replacement of its threads.json is refused twice, and the check and its stand-in app-server put it in place anyway');
    if (!twice.summary || twice.summary.failed) bad(`the run with refusals said:\n${twice.out.split('\n').filter((l) => /FAIL|Error/.test(l)).slice(0, 8).join('\n')}`);
    const stuck = run('unlock');
    eq([!!stuck.summary, /^CodexRpcError: /m.test(stuck.out)], [true, false],
      'when a refusal does not pass, the run still ends with its count, rather than with a rejection nobody handled');
    eq([/FAIL {2}import: Error: EPERM/.test(stuck.out), /FAIL {2}a rename while a listing runs: Error: the state database is locked/.test(stuck.out)], [true, true],
      'the step whose file stayed as it was fails, and so does the next one, whose listing Codex refuses: each as a failure of its own');
  });
};
