// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The steps of the core window test and which of them run. ui.js opens its windows one after another; the steps of a
 * window share it and run in their order, and a step that uses what an earlier one left says so with needs('<that
 * step>'). A run given a regular expression of step names (AGENT_TOWER_UI_STEPS) takes the steps it matches and, in
 * their places before them, the steps those need, followed through. With no expression every step runs.
 *
 * Each step is a file of its own in steps/, named after it (steps/<name>.js), which exports
 *   order    its place in the run: a number, no two steps with the same
 *   window   the window of ui.js it runs in, one of WINDOWS, which are in the order ui.js opens them
 *   needs    the earlier steps it needs, by name: the steps its needs('…') calls name, in their order
 *   run      run(context), the step itself
 * ui.js runs the steps of a window where it calls stepFiles.window('<window>', <context>) (runner() below), and opens a
 * window of a block of its own only when stepFiles.wanted('<window>'), some step of that window being picked. A
 * step's run() is `with (context) return (async () => { 'use strict'; <its body> })();`: the context is ui.js's
 * stepContext (or, in a block of its own, an object over it with that block's names), a getter for each name of ui.js
 * the steps use and a setter for those it declares with let, so the body reads and sets ui.js's own variables as it
 * did when it was written there, the frame showSessions() has just found and the answer an earlier step sent among
 * them. The with statement is why a step's file has no 'use strict' at its top; its body is strict all the same.
 *
 * convert-steps.js moves a step written the older way, `await step('<name>', async () => { … });` in ui.js, into its
 * file; namesIn() and needsIn() read the steps of a script written so.
 */
const fs = require('fs');
const path = require('path');

/* The folder of the steps' files, and the windows of ui.js in the order it opens them. */
const DIR = path.join(__dirname, '..', 'steps');
const WINDOWS = ['alone', 'main', 'restricted', 'cc-earlier', 'codex'];
const KEYS = ['order', 'window', 'needs', 'run'];

const STEP = /^\s*await step\('((?:[^'\\]|\\.)*)', async/;
const unquote = (s) => s.replace(/\\(.)/g, '$1');

/* The names of the steps of the script at `file`, in their order: the string each `await step('…', async` line opens. */
function namesIn(file) {
  return fs.readFileSync(file, 'utf8').split('\n').map((l) => STEP.exec(l)).filter(Boolean).map((m) => unquote(m[1]));
}

/* Each step's needs('…') calls, from its line to the next step's: { step: [steps it needs] }. */
function needsIn(file) {
  const out = {};
  let at = '';
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = STEP.exec(line);
    if (m) { at = unquote(m[1]); continue; }
    if (!at) continue;
    for (const n of line.matchAll(/\bneeds\('((?:[^'\\]|\\.)*)'\)/g)) (out[at] = out[at] || []).push(unquote(n[1]));
  }
  return out;
}

/* The steps whose files are in `dir`, by name, in their order: { name, order, window, needs, run, keys }, `keys` the
   names the file exports. Throws, naming the file, for one this cannot run. */
function load(dir = DIR) {
  const list = [];
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort() : [];
  for (const f of files) {
    const m = require(path.join(dir, f));
    const bad = (why) => { throw new Error(`test/vscode/steps/${f} ${why}`); };
    if (!m || typeof m !== 'object') bad('exports no object');
    if (typeof m.order !== 'number' || !Number.isFinite(m.order)) bad('has no order, a number');
    if (typeof m.window !== 'string' || !m.window) bad('has no window, the name of one');
    if (!Array.isArray(m.needs) || m.needs.some((x) => typeof x !== 'string')) bad('has no needs, a list of step names');
    if (typeof m.run !== 'function') bad('has no run()');
    list.push({ name: f.slice(0, -3), order: m.order, window: m.window, needs: m.needs, run: m.run, keys: Object.keys(m) });
  }
  list.sort((a, b) => a.order - b.order || (a.name < b.name ? -1 : 1));
  return Object.fromEntries(list.map((s) => [s.name, s]));
}

/** The steps of the files in `dir`, in their order, and the steps each needs: { names, needs }, `needs` only for the
    steps that need some, as needsIn() gives it. */
function table(dir = DIR) {
  const steps = Object.values(load(dir));
  return { names: steps.map((s) => s.name), needs: Object.fromEntries(steps.filter((s) => s.needs.length).map((s) => [s.name, [...s.needs]])) };
}

/* The set of step names to run, or null for every step: those `only` (a RegExp, or null) matches, with what they need. */
function chosen({ names, only = null, needs = {} }) {
  if (!only) return null;
  const out = new Set();
  const add = (x) => { if (out.has(x)) return; out.add(x); for (const y of needs[x] || []) add(y); };
  for (const x of names.filter((n) => only.test(n))) add(x);
  return out;
}

/* The steps `needs` names that are not steps of `names`. */
function unknown({ names, needs = {} }) {
  const have = new Set(names);
  return [...new Set(Object.values(needs).flat())].filter((x) => !have.has(x));
}

/*
 * What runs the steps' files in ui.js: window(label, context) runs the steps of that window in their order, each
 * through step(name, fn) of ui.js, which leaves out a step `picked` (a Set, or null for all) does not have, and gives
 * each run() `context`; wanted(label) says whether some step of that window is picked.
 */
function runner({ step, picked = null, steps = load() }) {
  const of = (label) => {
    if (!WINDOWS.includes(label)) throw new Error(`stepFiles: ${label} is not a window of ui.js (${WINDOWS.join(', ')})`);
    return Object.values(steps).filter((s) => s.window === label);
  };
  return {
    window: async (label, context) => { for (const s of of(label)) await step(s.name, () => s.run(context)); },
    wanted: (label) => !picked || of(label).some((s) => picked.has(s.name)),
  };
}

/* What is wrong with the steps' files, as one line each: two steps with one order, a window that is none of WINDOWS
   or comes, in the steps' order, after one ui.js opens later, a need that is no step or not an earlier one, and a name
   a file exports that is none of KEYS. */
function problems(steps = load()) {
  const out = [];
  const list = Object.values(steps);
  const byOrder = new Map();
  for (const s of list) byOrder.set(s.order, [...(byOrder.get(s.order) || []), s.name]);
  for (const [order, names] of byOrder) if (names.length > 1) out.push(`${names.join(', ')} have the same order ${order}`);
  let last = null;
  for (const s of list) {
    const w = WINDOWS.indexOf(s.window);
    if (w < 0) out.push(`${s.name} runs in the window ${s.window}, which is none of ${WINDOWS.join(', ')}`);
    else if (last && w < WINDOWS.indexOf(last.window)) out.push(`${s.name} runs in the window ${s.window} after ${last.name}, of the window ${last.window}, which ui.js opens later`);
    if (w >= 0) last = s;
    for (const n of s.needs) {
      if (!steps[n]) out.push(`${s.name} needs ${n}, which is no step`);
      else if (steps[n].order >= s.order) out.push(`${s.name} needs ${n}, which comes after it`);
    }
    for (const k of s.keys) if (!KEYS.includes(k)) out.push(`${s.name} exports ${k}, which is none of ${KEYS.join(', ')}`);
  }
  return out;
}

module.exports = { DIR, WINDOWS, KEYS, namesIn, needsIn, load, table, chosen, unknown, runner, problems };
