// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * After the window test's summary line, each step that had a failed check runs once more alone, as the chat window
 * test's do (test/vscode/chat/lib/reruns.js, whose sorting and report this takes): run.js again, with
 * AGENT_TOWER_UI_STEPS naming that step (so it runs with the steps it needs), the run's own options, --look among them,
 * the VS Code the run used, a results folder of its own under <out>/rerun, and no reruns of its own. A step that passed
 * alone failed only in the company of the steps around it, and one that fails alone too fails by itself; a failure
 * before the first step, a step past the limit, and a step that alone ran no check of its own are said apart, as not run
 * alone.
 * What they did goes into <out>/reruns.json. The run's exit status stays the one its own steps gave.
 */
const fs = require('fs');
const path = require('path');
const chat = require('../chat/lib/reruns');
const { HEAD } = require('./stage');

const SUMMARY = /^(?:VS Code window|look run): (\d+) passed, (\d+) failed, (\d+) notes/gm;
/* Options of the run that a step run alone does not take, with the number of values each takes. */
const DROP = { '--out': 1, '--vscode': 1, '--shard': 1, '--shard-times': 1, '--reruns': 1, '--within': 1, '--plan': 0, '--plan-file': 1, '--segment': 1 };

/** The counts of the last summary line of the window test in `text`, or null when it has none. */
function summaryOf(text) {
  let last = null;
  for (const m of String(text || '').matchAll(SUMMARY)) last = { passed: Number(m[1]), failed: Number(m[2]), notes: Number(m[3]) };
  return last;
}

/** The command line of run.js for a step run alone: `argv` of the run, the .vsix and the segment's options among it,
    without the options in DROP, then the results folder `out`, the VS Code `exe` when there is one, and no reruns. */
function argsFor(argv, { out, exe }) {
  const kept = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] in DROP) { i += DROP[argv[i]]; continue; }
    kept.push(argv[i]);
  }
  return [...kept, '--out', out, ...(exe ? ['--vscode', exe] : []), '--reruns', '0'];
}

/** The environment of run.js for the step `name` run alone: `env` with AGENT_TOWER_UI_STEPS naming it, and no shard
    and no reruns. */
function envFor(env, name) {
  const out = { ...env, AGENT_TOWER_UI_STEPS: chat.pattern(name) };
  for (const k of ['AGENT_TOWER_UI_SHARD', 'AGENT_TOWER_UI_SHARD_TIMES', 'AGENT_TOWER_UI_RERUNS']) delete out[k];
  return out;
}

/** chat.rerunAll() reading the window test's summary lines, and its steps by their heads (`── <name>`). */
function rerunAll(o) {
  return chat.rerunAll({ ...o, read: summaryOf, own: (text, step) => chat.ownOf(text, step, HEAD) });
}

/** The lines that report `got`, the last one starting as the run's summary line does: look run with --look. */
function lines(got, { out, look = false }) {
  return chat.lines(got, { out, label: look ? 'look run' : 'VS Code window' });
}

/**
 * Runs alone each step of `failed` (a Map of step name to its failed checks, as lib/stage.js windowStage() fills it), up
 * to `limit` of them, each as `script` (run.js) with argsFor(`argv`) and envFor(`env`), through `spawnRun`
 * (chat.spawnRun() by default); `say(line)` hears each line of the report. A step whose `seconds(step)` is above `most`
 * is not run alone, and keeps what `elsewhere(step)` gives (chat.rerunAll()). Writes <out>/reruns.json and resolves to
 * { passedAlone, failsAlone, notRerun }, or to null when nothing failed or `limit` is not above 0.
 */
async function afterStage({ failed, limit, argv, out, exe, script, env = process.env, look = false, say = () => {}, spawnRun = chat.spawnRun,
  seconds = () => null, most = chat.MOST_ALONE, elsewhere = () => ({}) }) {
  if (!failed || !failed.size || !(limit > 0)) return null;
  const spawnOne = (name, n, dir) => spawnRun({ script, dir, env: envFor(env, name), args: argsFor(argv, { out: dir, exe }) });
  say('');
  const got = await rerunAll({ failed, limit, out, spawnOne, say, seconds, most, elsewhere });
  for (const line of lines(got, { out, look })) say(line);
  try { fs.writeFileSync(path.join(out, 'reruns.json'), `${JSON.stringify(got, null, 2)}\n`); } catch (e) { say(`  note  reruns.json was not written: ${e.message}`); }
  return got;
}

module.exports = { summaryOf, argsFor, envFor, rerunAll, lines, afterStage, aloneSeconds: chat.aloneSeconds };
