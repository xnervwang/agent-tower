// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The whole suite, with no dependencies. Run it after every change:
 *
 *   node test/check.js                every part, in 4 shards run side by side
 *   node test/check.js answers        only the parts whose file name contains "answers", in this process
 *   node test/check.js --shards 6     every part, in 6 shards; AGENT_TOWER_CHECK_SHARDS sets the count as well, and
 *                                     --shards 1 runs every part in this process, in file-name order
 *   node test/check.js --shard 2/4    only the second of 4 shards, in this process
 *   node test/check.js --plan         which parts each shard takes and how long each is expected to take; runs nothing
 *
 * Each file in test/parts/ is one subject and runs in file-name order. A part exports a function taking the shared
 * harness (ok, bad, note, eq, tmp, root, wait, claudeData); a part that cannot run here says so with note() rather than passing
 * silently, and the count of those is printed with the total. The parts' readings of made-up /proc folders
 * (src/proc-scan.js) run in the process that runs the parts, not in a child with a time limit (test/lib/scan-here.js);
 * a part that sets `realScans` on the function it exports has them run as they are.
 *
 * A run of every part splits them by the time each took in the last such run, which it records in
 * test/.check-times.json (or the file --times names), each part at the longest first into the shard that ends soonest
 * (test/lib/shards.js); a part the record does not have counts at the median of those it has, and with no record they
 * are split by count. Each shard is a process of its own, with this process's Node flags and those of
 * test/lib/v8-flags.js, which runs the parts it is given with --parts <name,...> and leaves the record and the
 * comparison of the real home folder to the run that started it. Each part's lines are
 * printed together under its name once it ends; a part that ends its shard's process gets a FAIL line under it that
 * names the shard, how it ended and the parts it kept from running; a line per shard follows, and one summary line
 * counts every shard. Parts named on the command line run in this process, and with --shards <n> in n shards, and
 * leave the record as it was; so does a run of one shard.
 *
 * A part has PART_SECONDS to end (AGENT_TOWER_CHECK_PART_SECONDS sets another limit). One that has not ended by then
 * fails under its own name, with what its process still had going, and the run it is in (its shard's, or this
 * process's) runs nothing after it. A part that blocks its process's thread keeps that process from saying so: a split
 * run ends the shard's process KILL_GRACE_SECONDS after the limit and says so under the part. Nor does a split run wait
 * for a shard whose output stays open after its process exited, as when a process the shard started still holds it: a
 * FAIL line under `shards` says so, on Linux with the processes that held it. A run in this process cannot end a part
 * that blocks its thread.
 *
 * On Linux each process that runs parts has a watcher (test/lib/reaper.js) that stops the processes of its run that
 * are still running once that process ends, however it ends, SIGKILL too, and removes its scratch folder: the
 * conversation host's runners and their programs are made to outlive what started them. A shard's watcher also ends
 * the shard once the run that started it has gone. A part that ends with processes of the run still running
 * LEFT_GRACE_MS later, which it started, fails under its own name, and they are stopped before the next part starts;
 * this process's own children in its session, which it still holds for the parts after (esbuild's service process),
 * are not counted.
 */
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const realHome = require('./lib/real-home');
const { pack, median, about } = require('./lib/shards');
const { descriptorOf, holdersOf } = require('./lib/pipe-holders');
const reaper = require('./lib/reaper');
const { withFlags } = require('./lib/v8-flags');

/* A signal sent to pid 0 goes to the whole process group of the process sending it: a part that does so, with a pid
   it meant to fill in, ends this run, the other shards and what started them. Such a call throws in a part instead.
   Signal 0 only asks whether the group's processes exist, so it goes through. */
const kill = process.kill.bind(process);
process.kill = function guardedKill(pid, signal) {
  if (Number(pid) === 0 && signal !== 0 && signal !== '0') throw new Error(`process.kill(${pid}, ${signal === undefined ? 'SIGTERM' : signal}) would signal this test run's own process group`);
  return signal === undefined ? kill(pid) : kill(pid, signal);
};

