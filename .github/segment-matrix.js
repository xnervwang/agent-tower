// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Usage (in a workflow): node .github/segment-matrix.js --os <os input> [--steps <steps input>]
 *                        node .github/segment-matrix.js --plan <plan.json> --segments <segments input>
 *
 * For vscode.yml run by hand with its segments input, which runs segments of a plan of a whole run of the window tests
 * (test/vscode/full-plan.js) in place of the run and chat jobs. The first form prints the system a plan is made for,
 * linux, win32 or darwin, from the runner the os input names; the segments run on that one runner, so all is refused,
 * and so is a steps input beside them: a segment names its steps itself. The second form prints, as JSON on one line,
 * the list the segment job's matrix takes from a plan made for that system: { name, runner } for each segment the
 * input names, separated by commas, in the order it names them and each once, or for each segment of the plan with
 * all. A name the plan does not have is refused, with the names it has. Either form says why it refuses on standard
 * error, as an error annotation where GITHUB_ACTIONS is true, and exits with 2.
 */
const fs = require('fs');

/* The system of a plan for each runner the os input offers. */
const SYSTEMS = { 'ubuntu-latest': 'linux', 'macos-latest': 'darwin', 'windows-latest': 'win32' };
/* The word of the segments input that names every segment of the plan. */
const ALL = 'all';

/** The system of a plan for the runner `os` names, with the steps input `steps`; throws, saying why, for none. */
function system(os, steps = '') {
  const s = SYSTEMS[String(os || '').trim()];
  if (!s) {
    throw new Error(`the segments run on one system, and os is ${JSON.stringify(os || '')}: choose ${Object.keys(SYSTEMS).join(', ')}`);
  }
  if (String(steps || '').trim()) {
    throw new Error(`a segment names its steps itself, and steps is ${JSON.stringify(steps)} beside the segments: leave steps empty`);
  }
  return s;
}

/** The names the segments input `input` gives, each once, in its order; [ALL] for every segment. Throws for none. */
function names(input) {
  const list = [...new Set(String(input || '').split(',').map((s) => s.trim()).filter(Boolean))];
  if (!list.length) throw new Error(`segments ${JSON.stringify(input || '')} names no segment: give names separated by commas, or ${ALL}`);
  if (list.includes(ALL) && list.length > 1) throw new Error(`segments ${JSON.stringify(input)} names ${ALL} beside other segments: give ${ALL} alone`);
  return list;
}

/** The matrix of the segments `input` names in the plan `plan`: [{ name, runner }]. Throws, saying why, for a plan
    that is not one of full-plan.js or a name it does not have. */
function matrix(plan, input) {
  if (!plan || plan.kind !== 'agent-tower-full-plan' || !Array.isArray(plan.segments)) throw new Error('the plan is not one test/vscode/full-plan.js writes');
  const wanted = names(input);
  const all = plan.segments.filter((s) => s && typeof s.name === 'string');
  if (!all.length) throw new Error(`the plan for ${plan.os} has no segment`);
  const of = (s) => ({ name: s.name, runner: s.runner });
  if (wanted[0] === ALL) return all.map(of);
  const missing = wanted.filter((n) => !all.some((s) => s.name === n));
  if (missing.length) {
    throw new Error(`the plan for ${plan.os} has no segment ${missing.map((n) => JSON.stringify(n)).join(', ')}; it has ${all.map((s) => s.name).join(', ')}`);
  }
  return wanted.map((n) => of(all.find((s) => s.name === n)));
}

/* The value after `name` on the command line `argv`, or `fallback` when it is not there. */
const option = (argv, name, fallback) => { const i = argv.indexOf(name); return i < 0 ? fallback : (argv[i + 1] === undefined ? '' : argv[i + 1]); };

/** What the command line `argv` prints: { out } on standard output, or { error } and exit status 2. */
function main(argv, read = (f) => fs.readFileSync(f, 'utf8')) {
  try {
    const plan = option(argv, '--plan', null);
    if (plan !== null) {
      let p;
      try { p = JSON.parse(read(plan)); } catch (e) { throw new Error(`the plan ${plan} cannot be read: ${e.message}`); }
      return { out: JSON.stringify(matrix(p, option(argv, '--segments', ''))) };
    }
    const os = option(argv, '--os', null);
    if (os === null) throw new Error('give --os <os input>, or --plan <plan.json> --segments <segments input>');
    return { out: system(os, option(argv, '--steps', '')) };
  } catch (e) { return { error: e.message }; }
}

/* A line that GitHub shows as an error annotation, escaped as it reads one. */
const annotation = (text) => `::error title=segments::${text.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')}`;

if (require.main === module) {
  const r = main(process.argv.slice(2));
  if (r.error) {
    console.error(process.env.GITHUB_ACTIONS === 'true' ? annotation(r.error) : `.github/segment-matrix.js: ${r.error}`);
    process.exitCode = 2;
  } else console.log(r.out);
}

module.exports = { SYSTEMS, ALL, system, names, matrix, main, annotation };
