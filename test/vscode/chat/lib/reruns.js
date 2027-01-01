// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * After the chat window test's summary line, each step that had a failed check runs once more alone: run.js again,
 * with AGENT_TOWER_CHAT_UI_STEPS naming that step (so it runs with the steps it needs), the run's own options, the
 * package and VS Code the run used, a results folder of its own under <out>/rerun, and no reruns of its own. The
 * failures are then sorted: a step that passed alone failed only in the company of the steps around it (something
 * they left, or a moment that came out otherwise), and one that fails alone too fails by itself. A failure before the
 * first step, a step past the limit, and a step that alone ran no check of its own are said apart, as not run alone:
 * the checks of the steps it needs count for nothing, and a step that says it was not run ("<step>: …; not run", as one
 * given no corpus says) ran none whatever it printed. Only what fails alone or was not run alone fails the run.
 *
 * A step whose time alone, by the step times (aloneSeconds()), is above MOST_ALONE is not run alone here: on this
 * machine it would hold up the end of the run. Its entry of notRerun says why and keeps, in `elsewhere`, what another
 * machine needs to run it alone, which test/vscode/full-plan.js --reruns-from makes into a segment of a plan. A step
 * with no time runs alone here as before.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const SUMMARY = /^VS Code window: (\d+) passed, (\d+) failed, (\d+) skipped/gm;
/* Options of the run that a step run alone does not take, with the value each takes. */
const DROP = { '--out': 1, '--shard': 1, '--shard-times': 1, '--reruns': 1, '--within': 1, '--vsix': 1, '--vscode': 1, '--plan': 0,
  '--plan-file': 1, '--segment': 1 };

/** The counts of the last summary line in `text`, or null when it has none. */
function summaryOf(text) {
  let last = null;
  for (const m of String(text || '').matchAll(SUMMARY)) last = { passed: Number(m[1]), failed: Number(m[2]), skipped: Number(m[3]) };
  return last;
}

/** What the first FAIL line of `text` says, or ''. */
function firstFail(text) {
  const m = /^ {2}FAIL {2}(.*)$/m.exec(String(text || ''));
  return m ? m[1] : '';
}

/* The line a step of the chat window test begins with (run.js), its name in the first group. */
const STEP_HEAD = /^ {2}step {2}(.+)$/;
const CHECK = /^ {2}(ok {4}|FAIL {2}|skip {2})/;

/** What step `step` did itself in `text`, what a run printed: how many check lines ("  ok", "  FAIL", "  skip") come
    between its head (`head`, a pattern with the step's name in its first group) and the next step's, how many of them
    passed, and `notRun`, a note of its there saying it was not run ("<step>: …; not run", "<step>: not run here …"), or
    ''. null when no step of that name began. */
function ownOf(text, step, head = STEP_HEAD) {
  const said = new RegExp(`^ {2}note {2}${String(step).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: (?:.*; )?not run\\b`);
  let here = false, began = false, checks = 0, passed = 0, notRun = '';
  for (const line of String(text || '').split(/\r?\n/)) {
    const h = head.exec(line);
    if (h) { here = h[1].trim() === step; began = began || here; continue; }
    if (!here) continue;
    const c = CHECK.exec(line);
    if (c) { checks++; if (c[1].startsWith('ok')) passed++; } else if (!notRun && said.test(line)) notRun = line.replace(/^ {2}note {2}/, '');
  }
  return began ? { checks, passed, notRun } : null;
}

/** The command line of run.js for a step run alone: `argv` of the run without the options in DROP, then the results
    folder `out`, the package `vsix`, the VS Code `exe` when there is one, and no reruns. */
function argsFor(argv, { out, vsix, exe }) {
  const kept = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] in DROP) { i += DROP[argv[i]]; continue; }
    kept.push(argv[i]);
  }
  return [...kept, '--out', out, '--vsix', vsix, ...(exe ? ['--vscode', exe] : []), '--reruns', '0'];
}

/** A pattern of AGENT_TOWER_CHAT_UI_STEPS that names the step `name` alone. */
function pattern(name) {
  return `^${String(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`;
}