const root = path.join(__dirname, '..');
const dir = path.join(__dirname, 'parts');
/* The environment as this run found it, for the processes of its shards: each makes its own scratch folder. */
const startEnv = { ...process.env };
const KIND = 'agent-tower-check-times';
const SUMMARY = /^(\d+) passed, (\d+) failed, (\d+) could not run here$/;
/* The time limit of one part, in seconds. The longest part, 97-chat, takes about 330 s on GitHub's runner with three
   shards running beside it, and the next longest about 120 s: a part that has not ended after 15 minutes waits for
   something that is not coming. check.yml stops the job at 30 minutes, which leaves a shard whose part was found stuck
   time to run the rest and print its summary. */
const PART_SECONDS = Number(process.env.AGENT_TOWER_CHECK_PART_SECONDS) > 0 ? Number(process.env.AGENT_TOWER_CHECK_PART_SECONDS) : 900;
/* How long after a part's limit a split run ends the shard's process that has not reported the part itself; and how
   long it waits for a shard's output to close after its summary line or its process's exit. Each is shorter under a
   shorter limit, as in the check of these limits. */
const KILL_GRACE_SECONDS = Math.min(60, PART_SECONDS);
const SETTLE_SECONDS = Math.min(10, PART_SECONDS);
/* How long after a part ends the processes it started have to end before they are taken as left running: what a part
   stops as it ends may take a moment to go. */
const LEFT_GRACE_MS = Math.min(5000, PART_SECONDS * 250);

const argv = process.argv.slice(2);
const option = (name) => { const i = argv.indexOf(name); if (i < 0) return null; const v = argv[i + 1]; argv.splice(i, 2); return v === undefined ? '' : v; };
const flag = (name) => { const i = argv.indexOf(name); if (i < 0) return false; argv.splice(i, 1); return true; };
const PLAN = flag('--plan');
const SHARDS = option('--shards');
const SHARD = option('--shard');
const PARTS = option('--parts');
/* Given to a shard by the run that splits the suite: its standard input is a pipe from that run (runShard()). */
const FROM_RUN = flag('--from-run');
const TIMES = path.resolve(option('--times') || path.join(__dirname, '.check-times.json'));
const only = argv[0] || '';
const shown = (file) => path.relative(root, file).split(path.sep).join('/');
const usage = (why) => { console.error(`test/check.js: ${why}`); process.exit(2); };

/* Exits once what this process printed has been written out, so a pipe reading it gets every line. */
const finish = (code) => process.stdout.write('', () => process.exit(code));

/* The record of part times at `file`: null when there is none, { bad } when it cannot be read. */
function readRecord(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return e && e.code === 'ENOENT' ? null : { bad: e.message }; }
  try {
    const r = JSON.parse(text);
    return r && r.kind === KIND && r.parts && typeof r.parts === 'object' ? r : { bad: 'it is not a record of part times' };
  } catch (e) { return { bad: e.message }; }
}

/* Records the time of each part in `times` over `previous`, for the parts in `names`. */
function writeRecord(times, names, previous) {
  const kept = previous && !previous.bad ? previous.parts : {};
  const parts = {};
  for (const p of names) {
    if (typeof times[p] === 'number') parts[p] = Math.round(times[p] * 1000) / 1000;
    else if (typeof kept[p] === 'number') parts[p] = kept[p];
  }
  const record = { kind: KIND, at: new Date().toISOString(), node: process.version, platform: process.platform, parts };
  try {
    const part = `${TIMES}.${process.pid}.tmp`;
    fs.writeFileSync(part, `${JSON.stringify(record, null, 1)}\n`);
    fs.renameSync(part, TIMES);
  } catch (e) { console.log(`the part times were not recorded in ${shown(TIMES)}: ${e.message}`); }
}

