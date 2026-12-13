// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat pages' own unit tests (every *.test.js under chat/test/, and under test/vscode/chat/ those of the chat
 * window test's step table, step log and fake backend), run by node's test runner in a child process with its TAP
 * reporter. Each test that fails is reported by name with its file and the first line of its error; a test marked todo
 * or skipped there is noted with its reason. A test file that leaves a conversation or a timer running keeps its own
 * process alive and the runner waits for it: the runner reports a file still running after FILE_LIMIT_MS as timed out,
 * by its name, and the whole run is stopped, with every process it started, after LIMIT_MS.
 * The temporary folders the tests make go into this suite's scratch folder, which is removed when the suite ends.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const FILE_LIMIT_MS = 240000;
const LIMIT_MS = 600000;

/* The test files under `dir`, relative to `root` with forward slashes, in name order. */
function testFiles(root, dir) {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile() && e.name.endsWith('.test.js')) out.push(path.relative(root, p).split(path.sep).join('/'));
    }
  };
  walk(dir);
  return out.sort();
}

/* The result of each test in node's TAP, with the file its location names and the first line of its error, and the
   totals at the end. */
function readTap(text) {
  const lines = text.split(/\r?\n/);
  const results = [];
  const totals = {};
  const unescape = (s) => s.replace(/\\([\\#])/g, '$1');
  for (let i = 0; i < lines.length; i++) {
    const m = /^\s*(not ok|ok) \d+ - (.*?)(?: # (TODO|SKIP)\b ?(.*))?$/.exec(lines[i]);
    if (m) {
      let file = '', error = '';
      for (let j = i + 1; j < lines.length && !/^\s*\.\.\.$/.test(lines[j]) && !/^\s*(not ok|ok) \d+ /.test(lines[j]); j++) {
        const loc = /^\s*location: '(.+):\d+:\d+'$/.exec(lines[j]);
        if (loc) file = loc[1];
        const err = /^\s*error: (.*)$/.exec(lines[j]);
        if (err) error = (/^[|>]-?$/.test(err[1]) ? (lines[j + 1] || '') : err[1]).trim().replace(/^'(.*)'$/, '$1').slice(0, 200);
      }
      results.push({ passed: m[1] === 'ok', name: unescape(m[2]), directive: m[3] || '', reason: unescape(m[4] || ''), file, error });
      continue;
    }
    const t = /^# (tests|pass|fail|cancelled|skipped|todo) (\d+)$/.exec(lines[i]);
    if (t) totals[t[1]] = Number(t[2]);
  }
  return { results, totals };
}

/* Stops the runner and the process of each test file it started. */
function stop(child) {
  try {
    if (process.platform === 'win32') cp.spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true });
    else process.kill(-child.pid, 'SIGKILL');
  } catch (_) {
    try { child.kill('SIGKILL'); } catch (__) { /* already gone */ }
  }
}

module.exports = async ({ ok, bad, note, tmp, root }) => {
  const files = [...testFiles(root, path.join(root, 'chat', 'test')), ...testFiles(root, path.join(root, 'test', 'vscode', 'chat'))];
  if (!files.length) { bad('no unit tests under chat/test'); return; }
  const temp = tmp('chat-temp');
  const child = cp.spawn(process.execPath, ['--test', '--test-reporter=tap', `--test-timeout=${FILE_LIMIT_MS}`, ...files], {
    cwd: root, env: { ...process.env, TMPDIR: temp, TMP: temp, TEMP: temp }, detached: process.platform !== 'win32', windowsHide: true,
  });
  const out = [];
  child.stdout.on('data', (d) => out.push(d));
  child.stderr.on('data', (d) => out.push(d));
  let late = false;
  const timer = setTimeout(() => { late = true; stop(child); }, LIMIT_MS);
  const code = await new Promise((resolve) => {
    child.on('error', (e) => resolve(`could not start: ${e.message}`));
    child.on('close', (c, signal) => resolve(c === null ? signal : c));
  });
  clearTimeout(timer);
  const text = Buffer.concat(out).toString('utf8');
  const { results, totals } = readTap(text);
  const real = fs.realpathSync(root);
  const where = (f) => {
    if (!f) return '';
    const r = path.relative(real, f);
    return ` (${r.startsWith('..') ? f : r.split(path.sep).join('/')})`;
  };

  let failed = 0;
  for (const r of results) {
    if (r.directive === 'TODO') note(`chat unit test marked todo${r.passed ? ', and it passes now' : ''}: ${r.name}: ${r.reason}`);
    else if (r.directive === 'SKIP') note(`chat unit test skipped here: ${r.name}: ${r.reason}`);
    else if (!r.passed) { failed++; bad(`chat unit test: ${r.name}${where(r.file)}${r.error ? `: ${r.error}` : ''}`); }
  }
  if (late) bad(`the chat unit tests did not finish within ${LIMIT_MS / 1000} s and were stopped`);
  else if (code !== 0 && !failed) bad(`node --test on chat/test ended with ${code}: ${text.slice(-600)}`);
  else if (typeof totals.pass !== 'number') bad(`node --test on chat/test gave no totals: ${text.slice(-600)}`);
  else if (!failed) ok(`the chat unit tests: ${totals.pass} of ${totals.tests} passed, in ${files.length} files`);
};
