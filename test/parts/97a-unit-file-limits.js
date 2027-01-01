// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The time limit each chat test file has (test/lib/file-limits.js), in a stand-in repository whose test files include
 * two that do not end: one awaiting a promise nothing settles while a timer and a child process keep it going, and one
 * whose main thread is stuck in a synchronous wait. test/parts/97-chat.js run there, and a `node --test` of the one
 * file with the reporter and the preload as a run of one file at a time loads them, each:
 *
 *   end a file that does not end once its limit is up, well before it would end itself, and fail it once, saying the
 *   tests it had started and not finished, its last output and what kept its event loop going, or that its main
 *   thread did not answer and, on Linux, the call it is stuck in
 *   end the processes such a file started
 *   add the time of each file that passed to this machine's record, keeping its last KEEP, and take out the record of
 *   a file that ran out of its limit
 *
 * and the limits themselves follow from the record as the module says. A test file's process that starts before the
 * reporter has made the folder they meet in still says its pid and writes its report there, and 97-chat gives the
 * reporter as a file: URL, which node --test can load on Windows too. Each stand-in that does not end ends itself
 * after a minute, so a runner without the limits still comes back.
 */
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const limits = require('../lib/file-limits');

const LIMIT_SECONDS = 8;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/* Whether process `pid` still runs `ms` from now, or has gone before: a process just killed stays until it is reaped. */
async function stillRuns(pid, ms = 10000) {
  for (const until = Date.now() + ms; ; await sleep(100)) {
    try { process.kill(pid, 0); } catch (e) { if (e.code === 'ESRCH') return false; }
    if (Date.now() >= until) return true;
  }
}