/* `names` split into `count` shards by `record`: { shards: [{ ids, seconds }], timed, estimated, median, record }. */
function planOf(names, count, record) {
  const known = record && !record.bad ? record.parts : {};
  const have = names.filter((p) => typeof known[p] === 'number' && known[p] >= 0);
  const timed = have.length > 0;
  const mid = median(have.map((p) => known[p]));
  const items = names.map((id, order) => ({ id, order, needs: [], seconds: !timed ? 1 : have.includes(id) ? known[id] : mid }));
  return { shards: pack(items, Math.max(1, Math.min(count, names.length))), timed, estimated: timed ? names.filter((p) => !have.includes(p)) : [], median: mid, record };
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const seconds = (s) => `${Math.round(s * 10) / 10} s`;

/* How `plan` was made, in a few words. */
function howSplit(plan) {
  if (!plan.timed) {
    const bad = plan.record && plan.record.bad ? `; ${shown(TIMES)} could not be read (${plan.record.bad})` : '';
    return `split by count: no record of part times in ${shown(TIMES)}${bad}`;
  }
  const n = plan.estimated.length;
  return `from the part times of the run at ${plan.record.at} (${shown(TIMES)})${n ? `; ${plural(n, 'part')} not in it ${n === 1 ? 'is' : 'are'} counted at the median, ${seconds(plan.median)}` : ''}`;
}

/* The harness the parts are given, with its counters, in this process. */
function harness() {
  let passed = 0, failures = 0, skipped = 0;
  const pass = (msg) => { passed++; console.log('  ok    ' + msg); };
  const bad = (msg) => { failures++; console.log('  FAIL  ' + msg); };
  const note = (msg) => { skipped++; console.log('  note  ' + msg); };
  /* Where the function calling this one was itself called, as a path under the repository and a line. */
  const callSite = () => {
    const frame = (new Error().stack || '').split('\n')[3] || '';
    const m = frame.match(/\(?([^()\s]+):(\d+):\d+\)?$/);
    return m ? `${path.relative(root, m[1]).split(path.sep).join('/')}:${m[2]}` : frame.trim();
  };
  /* ok() records a check the part has already decided, so it takes the message alone. A condition given to it, in place
     of the message or before it, would pass whatever it holds, so such a call fails and names where it was made. */
  const ok = (...args) => {
    if (args.length === 1 && typeof args[0] === 'string') { pass(args[0]); return; }
    const given = args.map((a) => (typeof a === 'string' ? JSON.stringify(a.slice(0, 120)) : typeof a)).join(', ');
    bad(`ok() takes one message string but was given (${given}) at ${callSite()}`);
  };
  const eq = (got, want, msg) => {
    const g = JSON.stringify(got), w = JSON.stringify(want);
    if (g === w) pass(msg); else bad(`${msg}: got ${g}, want ${w}`);
  };
  const scratch = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'agent-work-plan-check-')));
  /* Nothing a check runs may reach the real home folder: the shared folder (src/files.js) and every other path derived
     from the home folder point into the scratch folder. */
  process.env.AGENT_WORK_PLAN_HOME = path.join(scratch, 'shared-home');
  /* OpenCode's id in use is read from that folder, unless the chat pages set it for the process. */
  delete process.env.AGENT_TOWER_OPENCODE_ID;
  process.env.HOME = process.env.USERPROFILE = path.join(scratch, 'home');
  fs.mkdirSync(process.env.HOME, { recursive: true });
  /* Folders derived from the home folder follow it, and what the real home folder holds of Agent Tower's is compared at
     the end. */
  realHome.isolate();
  let n = 0;
  /** A fresh empty directory for one check, removed with the rest when the suite ends. */
  const tmp = (name = 'd') => { const d = path.join(scratch, `${++n}-${name}`); fs.mkdirSync(d, { recursive: true }); return d; };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  /* Makes the work plan plugin's data folder in Claude Code's configuration folder `config`, where Claude Code's plans
     are. Its name is read from shared/plugin/hooks/claude_data.js. */
  const claudeRule = fs.readFileSync(path.join(root, 'shared', 'plugin', 'hooks', 'claude_data.js'), 'utf8');
  const claudeName = (constant) => claudeRule.match(new RegExp(`^const ${constant} = '([^']+)';$`, 'm'))[1];
  const claudeData = (config) => {
    const d = path.join(config, 'plugins', 'data', claudeName('NAME'));
    fs.mkdirSync(d, { recursive: true });
    return d;
  };
  claudeData.names = { name: claudeName('NAME') };
  return { api: { ok, bad, note, eq, tmp, root, wait, claudeData }, scratch, counts: () => ({ passed, failures, skipped }) };
}

