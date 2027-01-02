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
 *
 * What a file that ran out of its limit was stuck in is said thread by thread: how its pid was found (said by its
 * preload, or found by its command line, which for a process node --test forked and had not yet turned into the file's
 * is node --test's own), on Linux each thread's name and call, and the native stacks from eu-stack or gdb where one of
 * them is on PATH. A file stuck before its preload ran is told apart from one stuck in its own code, with no wait for a
 * report it cannot write.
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

  /* Stacks as eu-stack and gdb print them: a main thread stuck as node starts its platform threads, the thread of its
     delayed tasks, one in code V8 compiled, and gdb's frames with arguments, inlined calls and calls with no name. */
  const euStack = `PID 4242 - process
TID 4242:
#0  0x00007f9b9fdd6377 pthread_cond_wait@@GLIBC_2.3.2
#1  0x0000000001e85f19 uv_cond_wait
#2  0x000000000107fe24 node::WorkerThreadsTaskRunner::WorkerThreadsTaskRunner(int, node::PlatformDebugLogLevel)
#3  0x00000000010800c2 node::NodePlatform::NodePlatform(int, v8::TracingController*, v8::PageAllocator*)
#4  0x0000000000f80aab node::InitializeOncePerProcessInternal(std::vector<std::__cxx11::basic_string<char, std::char_traits<char>, std::allocator<char> >, std::allocator<std::__cxx11::basic_string<char> > > const&, node::ProcessInitializationFlags::Flags)
#5  0x0000000000f8347c node::Start(int, char**)
TID 4244:
#0  0x00007f9b9fb0b6a0 epoll_pwait
#1  0x0000000001e8c645 uv__io_poll
#2  0x000000000108239a node::WorkerThreadsTaskRunner::DelayedTaskScheduler::Start()::{lambda(void*)#1}::_FUN(void*)
TID 4245:
#0  0x00007f417beaca36
#1  0x000000000143c555 v8::internal::FutexEmulation::WaitJs32(v8::internal::Isolate*, v8::internal::FutexEmulation::WaitMode, v8::internal::Handle<v8::internal::JSArrayBuffer>, unsigned long, int, double)
`;
  const gdb = `[New LWP 4250]
Thread 2 (Thread 0x7f418415c700 (LWP 4250)):
#0  0x00007f41838a1a46 in do_futex_wait.constprop () from /lib64/libpthread.so.0
#1  0x0000000001e85d62 in uv__sem_wait (sem=<optimized out>) at ../deps/uv/src/unix/thread.c:660
#2  uv_sem_wait (sem=0x6f213c0 <node::inspector::(anonymous namespace)::start_io_thread_semaphore>) at ../deps/uv/src/unix/thread.c:716
#3  0x00000000011b2dd5 in node::inspector::(anonymous namespace)::StartIoThreadMain(void*) ()
#4  0x00007f417beaca36 in ?? ()
Thread 1 (Thread 0x7f4184166740 (LWP 4249) "node"):
#0  0x00007f418389f69e in pthread_cond_timedwait@@GLIBC_2.3.2 () from /lib64/libpthread.so.0
`;
  eq([limits.parseStacks(euStack), limits.parseStacks(gdb), limits.callName('std::unique_ptr<long unsigned int> node::WorkerThreadsTaskRunner::DelayedTaskScheduler::Start()')],
    [[{ tid: 4242, calls: ['pthread_cond_wait', 'uv_cond_wait', 'node::WorkerThreadsTaskRunner::WorkerThreadsTaskRunner', 'node::NodePlatform::NodePlatform', 'node::InitializeOncePerProcessInternal', 'node::Start'] },
      { tid: 4244, calls: ['epoll_pwait', 'uv__io_poll', 'node::WorkerThreadsTaskRunner::DelayedTaskScheduler::Start::{lambda#1}::_FUN'] },
      { tid: 4245, calls: ['v8::internal::FutexEmulation::WaitJs32'] }],
    [{ tid: 4250, calls: ['do_futex_wait.constprop', 'uv__sem_wait', 'uv_sem_wait', 'node::inspector::{anon}::StartIoThreadMain'] },
      { tid: 4249, calls: ['pthread_cond_timedwait'] }],
    'node::WorkerThreadsTaskRunner::DelayedTaskScheduler::Start'],
  'the stacks eu-stack and gdb print are read thread by thread, each call by its name alone, a call with no name left out');
  const stackLines = limits.describeStacks({ tool: 'eu-stack', threads: [{ tid: 7, calls: ['c'] }, { tid: 5, calls: ['a', 'b'] }, { tid: 8, calls: ['c'] }], error: '' },
    [{ tid: 5, name: 'node' }, { tid: 7, name: 'libuv-worker' }, { tid: 8, name: 'libuv-worker' }], 5);
  eq([stackLines, limits.describeStacks({ tool: '', threads: [], error: '' }, [], 5), limits.describeStacks({ tool: 'gdb', threads: [], error: 'ptrace: Operation not permitted.' }, [], 5)],
    [['their native stacks, from eu-stack, the innermost call first:', '  the main thread: a < b', '  2 named libuv-worker: c'],
      ['their native stacks: neither eu-stack nor gdb is on this machine\'s PATH'], ['their native stacks: gdb read none: ptrace: Operation not permitted.']],
    'the stacks are said the main thread first and those alike counted together, or why there are none');
  eq(limits.describeThreads([{ tid: 5, name: 'node', in: 'in futex, state S' }, { tid: 6, name: 'DelayedTaskSche', in: 'in epoll_pwait, state S' },
    { tid: 7, name: 'node', in: 'in futex, state S' }, { tid: 8, name: 'node', in: 'in futex, state S' }], 5),
  '4 in all; the main thread, as above; 1 named DelayedTaskSche: in epoll_pwait, state S; 2 named node: in futex, state S',
  'the threads are counted by their name and what they are in, the main thread left to its own line');
  const ps = ['  100     1 node --test a.test.js b.test.js', '  101   100 node /r/chat/test/a.test.js', '  102   100 node --test a.test.js b.test.js', '  103    99 node /r/chat/test/c.test.js'].join('\n');
  eq([limits.pickChild(ps, 100, '/r/chat/test/a.test.js'), limits.pickChild(ps, 100, '/r/chat/test/b.test.js'), limits.pickChild(ps, 100, '/r/chat/test/c.test.js')],
    [{ pid: 101, copy: false, copies: 0 }, { pid: 102, copy: true, copies: 1 }, null],
    'a file\'s process is found by its command line under this process; one that still has node --test\'s own command line, forked and not yet the file\'s, is given only when none runs the file');

  const repo = tmp('unit-limits-repo');
  for (const d of ['test/parts', 'test/lib', 'chat/test', 'test/vscode/chat']) fs.mkdirSync(path.join(repo, d), { recursive: true });
  fs.copyFileSync(path.join(root, 'test', 'parts', '97-chat.js'), path.join(repo, 'test', 'parts', '97-chat.js'));
  for (const f of ['file-limits.js', 'file-limits-preload.js', 'file-limits-reporter.js', 'v8-flags.js']) fs.copyFileSync(path.join(root, 'test', 'lib', f), path.join(repo, 'test', 'lib', f));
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
  /* A stack tool this machine has, as the reporter looks for one. */
  const tool = limits.STACK_TOOLS.map(([t]) => t).find((t) => !(cp.spawnSync(t, ['--version'], { stdio: 'ignore', timeout: 20000 }).error || {}).code) || '';
  const at = (m, head) => lines(m).find((l) => l.startsWith(head)) || '';
  const stackOfMain = at(blocks, 'the main thread: ');
  const stacksHead = at(blocks, 'their native stacks');
  eq([at(blocks, 'its pid: '), process.platform !== 'linux' || /^its threads: (\d+) in all; the main thread, as above; .+ in epoll_pwait2?, state S/.test(at(blocks, 'its threads: ')),
    process.platform !== 'linux' ? !stacksHead : !tool ? stacksHead === 'their native stacks: neither eu-stack nor gdb is on this machine\'s PATH'
      : stacksHead.startsWith(`their native stacks: ${tool} read none: `) || (stacksHead === `their native stacks, from ${tool}, the innermost call first:` && /FutexEmulation|AtomicsWait/.test(stackOfMain))],
  ['its pid: said by its preload (test/lib/file-limits-preload.js), so it had begun running JavaScript', true, true],
  `the file stuck in its own synchronous wait says its preload had run, and on Linux what each of its threads is in and their stacks, its main thread's in Atomics.wait (stack tool: ${tool || 'none'}): ${blocks}`);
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

  /* A file whose process is stuck before its preload runs, as one stuck while node starts would be: a preload given
     ahead of it waits in the files' processes alone (node --test has no NODE_TEST_CONTEXT). Where the reporter cannot
     find the process to end it (Windows has no ps), it ends itself, failing, after 15 s. A kernel that shows the thread's
     wait channel adds where it waits (Ubuntu 26.04's: ", waiting in futex_do_wait"); one that hides it adds nothing. */
  fs.writeFileSync(path.join(repo, 'test', 'lib', 'stuck-first-preload.js'),
    "'use strict';\nif (process.env.NODE_TEST_CONTEXT) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 15000); process.exit(1); }\n");
  fs.writeFileSync(path.join(repo, 'chat', 'test', 'd-early.test.js'), "require('node:test')('never runs', () => {});\n");
  const t1 = Date.now();
  const first = cp.spawnSync(process.execPath, ['--require', path.join(repo, 'test', 'lib', 'stuck-first-preload.js'), '--require', path.join(repo, 'test', 'lib', 'file-limits-preload.js'),
    '--test', `--test-timeout=${limits.BACKSTOP_MS}`, '--test-reporter=tap', '--test-reporter-destination=stdout', `--test-reporter=${limits.reporterUrl(repo)}`, '--test-reporter-destination=stderr',
    'chat/test/d-early.test.js'], { cwd: repo, encoding: 'utf8', timeout: 90000, killSignal: 'SIGKILL', env: { ...process.env, AGENT_TOWER_UNIT_FILE_SECONDS: '3' } });
  const firstMs = Date.now() - t1;
  const said1 = String(first.stderr);
  /* Windows has no ps to find it by: its process is not found there, and nothing is asked of it. */
  const win = process.platform === 'win32';
  eq([first.status, /^# file limits: chat\/test\/d-early\.test\.js did not end within its limit of 3 s/m.test(said1),
    new RegExp(`^# {3}what kept its event loop going: not asked: ${win ? 'its process did not say its pid' : 'its preload had not said its pid, so it was not there to answer'}$`, 'm').test(said1),
    win ? /its process could not be found/.test(said1)
      : /^# {3}its pid: from its command line, as its preload had not said it: the process had not got as far as its preload$/m.test(said1),
    process.platform !== 'linux' || /^# {3}its main thread: in futex, state S(, waiting in \S+)?$/m.test(said1)],
  [1, true, true, true, true],
  `a file stuck before its preload ran is found by its command line and said to be so, and no report is waited for, as it cannot write one (${firstMs} ms): ${said1.slice(0, 900)}`);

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
