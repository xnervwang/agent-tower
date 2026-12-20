// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How test/vscode/lib/steps.js picks the window test steps of a run: the steps whose names match a regular expression,
 * and the steps they name in needs('…'). Also how .github/workflows/vscode.yml passes such an expression and a system
 * when it is run by hand.
 */
const fs = require('fs');
const path = require('path');

module.exports = ({ eq, tmp, root }) => {
  const steps = require(path.join(root, 'test', 'vscode', 'lib', 'steps.js'));
  const file = path.join(tmp('steps'), 'ui.js');
  fs.writeFileSync(file, ["  await step('a', async () => {", '  });', "  await step('b\\'s', async () => {", "    needs('a');", '  });',
    "  await step('c', async () => {", "    needs('b\\'s');", '  });', "  await step('d', async () => {", '  });'].join('\n'));
  const names = steps.namesIn(file), needs = steps.needsIn(file);
  eq([names, needs], [['a', "b's", 'c', 'd'], { "b's": ['a'], c: ["b's"] }], 'the steps are read in order, each with the steps it needs');
  const run = (only) => { const s = steps.chosen({ names, only, needs }); return s && names.filter((x) => s.has(x)); };
  eq([run(null), run(/^c$/), run(/^d$/), run(/^z$/)], [null, ['a', "b's", 'c'], ['d'], []],
    'with no expression every step runs; with one, the steps it matches run, with the steps they need, followed through');
  eq(steps.unknown({ names, needs: { c: ['x'] } }), ['x'], 'a needs() naming a step that does not exist is reported');

  const ui = path.join(root, 'test', 'vscode', 'ui.js');
  const all = steps.namesIn(ui), declared = steps.needsIn(ui);
  eq([all.length > 40, new Set(all).size === all.length, steps.unknown({ names: all, needs: declared })], [true, true, []],
    'the window test\'s steps are read from it, each once, and every step it needs is one of them');
  eq(Object.entries(declared).filter(([x, ys]) => ys.some((y) => all.indexOf(y) >= all.indexOf(x))), [], 'and comes before the step that needs it');
  /* A run of some steps (a shard, a segment of a plan) has only the conversations its own steps set up. A step that opens
     a conversation by its session id, one that some step sets up with conv('<id>', …), needs a step that does. */
  const text = fs.readFileSync(ui, 'utf8');
  const at = [...text.matchAll(/await step\('((?:[^'\\]|\\.)+)'/g)];
  const body = Object.fromEntries(at.map((m, i) => [m[1].replace(/\\'/g, "'"), text.slice(m.index, i + 1 < at.length ? at[i + 1].index : text.length)]));
  const setUp = new Map();
  for (const [name, b] of Object.entries(body)) for (const m of b.matchAll(/\bconv\('([^']+)'/g)) setUp.set(m[1], (setUp.get(m[1]) || new Set()).add(name));
  const within = (name) => { const s = new Set([name]); const go = (x) => { for (const y of declared[x] || []) if (!s.has(y)) { s.add(y); go(y); } }; go(name); return s; };
  const unmet = [];
  for (const [name, b] of Object.entries(body)) {
    for (const m of b.matchAll(/openConversation', \{[^}]*sessionId: '([^']+)'/g)) {
      const by = setUp.get(m[1]);
      if (by && ![...by].some((x) => within(name).has(x))) unmet.push(`${name} opens ${m[1]}, which ${[...by].join(', ')} set up`);
    }
  }
  eq(unmet, [], 'a step that opens a conversation by its session id needs a step that sets that conversation up');

  const yml = fs.readFileSync(path.join(root, '.github', 'workflows', 'vscode.yml'), 'utf8');
  eq([/inputs:\s*\n\s+os:[\s\S]*options:\s*\[all,\s*ubuntu-latest,\s*macos-latest,\s*windows-latest\]/.test(yml), /\n\s+steps:\s*\n\s+description:/.test(yml),
    /os:[^\n]*\["ubuntu-latest",\s*"macos-latest",\s*"windows-latest"\]/.test(yml), /AGENT_TOWER_UI_STEPS:\s*\$\{\{\s*inputs\.steps\s*\}\}/.test(yml)],
  [true, true, true, true], 'the workflow runs on all three systems, and by hand on one, with the steps an expression names');
  const windowJobs = yml.split(/\n  (?=[\w-]+:\n)/).filter((job) => /node test\/vscode\//.test(job));
  eq([windowJobs.length, windowJobs.filter((job) => !/\n    timeout-minutes: \d+\n/.test(job)).map((job) => job.split(':')[0])], [2, []],
    'each window test job has a timeout of its own, so one that stops moving ends well before GitHub\'s six hours');
  const workflow = (name) => fs.readFileSync(path.join(root, '.github', 'workflows', name), 'utf8');
  const release = workflow('release.yml');
  eq([!/^\s*schedule:/m.test(yml), /\n  push:\n(\s+#.*\n)?\s+branches: \['ci\/\*\*'\]\n/.test(yml),
    /push:\n\s+branches: \[main\]/.test(workflow('check.yml')),
    !/vscode\.yml/.test(release), /\n  publish:\n(?:\s+#.*\n)*\s+runs-on:/.test(release) && /the tagged commit is on main/i.test(release)],
  [true, true, true, true, true], 'the window tests run by hand, not on a schedule and not on release, whose publish job checks that the tagged commit is on main; pushes to main run check.yml instead');
};