/* The kinds of what keeps this process's event loop going (process.getActiveResourcesInfo()), each with its count, as
   [[kind, n]] in the order they come. */
function resources() {
  const n = new Map();
  for (const r of typeof process.getActiveResourcesInfo === 'function' ? process.getActiveResourcesInfo() : []) n.set(r, (n.get(r) || 0) + 1);
  return [...n];
}

/* test/lib/scan-here.js, where this repository has src/proc-scan.js (the stand-in repositories of the checks of this
   file have none), for runHere() to run the parts' readings of made-up /proc folders in this process: a child that a
   machine busy with the whole suite keeps past its time limit fails a check that is not about it. A part that checks the child
   itself sets `realScans` on the function it exports, and runs with src/proc-scan.js runner() as it is. */
const scans = fs.existsSync(path.join(root, 'src', 'proc-scan.js')) ? require('./lib/scan-here') : null;

/* Runs part `name` with the harness `api`. Resolves to true once it ends (a throw is a FAIL line), false when it has
   not ended within PART_SECONDS; what it does after that prints nothing. */
function runPart(name, api) {
  let timer = null;
  let late = false;
  const limit = new Promise((resolve) => { timer = setTimeout(() => { late = true; resolve(false); }, PART_SECONDS * 1000); });
  const start = (part) => (scans && part.realScans ? scans.realScans(() => part(api)) : part(api));
  const run = Promise.resolve().then(() => start(require(path.join(dir, `${name}.js`))))
    .then(() => true, (e) => { if (!late) api.bad(`${name}.js threw: ${e && e.stack || e}`); return true; });
  return Promise.race([run, limit]).finally(() => clearTimeout(timer));
}

/* The processes a watcher stopped (test/lib/reaper.js left() or sweep()), as a FAIL line says them. */
function stoppedOf(r) {
  const each = (procs) => procs.map((p) => `pid ${p.pid} (${p.command})`).join(', ');
  return `${each(r.procs)}${r.stuck.length ? `; still running after SIGKILL: ${each(r.stuck)}` : ''}`;
}

/* Runs the parts `names` in this process, in that order. `whole`: compare the real home folder at the end, and record
   the times of the parts. `fromRun`: standard input is a pipe from the run that started this process. */
async function runHere(names, { whole, record, fromRun = false }) {
  const h = harness();
  const watcher = await reaper.watch(h.scratch, { parentFd: fromRun ? 0 : null });
  if (watcher.why) h.api.bad(`the watcher that stops what this run leaves running did not start (${watcher.why}), so a run that is killed leaves its parts' processes running`);
  /* Once, before any part loads the modules that read other processes, for every part after it: a part's readers and
     the copies of src/proc-scan.js it loads may outlast it, and a part that has not ended in time is the last to run. */
  if (scans) scans.scanHere();
  const realBefore = whole ? realHome.snapshot() : null;
  const times = {};
  const sourceIds = path.join(process.env.AGENT_WORK_PLAN_HOME, 'source-ids.json');
  /* What the run itself keeps going, which a part found stuck is not said to have: its standard output and error,
     whose handles are made when they are first used. */
  void process.stdout;
  void process.stderr;
  const own = new Map(resources());
  for (let i = 0; i < names.length; i++) {
    const name = names[i];
    console.log(`\n── ${name}`);
    const marked = await watcher.mark();
    const t0 = process.hrtime.bigint();
    if (!(await runPart(name, h.api))) {
      const going = resources().map(([k, c]) => [k, c - (own.get(k) || 0)]).filter(([, c]) => c > 0).map(([k, c]) => `${c} ${k}`);
      const after = names.slice(i + 1);
      h.api.bad(`${name} did not end within ${PART_SECONDS} s, so its run stops here${going.length ? `; its process still had going: ${going.join(', ')}` : ''}`
        + `${after.length ? `; the parts after it did not run: ${after.join(', ')}` : ''}`);
      break;
    }
    /* The chat pages write OpenCode's id to source-ids.json in the shared folder as they activate
       (chat/src/host/source-id.js); left there, it changes the id every part after this one reads. */
    if (fs.existsSync(sourceIds)) {
      h.api.bad(`${name}.js left source-ids.json in the run's shared folder, which changes OpenCode's id for the parts after it`);
      fs.rmSync(sourceIds, { force: true });
    }
    times[name] = Number(process.hrtime.bigint() - t0) / 1e9;
    const left = marked ? await watcher.left(LEFT_GRACE_MS) : null;
    if (left && left.procs.length) h.api.bad(`${name} left ${plural(left.procs.length, 'process', 'processes')} running when it ended, which the run stopped: ${stoppedOf(left)}`);
  }
  const rest = await watcher.sweep();
  if (rest && rest.procs.length) h.api.bad(`after its last part the run still had ${plural(rest.procs.length, 'process', 'processes')} running, which it stopped: ${stoppedOf(rest)}`);
  else if (!rest && watcher.pid) h.api.bad('the watcher that stops what this run leaves running did not answer at the end of the run');
  if (whole) {
    console.log('\n── the real home folder');
    const touched = realHome.changed(realBefore);
    if (touched) h.api.bad(`the run changed the real home folder: ${touched}`);
    else h.api.ok('the run left ~/.agent-tower and Claude Code\'s plugin entries in the real home folder as they were');
    writeRecord(times, names, record);
  }
  try { fs.rmSync(h.scratch, { recursive: true, force: true }); } catch (_) { /* left for the OS */ }
  const { passed, failures, skipped } = h.counts();
  console.log(`\n${passed} passed, ${failures} failed, ${skipped} could not run here`);
  finish(failures ? 1 : 0);
}

