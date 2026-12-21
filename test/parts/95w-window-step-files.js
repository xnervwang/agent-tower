// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The core window test's steps as files of their own (test/vscode/steps/, lib/steps.js): nothing of them is left in
 * ui.js the older way, nor a feature list ui-features.json beside the features' files (test/vscode/features/), and
 * convert-steps.js run again would change nothing; each file is of the shape that script writes, its needs are the
 * steps its needs('…') calls name, and the steps follow the windows in the order ui.js opens them, which ui.js runs
 * once each with stepFiles.window(). Every name a step's body uses that ui.js declares comes to it through the context
 * ui.js gives its window, and every other name is one of JavaScript, Node or the page, found
 * statically (lib/step-code.js freeNames(), through esbuild), so that no step meets a ReferenceError only in a window.
 * And how a step's file runs: its body reads and sets the names of its context as they are when it reads them, and
 * stepFiles.window() runs a window's steps in their order through ui.js's step(), the picked ones only.
 */
const fs = require('fs');
const path = require('path');

/* Names of the page a step's body hands to page.evaluate() and the like, which run there and not in Node: the
   browser's, and filterCounts of the session list's page script. */
const PAGE = ['document', 'window', 'getComputedStyle', 'innerWidth', 'innerHeight', 'requestAnimationFrame', 'DataTransfer', 'DragEvent', 'MouseEvent',
  'NodeFilter', 'filterCounts'];

module.exports = async ({ eq, tmp, root }) => {
  const vscode = path.join(root, 'test', 'vscode');
  const steps = require(path.join(vscode, 'lib', 'steps.js'));
  const code = require(path.join(vscode, 'lib', 'step-code.js'));
  const convert = require(path.join(vscode, 'convert-steps.js'));
  const ui = fs.readFileSync(path.join(vscode, 'ui.js'), 'utf8');
  const all = steps.load();
  const list = Object.values(all);
  const text = Object.fromEntries(list.map((s) => [s.name, fs.readFileSync(path.join(steps.DIR, `${s.name}.js`), 'utf8')]));

  eq(convert.olderWay(vscode), [], 'ui.js starts no step the older way, picks its steps from their files and has its stepContext, and no ui-features.json is there '
    + 'beside features/ (node test/vscode/convert-steps.js moves them)');
  const said = [];
  const again = convert.convert(vscode, { dryRun: true, log: (l) => said.push(l) });
  eq([again.writes, again.gone, again.changed, again.left], [[], [], false, []], 'convert-steps.js run again changes nothing: no file, and not ui.js', said);
  eq([list.length > 100, steps.problems(all)], [true, []], 'the steps\' files have an order each, windows in the order ui.js opens them, and needs only of earlier steps');

  const read = Object.fromEntries(list.map((s) => [s.name, code.readStepFile(text[s.name])]));
  eq(list.filter((s) => !read[s.name]).map((s) => s.name), [], 'each step\'s file is of the shape convert-steps.js writes');
  eq(list.filter((s) => read[s.name] && !(JSON.stringify(read[s.name].needs) === JSON.stringify(s.needs) && JSON.stringify(code.needsOf(read[s.name].body)) === JSON.stringify(s.needs)))
    .map((s) => `${s.name}: needs ${JSON.stringify(s.needs)}, its body ${JSON.stringify(read[s.name] && code.needsOf(read[s.name].body))}`), [],
  'and its needs are the steps its body\'s needs(\'…\') calls name, in their order');

  const L = convert.layout(ui);
  const used = steps.WINDOWS.filter((w) => list.some((s) => s.window === w));
  eq(L.calls.map((c) => c.label), used, 'ui.js runs each window that has steps once, with stepFiles.window(), in the order it opens them');
  const { windows } = code.contexts(ui);
  eq(used.filter((w) => !windows[w] || !windows[w].size), [], 'and gives each a context');

  /* The names: those ui.js declares come through the context, the others are JavaScript's, Node's or the page's. */
  const node = new Set(Object.getOwnPropertyNames(globalThis));
  const declared = new Set([...code.declarations(ui).map((d) => d.name), ...code.MODULE_NAMES]);
  const lost = [], unknown = [];
  for (const s of list) {
    if (!read[s.name]) continue;
    const given = windows[s.window] || new Set();
    for (const n of code.bodyNames(read[s.name].body)) {
      if (given.has(n)) continue;
      if (declared.has(n)) lost.push(`${s.name}: ${n}`);
      else if (!node.has(n) && !PAGE.includes(n)) unknown.push(`${s.name}: ${n}`);
    }
  }
  eq(lost, [], 'every name of ui.js a step\'s body uses is given by the context of its window');
  eq(unknown, [], 'and every other name it uses is one of JavaScript, Node or the page it hands functions to');
  const uiFree = [...code.freeNames(ui)].filter((n) => !node.has(n) && !PAGE.includes(n) && !code.MODULE_NAMES.includes(n));
  eq(uiFree, [], 'ui.js itself, its contexts among it, uses no name it does not declare');

  /* A step's file as it runs: a made-up one, with its body reading a name a helper changes as it runs, and setting
     another, as ui.js's showSessions() and answer-sent do. */
  const dir = tmp('step-files');
  fs.mkdirSync(path.join(dir, 'steps'));
  const body = ["    const before = frame;", '    await find();', "    answer = `${before} then ${frame}`;", '    return [typeof missing, (function () { return this; })()];'].join('\n');
  fs.writeFileSync(path.join(dir, 'steps', 'b.js'), code.stepFile({ order: 20, window: 'main', needs: ['a'], body }));
  fs.writeFileSync(path.join(dir, 'steps', 'a.js'), code.stepFile({ order: 10, window: 'alone', needs: [], body: '    answer = \'from a\';' }));
  fs.writeFileSync(path.join(dir, 'steps', 'c.js'), code.stepFile({ order: 30, window: 'main', needs: [], body: '    answer += \' and c\';' }));
  let frame = 'first', answer = null;
  const context = { get frame() { return frame; }, get find() { return async () => { frame = 'second'; }; }, get answer() { return answer; }, set answer(v) { answer = v; } };
  const loaded = steps.load(path.join(dir, 'steps'));
  const got = await loaded.b.run(context);
  eq([answer, got], ['first then second', ['undefined', undefined]],
    'a step\'s body reads a name of its context as it is when read and sets one through it, and runs in strict mode');
  const ran = [];
  const run = (picked) => {
    ran.length = 0;
    answer = '';
    frame = 'first';
    const r = steps.runner({ step: async (name, fn) => { if (picked && !picked.has(name)) return; ran.push(name); await fn(); }, picked, steps: loaded });
    return r;
  };
  const r1 = run(null);
  await r1.window('alone', context);
  await r1.window('main', context);
  eq([ran.slice(), answer, r1.wanted('main'), r1.wanted('codex')], [['a', 'b', 'c'], 'first then second and c', true, true],
    'stepFiles.window() runs the steps of that window in their order, through step(); with every step to run, every window is wanted');
  const r2 = run(new Set(['c']));
  await r2.window('alone', context);
  await r2.window('main', context);
  eq([ran.slice(), r2.wanted('alone'), r2.wanted('main'), r2.wanted('codex')], [['c'], false, true, false],
    'with some steps picked, only those run, and a window is wanted only for a step of it among them');
  let threw = '';
  try { await r1.window('nowhere', context); } catch (e) { threw = e.message; }
  eq(/nowhere is not a window of ui\.js/.test(threw), true, 'a window that is none of ui.js\'s is refused');
};