/** The environment of run.js for the step `name` run alone: `env` with AGENT_TOWER_CHAT_UI_STEPS naming it, and no
    shard. */
function envFor(env, name) {
  const out = { ...env, AGENT_TOWER_CHAT_UI_STEPS: pattern(name) };
  delete out.AGENT_TOWER_CHAT_UI_SHARD;
  delete out.AGENT_TOWER_CHAT_UI_SHARD_TIMES;
  return out;
}

/** Runs `script` with `args` and `env`, what it prints going to <dir>.txt; one that has not ended after `limitMs` is
    stopped. Resolves to { status, text, file }, `status` null when it was stopped by a signal. */
function spawnRun({ script, args, env, dir, limitMs = 45 * 60 * 1000 }) {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(path.dirname(dir), { recursive: true });
    const file = `${dir}.txt`;
    const fd = fs.openSync(file, 'w');
    let child;
    try { child = cp.spawn(process.execPath, [script, ...args], { env, stdio: ['ignore', fd, fd] }); } catch (e) { fs.closeSync(fd); reject(e); return; }
    let done = false;
    const timer = setTimeout(() => {
      try { child.kill('SIGTERM'); } catch (_) { /* gone */ }
      setTimeout(() => { try { child.kill('SIGKILL'); } catch (_) { /* gone */ } }, 30000).unref();
    }, limitMs);
    const end = (e, code) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { fs.closeSync(fd); } catch (_) { /* closed */ }
      if (e) reject(e); else resolve({ status: code, text: fs.readFileSync(file, 'utf8'), file });
    };
    child.on('error', (e) => end(e));
    child.on('close', (code) => end(null, code));
  });
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const minutes = (s) => `${Math.round(s / 60)} min`;

/* The most seconds a step may take alone, by the step times, to run alone in the run that failed it. */
const MOST_ALONE = 10 * 60;

/** The seconds `step` takes alone: its time in `times` (seconds by step name) and those of the steps it needs, followed
    through `needs` (an object of step name to the names it needs), a step it needs with no time counting nothing.
    null when `times` has no time for `step` itself. */
function aloneSeconds(step, times, needs = {}) {
  const t = (n) => (times && typeof times[n] === 'number' && times[n] >= 0 ? times[n] : null);
  if (t(step) === null) return null;
  const seen = new Set();
  const add = (n) => { if (seen.has(n)) return; seen.add(n); for (const m of (needs && needs[n]) || []) add(m); };
  add(step);
  return [...seen].reduce((sum, n) => sum + (t(n) || 0), 0);
}

/**
 * Runs alone each step of `failed` (a Map of step name to its failed checks, in the order they failed), up to `limit`
 * of them, with `spawnOne(step, n, dir)`, which resolves to { status, text, file } of run.js run with the step alone,
 * its results in `dir` (<out>/rerun/<n>-<step>). `say(line)` hears each one start, and `read(text)` gives the counts of
 * the summary line in what a step alone printed (summaryOf() by default; the core window test's lib/reruns.js reads its
 * own), `own(text, step)` what the step did itself there (ownOf() by default; the core window test's heads its steps
 * otherwise). A step passes alone only with a passed check of its own and no note that it was not run. `seconds(step)`
 * gives the step's time alone (aloneSeconds()), or null when it has none; one above `most` is not run alone, and
 * `elsewhere(step)` gives what another machine needs to run it ({ runner, args }), which its entry of notRerun keeps with
 * its name, pattern and seconds. Resolves to { passedAlone, failsAlone, notRerun }.
 */