/* Runs the shard `shard` ({ ids }) of `count`, number `index`, in a process of its own, printing each part's lines
   together once the part ends. Resolves to what the shard did. */
function runShard(shard, index, count, live) {
  const label = `shard ${index}/${count}`;
  const started = Date.now();
  /* Its standard input is a pipe from this process, which closes once this process has gone, however it went: the
     shard's watcher then ends the shard (test/lib/reaper.js). */
  const child = cp.spawn(process.execPath, [...withFlags(process.execArgv), __filename, '--parts', shard.ids.join(','), '--from-run'],
    { env: startEnv, stdio: ['pipe', 'pipe', 'inherit'] });
  child.stdin.on('error', () => {});
  const state = { label, child, at: null, block: [], since: 0, summary: null, counted: { passed: 0, failed: 0, skipped: 0 }, times: {}, ran: [], failedIn: [],
    overdue: null, lingering: [], output: '' };
  live.add(state);
  /* `watch` ends the shard's process once its part is KILL_GRACE_SECONDS past its limit, which the process would have
     reported had its thread been free; `settle` gives up on its output SETTLE_SECONDS after its summary line or its
     exit (settled(), below). */
  let watch = null;
  let settle = null;
  const arm = () => {
    clearTimeout(watch);
    watch = setTimeout(() => {
      state.overdue = { part: state.at, seconds: Math.round((Date.now() - state.since) / 1000) };
      try { child.kill('SIGKILL'); } catch (_) { /* gone */ }
    }, (PART_SECONDS + KILL_GRACE_SECONDS) * 1000);
  };
  const settling = () => { if (!settle) settle = setTimeout(() => settled(), SETTLE_SECONDS * 1000); };
  let settled = () => {};
  const flushPart = (now) => {
    if (state.at === null) return;
    while (state.block.length && !state.block[state.block.length - 1].trim()) state.block.pop();
    process.stdout.write(`${state.block.join('\n')}\n`);
    state.times[state.at] = (now - state.since) / 1000;
    state.ran.push(state.at);
    state.at = null;
    state.block = [];
  };
  const take = (line) => {
    const now = Date.now();
    const head = /^── (.+)$/.exec(line);
    if (head && shard.ids.includes(head[1])) {
      flushPart(now);
      state.at = head[1];
      state.since = now;
      state.block = ['', line];
      arm();
      return;
    }
    const m = SUMMARY.exec(line);
    if (m) {
      flushPart(now);
      state.summary = { passed: Number(m[1]), failed: Number(m[2]), skipped: Number(m[3]) };
      clearTimeout(watch);
      settling();
      return;
    }
    if (/^ {2}ok {4}/.test(line)) state.counted.passed++;
    else if (/^ {2}FAIL {2}/.test(line)) { state.counted.failed++; if (state.at && !state.failedIn.includes(state.at)) state.failedIn.push(state.at); }
    else if (/^ {2}note {2}/.test(line)) state.counted.skipped++;
    if (state.at === null) { if (line.trim()) process.stdout.write(`${line}\n`); } else state.block.push(line);
  };
  let rest = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    rest += chunk;
    for (let nl = rest.indexOf('\n'); nl >= 0; nl = rest.indexOf('\n')) { take(rest.slice(0, nl).replace(/\r$/, '')); rest = rest.slice(nl + 1); }
  });
  return new Promise((resolve) => {
    let done = false;
    const end = (code, signal, error) => {
      if (done) return;
      done = true;
      clearTimeout(watch);
      clearTimeout(settle);
      live.delete(state);
      if (rest) { take(rest); rest = ''; }
      const result = { label, ids: shard.ids, expected: shard.seconds, seconds: (Date.now() - started) / 1000, times: state.times, failedIn: state.failedIn,
        lingering: state.lingering };
      if (state.summary) { resolve({ ...result, counts: state.summary }); return; }
      /* Ended before its summary line: under the part it was in, or its first part, a FAIL line says how. */
      const over = !error && state.overdue && state.overdue.part === state.at ? state.overdue : null;
      const short = error ? `could not start (${error.message})` : `ended in this part with ${signal ? `signal ${signal}` : `exit code ${code}`}`;
      const how = over
        ? `was stopped in this part after ${over.seconds} s: it had not ended within its time limit of ${PART_SECONDS} s, and the shard's process, whose thread it blocks, could not say so`
        : `${short}, before its summary line`;
      const where = state.at || shard.ids.find((p) => !state.ran.includes(p)) || shard.ids[shard.ids.length - 1];
      const after = shard.ids.slice(shard.ids.indexOf(where) + 1);
      const lines = state.at ? state.block : ['', `── ${where}`];
      while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
      lines.push(`  FAIL  ${label} ${how}${after.length ? `; the parts after it in the shard did not run: ${after.join(', ')}` : ''}`);
      process.stdout.write(`${lines.join('\n')}\n`);
      state.counted.failed++;
      if (!state.failedIn.includes(where)) state.failedIn.push(where);
      resolve({ ...result, counts: state.counted, stopped: over ? `stopped in ${where} at its time limit` : `ended in ${where} with ${short.replace(/^ended in this part with /, '')}` });
    };
    /* Its summary printed, or its process gone, the shard's output should close at once. A process that has not exited
       is ended; output that stays open after it exited is held by a process the shard started, and is let go. */
    settled = () => {
      settle = null;
      if (done) return;
      if (child.exitCode === null && child.signalCode === null) {
        state.lingering.push(`printed its summary line, but its process had not exited ${SETTLE_SECONDS} s later, and was ended`);
        try { child.kill('SIGKILL'); } catch (_) { /* gone */ }
        settling();
        return;
      }
      const who = holdersOf(state.output, { exclude: [process.pid, child.pid] });
      state.lingering.push(`exited, but its output was still open ${SETTLE_SECONDS} s later: a process it started holds it`
        + `${who && who.length ? ` (${who.map((p) => `pid ${p.pid}${p.command ? ` (${p.command})` : ''}`).join(', ')})` : ''}`);
      try { child.stdout.destroy(); } catch (_) { /* closed */ }
      end(child.exitCode, child.signalCode, null);
    };
    child.on('error', (e) => end(null, null, e));
    /* The shard's end of its output, which a process it starts with that output inherits. */
    child.on('spawn', () => { state.output = descriptorOf(child.pid, 1); });
    child.on('exit', () => settling());
    child.on('close', (code, signal) => end(code, signal, null));
  });
}