module.exports = async ({ eq, tmp, root }) => {
  eq([limits.limitOf(null, {}).ms, limits.limitOf(80, {}).ms, limits.limitOf(12000, {}).ms, limits.limitOf(42000, {}).ms, limits.limitOf(80, { AGENT_TOWER_UNIT_FILE_SECONDS: '5' }).ms],
    [limits.DEFAULT_MS, limits.FLOOR_MS, 120000, limits.DEFAULT_MS, 5000],
    'a file\'s limit is ten times its usual time, no less than the floor and no more than the default, which a file with no usual time has; AGENT_TOWER_UNIT_FILE_SECONDS sets it for every file');
  eq([limits.median([30, 10, 20]), limits.median([40, 10, 30, 20]), limits.median([])], [20, 25, null], 'the usual time is the median of the recorded passes');
  const kept = limits.merged({ files: { a: [1, 2, 3, 4, 5, 6, 7, 8, 9], b: [5], c: [7] } }, { a: 10, d: 4.4 }, ['c']);
  eq([kept.files, kept.machine], [{ a: [2, 3, 4, 5, 6, 7, 8, 9, 10], b: [5], d: [4] }, os.hostname()],
    'a run adds each pass to the file\'s record, keeps its last nine, takes out a file that ran out of its limit, and names this machine');
  const elsewhere = path.join(tmp('unit-limits-record'), 'times.json');
  fs.writeFileSync(elsewhere, JSON.stringify({ ...kept, machine: `${os.hostname()}-another` }));
  eq(limits.readRecord(elsewhere), null, 'a record written on another machine counts as none');

  const repo = tmp('unit-limits-repo');
  for (const d of ['test/parts', 'test/lib', 'chat/test', 'test/vscode/chat']) fs.mkdirSync(path.join(repo, d), { recursive: true });
  fs.copyFileSync(path.join(root, 'test', 'parts', '97-chat.js'), path.join(repo, 'test', 'parts', '97-chat.js'));
  for (const f of ['file-limits.js', 'file-limits-preload.js', 'file-limits-reporter.js']) fs.copyFileSync(path.join(root, 'test', 'lib', f), path.join(repo, 'test', 'lib', f));
  /* The readings of made-up /proc folders that the real preload moves into the test files' processes have no part here. */
  fs.writeFileSync(path.join(repo, 'test', 'lib', 'scan-here-preload.js'), "'use strict';\n");
  const pidFile = path.join(tmp('unit-limits-pid'), 'pid');
  const tests = {
    /* First in the order the files are given, so that no file before it holds its reports back. */
    'a-waits': `const test = require('node:test');
test('starts', () => {});
test('waits for an answer', async () => {
  const c = require('child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' });
  require('fs').writeFileSync(process.env.UNIT_LIMITS_PID_FILE, String(c.pid));
  setInterval(() => {}, 1000);
  setTimeout(() => process.exit(0), 60000).unref();
  console.log('asked for the answer');
  await new Promise(() => {});
});
`,
    'b-blocks': `const test = require('node:test');
test('blocks', () => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60000); });
`,
    'c-quick': `const test = require('node:test');
test('is quick', () => {});
`,
  };
  for (const [name, body] of Object.entries(tests)) fs.writeFileSync(path.join(repo, 'chat', 'test', `${name}.test.js`), body);
  const record = path.join(repo, 'test', '.unit-times.json');
  fs.writeFileSync(record, JSON.stringify(limits.merged(null, { 'chat/test/a-waits.test.js': 90, 'chat/test/c-quick.test.js': 50 }, [])));

  const saved = { secs: process.env.AGENT_TOWER_UNIT_FILE_SECONDS, pid: process.env.UNIT_LIMITS_PID_FILE };
  process.env.AGENT_TOWER_UNIT_FILE_SECONDS = String(LIMIT_SECONDS);
  process.env.UNIT_LIMITS_PID_FILE = pidFile;
  const said = { ok: [], bad: [], note: [] };
  const harness = { ok: (m) => said.ok.push(m), bad: (m) => said.bad.push(m), note: (m) => said.note.push(m), root: repo,
    tmp: (name) => fs.mkdtempSync(path.join(tmp('unit-limits-run'), `${name}-`)) };
  let seconds;
  try {
    const t0 = Date.now();
    await require(path.join(repo, 'test', 'parts', '97-chat.js'))(harness);
    seconds = (Date.now() - t0) / 1000;
  } finally {
    for (const [k, v] of [['AGENT_TOWER_UNIT_FILE_SECONDS', saved.secs], ['UNIT_LIMITS_PID_FILE', saved.pid]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
  const lines = (m) => m.split('\n').map((l) => l.trim());
  const waits = said.bad.find((m) => m.startsWith('chat unit test file chat/test/a-waits.test.js ')) || '';
  const blocks = said.bad.find((m) => m.startsWith('chat unit test file chat/test/b-blocks.test.js ')) || '';
  eq([said.bad.length, seconds < 45], [2, true],
    `97-chat ends the two files that do not end, long before they would end themselves, and fails each once (in ${Math.round(seconds)} s): ${JSON.stringify(said.bad)}`);
  const child = Number(fs.existsSync(pidFile) ? fs.readFileSync(pidFile, 'utf8') : 0);
  const keptBy = lines(waits)[3] || '';
  eq([lines(waits)[0], lines(waits).slice(1, 3), ['ProcessWrap', 'Timeout', `process pid ${child}`].filter((w) => !keptBy.includes(w)),
    process.platform !== 'linux' || /^its main thread: in epoll_p?wait2?, state S/.test(lines(waits)[4] || '')],
  [`chat unit test file chat/test/a-waits.test.js did not end within its limit of ${LIMIT_SECONDS} s (AGENT_TOWER_UNIT_FILE_SECONDS); its process ${(/its process (\d+)/.exec(waits) || [])[1]} and the processes under it were ended`,
    ['tests started and not finished: "waits for an answer"', 'its last output: asked for the answer'], [], true],
  `a file awaiting a promise nothing settles fails with its test that had not finished, its last output, what kept it going and, on Linux, its main thread waiting for events: ${waits}`);
  eq([lines(blocks)[3], process.platform !== 'linux' || /^its main thread: in futex, state S/.test(lines(blocks)[4] || '')],
    [`what kept its event loop going: no report within ${limits.secs(limits.REPORT_WAIT_MS)} of the limit: its main thread ran no timer, so it is stuck in a synchronous call or had not started`, true],
    `a file whose main thread is stuck in a synchronous wait fails saying it did not answer, and on Linux the call it is in: ${blocks}`);
  eq([child > 0, child > 0 && await stillRuns(child, 5000)], [true, false], 'the process the file that ran out of its limit started is ended with it');
  const times = limits.readRecord(record) || { files: {} };
  eq([Object.keys(times.files).sort(), (times.files['chat/test/c-quick.test.js'] || []).length], [['chat/test/c-quick.test.js'], 2],
    'the run adds the time of the file that passed to its record and takes out the record of the one that ran out of its limit, and keeps none for the other');

  /* One file in a `node --test` of its own, as a run of one file at a time loads the reporter and the preload. */
  const one = cp.spawnSync(process.execPath, ['--require', path.join(repo, 'test', 'lib', 'file-limits-preload.js'), '--test', `--test-timeout=${limits.BACKSTOP_MS}`,
    '--test-reporter=tap', '--test-reporter-destination=stdout', `--test-reporter=${limits.reporterUrl(repo)}`, '--test-reporter-destination=stderr',
    'chat/test/a-waits.test.js'], { cwd: repo, encoding: 'utf8', timeout: 60000, killSignal: 'SIGKILL',
    env: { ...process.env, AGENT_TOWER_UNIT_FILE_SECONDS: '3', UNIT_LIMITS_PID_FILE: pidFile } });
  eq([one.status, /^not ok \d+ - chat[\\/]+test[\\/]+a-waits\.test\.js$/m.test(one.stdout), /^# file limits: chat\/test\/a-waits\.test\.js did not end within its limit of 3 s/m.test(one.stderr),
    /^# {3}tests started and not finished: "waits for an answer"$/m.test(one.stderr)], [1, true, true, true],
  `a node --test of the one file fails it at its limit and says what it was doing: ${String(one.stderr).slice(0, 600)}`);

  /* A file's process that starts before the reporter has made the folder they meet in, as on a slow machine. */
  const meeting = limits.meetingDir(process.pid);
  fs.rmSync(meeting, { recursive: true, force: true });
  fs.writeFileSync(path.join(repo, 'chat', 'test', 'z-early.test.js'), 'setTimeout(() => {}, 2500);\n');
  const early = cp.spawnSync(process.execPath, ['--require', path.join(repo, 'test', 'lib', 'file-limits-preload.js'), 'chat/test/z-early.test.js'],
    { cwd: repo, encoding: 'utf8', timeout: 30000, env: { ...process.env, NODE_TEST_CONTEXT: 'child-v8', AGENT_TOWER_UNIT_FILE_SECONDS: '4' } });
  const slot = limits.slotOf(meeting, 'chat/test/z-early.test.js');
  const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (_) { return ''; } };
  let report = null;
  try { report = JSON.parse(read(`${slot}.report.json`)); } catch (_) { /* none */ }
  eq([early.status, read(`${slot}.pid`) === String(early.pid), Boolean(report && report.resources.some(([k]) => k === 'Timeout'))], [0, true, true],
    `a test file's process that starts before the reporter has made the folder they meet in makes it, and writes its pid and its report there: ${early.stderr}`);
  fs.rmSync(meeting, { recursive: true, force: true });
  eq(/`--test-reporter=\$\{limits\.reporterUrl\(root\)\}`/.test(fs.readFileSync(path.join(root, 'test', 'parts', '97-chat.js'), 'utf8')), true,
    '97-chat gives the reporter as a file: URL, which node --test loads on Windows, where a path\'s drive letter reads as a URL scheme');
};
