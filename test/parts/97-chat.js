// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Runs the chat pages' own unit tests: every *.test.js under chat/test/, and under test/vscode/chat/ those of the chat
 * window test (its step table, step log and fake backend). Each test that fails is reported by name with its file and
 * the first line of its error. A test file that leaves a conversation or a timer running keeps its process alive, and
 * the runner would wait for it: each file has a time limit of its own, set by how long it usually takes on this
 * machine (test/lib/file-limits.js), and one that runs out of it fails with the tests it had not finished, its last
 * output and what kept it going, and is ended with what it started. After LIMIT_MS the whole run is stopped, along
 * with every process it started. The temporary folders the tests make go into this suite's scratch folder, which is
 * removed when the suite ends. Each file's process has the V8 flags of test/lib/v8-flags.js.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const limits = require('../lib/file-limits');
const { FLAGS } = require('../lib/v8-flags');

const LIMIT_MS = 600000;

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
  /* A home folder of their own: the parts before this one leave files under ~/.agent-tower and the supervisors' table in
     the home folder they share, and the chat's tests read both from the home folder. */
  const home = tmp('chat-home');
  /* Each test file's readings of made-up /proc folders run in its own process (test/lib/scan-here-preload.js): a child
     that a machine busy with the whole suite keeps past its time limit fails a test that is not about it. */
  const preload = path.join(root, 'test', 'lib', 'scan-here-preload.js');
  /* What the reporter of the files' time limits says of the files that ran out of them, one block of TAP comments each. */
  const limitsOut = path.join(temp, 'file-limits.txt');
  /* node --test passes its own flags on to each file's process: the V8 flags of test/lib/v8-flags.js, and the preloads. */
  const child = cp.spawn(process.execPath, [...FLAGS, '--require', preload, '--require', path.join(root, 'test', 'lib', 'file-limits-preload.js'),
    '--test', `--test-timeout=${limits.BACKSTOP_MS}`, '--test-reporter=tap', '--test-reporter-destination=stdout',
    `--test-reporter=${limits.reporterUrl(root)}`, `--test-reporter-destination=${limitsOut}`, ...files], {
    cwd: root, env: (() => { const e = { ...process.env, TMPDIR: temp, TMP: temp, TEMP: temp, HOME: home, USERPROFILE: home }; for (const k of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_STATE_HOME', 'XDG_CACHE_HOME']) delete e[k]; return e; })(), detached: process.platform !== 'win32', windowsHide: true,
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
  /* A file that ran out of its limit fails once, with what it was doing; the TAP line of its killed process says no more.
     On Windows that line names the file with backslashes, the reporter with forward slashes. */
  const outOfTime = new Set();
  let block = null;
  const said = () => { if (block) { failed++; bad(`chat unit test file ${block.join('\n        ')}`); block = null; } };
  for (const line of (fs.existsSync(limitsOut) ? fs.readFileSync(limitsOut, 'utf8') : '').split(/\r?\n/)) {
    const head = /^# file limits: (\S+) did not end within its limit/.exec(line);
    if (head) { said(); outOfTime.add(head[1]); block = [line.slice('# file limits: '.length)]; } else if (block && line.startsWith('#   ')) block.push(line.slice(4));
    else { said(); if (line.startsWith('# file limits: ')) note(line.slice(2)); }
  }
  said();
  for (const r of results) {
    if (r.directive === 'TODO') note(`chat unit test marked todo${r.passed ? ', and it passes now' : ''}: ${r.name}: ${r.reason}`);
    else if (r.directive === 'SKIP') note(`chat unit test skipped: ${r.name}: ${r.reason}`);
    else if (!r.passed && !outOfTime.has(r.name.replace(/\\/g, '/'))) { failed++; bad(`chat unit test: ${r.name}${where(r.file)}${r.error ? `: ${r.error}` : ''}`); }
  }
  if (late) bad(`the chat unit tests did not finish within ${LIMIT_MS / 1000} s and were stopped`);
  else if (code !== 0 && !failed) bad(`node --test on chat/test ended with ${code}: ${text.slice(-600)}`);
  else if (typeof totals.pass !== 'number') bad(`node --test on chat/test gave no totals: ${text.slice(-600)}`);
  else if (!failed) ok(`${totals.pass} of ${totals.tests} chat unit tests passed, in ${files.length} files`);
};