/* Runs the parts `names` in `count` shards side by side. `whole`: compare the real home folder and record the times. */
async function runSplit(names, count, { whole, record }) {
  const plan = planOf(names, count, record);
  const used = plan.shards.filter((s) => s.ids.length);
  console.log(`test/check.js: ${plural(names.length, 'part')} in ${used.length} shards run side by side, ${howSplit(plan)}`);
  const realBefore = whole ? realHome.snapshot() : null;
  const live = new Set();
  let stopping = '';
  /* A signal goes on to the shards, whose ends are then printed as any other; a second one ends this run at once. */
  const onSignal = (sig) => {
    if (stopping) process.exit(1);
    stopping = sig;
    for (const s of live) { try { s.child.kill(sig); } catch (_) { /* gone */ } }
  };
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);
  const results = await Promise.all(used.map((s, i) => runShard(s, i + 1, used.length, live)));
  let passed = 0, failed = 0, skipped = 0;
  const times = {};
  console.log('\n── shards');
  for (const r of results) {
    passed += r.counts.passed; failed += r.counts.failed; skipped += r.counts.skipped;
    Object.assign(times, r.times);
    const expected = plan.timed ? ` (expected ${about(r.expected)})` : '';
    const stopped = r.stopped ? `; ${r.stopped}` : '';
    const where = r.failedIn.length ? `; FAIL lines in ${r.failedIn.join(', ')}` : '';
    console.log(`  ${r.label}: ${plural(r.ids.length, 'part')}, ${r.counts.passed} passed, ${r.counts.failed} failed, ${r.counts.skipped} could not run here, in ${seconds(r.seconds)}${expected}${stopped}${where}`);
  }
  for (const r of results) for (const l of r.lingering) { failed++; console.log(`  FAIL  ${r.label} ${l}`); }
  if (whole) {
    console.log('\n── the real home folder');
    const touched = realHome.changed(realBefore);
    if (touched) { failed++; console.log(`  FAIL  the run changed the real home folder: ${touched}`); } else { passed++; console.log('  ok    the run left ~/.agent-tower and Claude Code\'s plugin entries in the real home folder as they were'); }
    writeRecord(times, names, record);
  }
  console.log(`\n${passed} passed, ${failed} failed, ${skipped} could not run here`);
  finish(failed ? 1 : 0);
}