async function rerunAll({ failed, limit, out, spawnOne, say = () => {}, read = summaryOf, own = (text, step) => ownOf(text, step), seconds = () => null, most = MOST_ALONE,
  elsewhere = () => ({}) }) {
  const got = { passedAlone: [], failsAlone: [], notRerun: [] };
  const steps = [...failed.keys()].filter((s) => s !== 'start');
  if (failed.has('start')) got.notRerun.push({ step: 'start', failedInRun: failed.get('start'), why: 'it failed before the first step, which cannot run alone' });
  const took = new Map(steps.map((s) => { let v = null; try { v = seconds(s); } catch (_) { v = null; } return [s, typeof v === 'number' && v >= 0 ? v : null]; }));
  const tooLong = (s) => took.get(s) !== null && took.get(s) > most;
  const here = Math.min(limit, steps.filter((s) => !tooLong(s)).length);
  let n = 0;
  for (const step of steps) {
    const failedInRun = failed.get(step);
    if (tooLong(step)) {
      const t = Math.round(took.get(step));
      got.notRerun.push({ step, failedInRun, seconds: t, why: `about ${minutes(t)} alone by the step times, more than ${minutes(most)}: it runs alone on another machine (test/vscode/full-plan.js --reruns-from)`,
        elsewhere: { ...(elsewhere(step) || {}), step, pattern: pattern(step), seconds: t } });
      continue;
    }
    if (n >= limit) { got.notRerun.push({ step, failedInRun, why: `more than ${limit} steps failed, and only the first ${limit} run alone` }); continue; }
    n++;
    const dir = path.join(out, 'rerun', `${String(n).padStart(2, '0')}-${step.replace(/[^\w.-]/g, '_')}`);
    say(`  rerun  ${step} runs alone (${n} of ${here}), its results in ${dir}`);
    let r;
    try { r = await spawnOne(step, n, dir); } catch (e) {
      got.failsAlone.push({ step, failedInRun, why: `it could not be started: ${e && e.message || e}`, file: '' });
      continue;
    }
    const alone = read(r.text);
    const file = r.file || `${dir}.txt`;
    if (!alone) got.failsAlone.push({ step, failedInRun, why: 'it ended before its summary line', file });
    else if (alone.failed > 0) {
      const first = firstFail(r.text);
      got.failsAlone.push({ step, failedInRun, alone, why: `${alone.failed} failed alone${first ? `; first: ${first}` : ''}`, file });
    } else if (r.status !== 0) got.failsAlone.push({ step, failedInRun, alone, why: `it ended with exit status ${r.status} although none of its checks failed`, file });
    else if (!alone.passed) got.notRerun.push({ step, failedInRun, why: 'alone it ran no check', file });
    else {
      const mine = own(r.text, step);
      const others = `the ${plural(alone.passed, 'check')} that passed came from the steps it needs`;
      if (!mine) got.notRerun.push({ step, failedInRun, alone, why: `alone it did not begin; ${others}`, file });
      else if (mine.notRun) got.notRerun.push({ step, failedInRun, alone, why: `alone it was not run (${mine.notRun})`, file });
      else if (!mine.passed) got.notRerun.push({ step, failedInRun, alone, why: `alone it ran no check of its own; ${others}`, file });
      else got.passedAlone.push({ step, failedInRun, alone, file });
    }
  }
  return got;
}

/** 1 when a step failed alone or was not run alone, else 0. */
function exitCode(got) {
  return got.failsAlone.length || got.notRerun.length ? 1 : 0;
}

/** The lines that report `got`, ending with one that counts each kind and starts with `label`. */
function lines(got, { out, label = 'VS Code window' }) {
  const at = (r) => (r.file ? `, ${r.file}` : '');
  return [
    `  rerun  each step with a failed check ran again alone, with the steps it needs, in a window of its own (${path.join(out, 'rerun')})`,
    ...got.passedAlone.map((r) => `  rerun  passed alone: ${r.step} (${plural(r.failedInRun, 'check')} failed in the run; alone ${r.alone.passed} passed)${at(r)}`),
    ...got.failsAlone.map((r) => `  rerun  fails alone: ${r.step} (${r.why})${at(r)}`),
    ...got.notRerun.map((r) => `  rerun  not run alone: ${r.step} (${r.why})${at(r)}`),
    '',
    `${label} after the reruns: ${got.passedAlone.length} passed alone, ${got.failsAlone.length} fails alone, ${got.notRerun.length} not run alone`,
  ];
}

module.exports = { MOST_ALONE, summaryOf, firstFail, ownOf, argsFor, pattern, envFor, spawnRun, aloneSeconds, rerunAll, exitCode, lines };
