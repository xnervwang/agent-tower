// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The steps of test/vscode/chat/run.js and which of them to take. The steps share one window and run in their order,
 * and a step can rely on what one before it left: a conversation with messages in it, or tabs it opened.
 *
 * Each step has a file of its own in steps/, named after it (steps/<name>.js), which exports
 *   order    its place in the run: a number, no two steps with the same
 *   needs    the earlier steps it relies on, by name
 *   runs     the backends it runs on, 'fake' and 'real'; onlyPicked: true when it runs only where
 *            AGENT_TOWER_CHAT_UI_STEPS picks it
 *   run      run(context), the step itself, given the names of run.js it uses (runner() below)
 * or, for a step whose code is in run.js, at its step('<name>'), inline: true in place of runs and run. Adding a step
 * is adding its file, its lib/ file and its feature in features/; convert-steps.js moves a step written the older way,
 * as a line in run.js and an entry in a table here, into its file, and steps.test.js checks the files.
 *
 * AGENT_TOWER_CHAT_UI_STEPS holds a regular expression of step names; the steps it matches run, together with every step
 * they rely on through NEEDS. Left empty, every step runs. A run with --restricted, --steward or --title-order is one
 * step of its own, named after that option.
 */
const fs = require('fs');
const path = require('path');

/* The folder of the steps' files, and the backends a step can run on. */
const DIR = path.join(__dirname, '..', 'steps');
const BACKENDS = ['fake', 'real'];
const KEYS = ['order', 'needs', 'runs', 'onlyPicked', 'run', 'inline'];

/* The steps whose files are in `dir`, by name, in their order: { name, order, needs, runs, onlyPicked, inline, run,
   keys }, `keys` the names the file exports. Throws, naming the file, for one this cannot run. */
function load(dir = DIR) {
  const steps = [];
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort() : [];
  for (const f of files) {
    const m = require(path.join(dir, f));
    const bad = (why) => { throw new Error(`test/vscode/chat/steps/${f} ${why}`); };
    if (!m || typeof m !== 'object') bad('exports no object');
    if (typeof m.order !== 'number' || !Number.isFinite(m.order)) bad('has no order, a number');
    if (!Array.isArray(m.needs) || m.needs.some((x) => typeof x !== 'string')) bad('has no needs, a list of step names');
    if (m.inline) {
      if (m.run !== undefined || m.runs !== undefined) bad('is started in run.js (inline), so it has no run() or runs');
    } else {
      if (typeof m.run !== 'function') bad('has no run() and is not inline');
      if (!Array.isArray(m.runs) || !m.runs.length || m.runs.some((r) => !BACKENDS.includes(r))) bad(`has no runs, a list of ${BACKENDS.join(' and ')}`);
    }
    steps.push({ name: f.slice(0, -3), order: m.order, needs: m.needs, runs: m.runs || null, onlyPicked: !!m.onlyPicked,
      inline: !!m.inline, run: m.run || null, keys: Object.keys(m) });
  }
  steps.sort((a, b) => a.order - b.order || (a.name < b.name ? -1 : 1));
  return Object.fromEntries(steps.map((s) => [s.name, s]));
}

const STEPS = load();

/* Each step of the run without those options, in order, with the earlier steps it relies on. Behind the fake
   backend only fake-chat's turns record context use and cost: opencode's answer shows those figures, and rewind and
   fork check them on the turns drawn again. compact checks the plan bar, which shows only once plan has added its
   row, and a conversation with no message is not listed, so sessions needs opencode's turn. */
const NEEDS = Object.fromEntries(Object.values(STEPS).map((s) => [s.name, s.needs]));
/* The step that makes the conversation the others work in; it runs whenever any step of NEEDS runs. */
const BASE = ['new-conversation'];
const RUNS = ['restricted', 'steward', 'title-order'];

/*
 * The steps the run `run` takes for `pattern`, the text of AGENT_TOWER_CHAT_UI_STEPS; `run` is one of RUNS, or ''
 * for the run whose steps are in NEEDS. Null when every step runs, otherwise a Set of names, empty when none of this
 * run's steps matches: the vscode workflow gives the same pattern to Agent Tower's own window test, whose steps have
 * other names. Throws when the pattern is not a regular expression.
 */
function chosen(pattern, run = '') {
  if (!pattern) return null;
  let re;
  try { re = new RegExp(pattern); } catch (e) { throw new Error(`AGENT_TOWER_CHAT_UI_STEPS is not a regular expression: ${e.message}`); }
  if (run) return new Set(re.test(run) ? [run] : []);
  const out = new Set();
  const add = (x) => { if (out.has(x)) return; out.add(x); for (const y of NEEDS[x]) add(y); };
  for (const x of Object.keys(NEEDS)) if (re.test(x)) add(x);
  if (out.size) for (const x of BASE) add(x);
  return new Set(Object.keys(NEEDS).filter((x) => out.has(x)));
}

/* Entries of NEEDS that are not steps, or that come after the step that needs them. */
function outOfStep() {
  const names = Object.keys(NEEDS);
  return names.flatMap((x) => NEEDS[x].filter((y) => !names.includes(y) || names.indexOf(y) >= names.indexOf(x)).map((y) => `${x} needs ${y}`));
}

/*
 * What runs run.js's steps that have files with a run(): before(name) runs those that come before the step `name` and
 * have not run yet, rest() all those left. Each runs on the backends of its runs (`real` says which this run has), only
 * where `picked` has it when it is onlyPicked, and when step(name) of run.js, awaited, resolves to true, once it has put
 * back what the step before left (lib/step-reset.js); its run() is given `context`.
 */
function runner({ step, real, picked, context, steps = STEPS }) {
  const files = Object.values(steps).filter((s) => !s.inline);
  let next = 0;
  const upTo = async (below) => {
    while (next < files.length && (below === null || files[next].order < below)) {
      const s = files[next++];
      if (!s.runs.includes(real ? 'real' : 'fake')) continue;
      if (s.onlyPicked && !(picked && picked.has(s.name))) continue;
      if (await step(s.name)) await s.run(context);
    }
  };
  return {
    before: (name) => {
      if (!steps[name]) throw new Error(`stepFiles.before('${name}') names no step of test/vscode/chat/steps/`);
      return upTo(steps[name].order);
    },
    rest: () => upTo(null),
  };
}

/* What is wrong with the steps' files, as one line each: two steps with one order, a need that is no step or not an
   earlier one, a base step that is missing, and a name a file exports that is none of KEYS. */
function problems(steps = STEPS) {
  const out = [];
  const list = Object.values(steps);
  const byOrder = new Map();
  for (const s of list) byOrder.set(s.order, [...(byOrder.get(s.order) || []), s.name]);
  for (const [order, names] of byOrder) if (names.length > 1) out.push(`${names.join(', ')} have the same order ${order}`);
  for (const s of list) {
    for (const n of s.needs) {
      if (!steps[n]) out.push(`${s.name} needs ${n}, which is no step`);
      else if (steps[n].order >= s.order) out.push(`${s.name} needs ${n}, which comes after it`);
    }
    for (const k of s.keys) if (!KEYS.includes(k)) out.push(`${s.name} exports ${k}, which is none of ${KEYS.join(', ')}`);
  }
  for (const x of BASE) if (!steps[x]) out.push(`the base step ${x} has no file`);
  return out;
}

module.exports = { NEEDS, BASE, RUNS, STEPS, DIR, BACKENDS, chosen, outOfStep, load, runner, problems };