(async () => {
  const all = fs.readdirSync(dir).filter((x) => x.endsWith('.js')).sort().map((f) => f.slice(0, -3));
  if (PARTS !== null) {
    const names = PARTS.split(',').filter(Boolean);
    const unknown = names.filter((p) => !all.includes(p));
    if (unknown.length) usage(`--parts names no part of test/parts/: ${unknown.join(', ')}`);
    return runHere(names, { whole: false, record: null, fromRun: FROM_RUN });
  }
  const names = all.filter((p) => !only || `${p}.js`.includes(only));
  const given = SHARDS !== null ? SHARDS : (!only && process.env.AGENT_TOWER_CHECK_SHARDS) || '';
  if (given !== '' && !/^[1-9]\d*$/.test(String(given).trim())) usage(`the number of shards must be a whole number from 1 (${given})`);
  const count = given !== '' ? Number(String(given).trim()) : only ? 1 : 4;
  const record = readRecord(TIMES);
  if (SHARD !== null) {
    const m = /^\s*([1-9]\d*)\/([1-9]\d*)\s*$/.exec(SHARD);
    if (!m || Number(m[1]) > Number(m[2])) usage(`--shard takes <index>/<count>, an index from 1 to the count (${SHARD})`);
    const plan = planOf(names, Number(m[2]), record);
    const shard = plan.shards[Number(m[1]) - 1];
    console.log(`test/check.js: shard ${m[1]}/${m[2]} of ${plural(names.length, 'part')}, ${howSplit(plan)}`);
    return runHere(shard ? shard.ids : [], { whole: false, record: null });
  }
  if (PLAN) {
    const plan = planOf(names, count, record);
    const used = plan.shards.filter((s) => s.ids.length);
    console.log(`${plural(names.length, 'part')} in ${used.length} shards, ${howSplit(plan)}`);
    used.forEach((s, i) => console.log(`  shard ${i + 1}/${used.length}: ${plural(s.ids.length, 'part')}${plan.timed ? `, ${about(s.seconds)}` : ''}: ${s.ids.join(' ')}`));
    return finish(0);
  }
  if (count === 1 || names.length <= 1) return runHere(names, { whole: !only, record });
  return runSplit(names, count, { whole: !only, record });
})();
