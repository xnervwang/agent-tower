// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The core window test's steps, moved out of ui.js into files of their own by convert-steps.js, run the same steps
 * with the same code. test/vscode/split-steps.json names, by git's ids, the ui.js they were moved from and each file
 * the move left; that ui.js, read from git, is read here line by line, without the script's own reading: the steps it
 * starts, in their order, the window each runs in (that of the await open('<window>' before it), the steps each names
 * in needs(), the comment above it and its body. Each file still as the move left it has the same name in the same
 * place, the same window and needs, the same comment and a body that is the same line for line but for the indent, and
 * the same code token for token; for a few regular expressions of AGENT_TOWER_UI_STEPS the same steps are picked and
 * the same windows of an if of their own are opened. A file changed since, or a clone without that ui.js, is said with
 * a note.
 *
 * Then convert-steps.js on a made-up ui.js written the older way, run before and after: the same log of windows and
 * steps, for every step and for a few picked; a second run and a dry run write nothing; and, as after a merge, a ui.js
 * still the older way beside the files, with one step changed, one added and one taken out, ends as running that ui.js
 * would; a step changed on both sides is left, and one added to a ui.js already the new way goes last in its window.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

/* The regular expressions of AGENT_TOWER_UI_STEPS whose picks are compared: one step, one that needs others, steps of
   three windows, the steps of the window of an if, one step of it, none, and every step. */
const PATTERNS = ['^alone$', '^answer-suggested$', '^sessions-delete-resources$', '^(alone|restricted|cc-earlier-lists)$', '^cx-', '^cx-quiet-reply$',
  '^plan-bar', 'no-such-step', '.'];

/* The steps of a ui.js written the older way, read line by line: { name, window, comment, body, line } each. */
function startSteps(text) {
  const lines = text.split('\n');
  const out = [];
  let window = '';
  for (let i = 0; i < lines.length; i++) {
    const o = /^\s*await open\('([^']+)'/.exec(lines[i]);
    if (o) { window = o[1]; continue; }
    const m = /^(\s*)await step\('((?:[^'\\]|\\.)*)', async \(\) => \{$/.exec(lines[i]);
    if (!m) continue;
    const end = lines.indexOf(`${m[1]}});`, i + 1);
    let from = i;
    for (;;) {
      const l = (lines[from - 1] || '').trim();
      if (l.startsWith('//')) { from--; continue; }
      if (l.endsWith('*/')) { let k = from - 1; while (k >= 0 && !lines[k].includes('/*')) k--; if (k >= 0 && /^\s*\/\*/.test(lines[k])) { from = k; continue; } }
      break;
    }
    out.push({ name: m[2].replace(/\\(.)/g, '$1'), window, comment: lines.slice(from, i), body: lines.slice(i + 1, end), line: i + 1 });
    i = end;
  }
  return out;
}

/* The ifs of a ui.js written the older way that open a window of their own: { <window>: the if's test }, read from
   its tokens, as a line of a template could look like an if. */
function windowTests(S, text) {
  const { tokens: t } = S.code(text);
  const out = {};
  t.forEach((x, k) => {
    if (x.value !== 'open' || !t[k - 1] || t[k - 1].value !== 'await' || !t[k + 2] || t[k + 2].type !== 'str') return;
    const braces = x.around.filter((o) => t[o].value === '{');
    const o = braces[braces.length - 1];
    const p = t[o - 1];
    if (braces.length === 2 && p && p.value === ')' && t[p.match - 1] && t[p.match - 1].value === 'if') out[t[k + 2].value.slice(1, -1)] = text.slice(t[p.match].end, p.start);
  });
  return out;
}

/* A body's code, token by token: each token's kind and text, a comment's with its indent left out. */
const tokensOf = (S, text) => S.tokenize(text).tokens.map((t) => `${t.type}:${t.type === 'comment' ? t.value.replace(/\n[ \t]*/g, '\n') : t.value}`);
const unindented = (lines) => lines.map((l) => l.trimStart());

function againstStart({ eq, note, tmp, root, vscode }) {
  const steps = require(path.join(vscode, 'lib', 'steps.js'));
  const code = require(path.join(vscode, 'lib', 'step-code.js'));
  const S = require(path.join(vscode, 'chat', 'lib', 'step-source.js'));
  const recordFile = path.join(vscode, 'split-steps.json');
  const record = JSON.parse(fs.readFileSync(recordFile, 'utf8'));
  eq([record.kind, /^[0-9a-f]{40}$/.test(record.from || ''), Object.keys(record.files || {}).length > 100], ['agent-tower-core-steps-split', true, true],
    'split-steps.json names the ui.js the steps were moved from and the files the move left');
  const got = cp.spawnSync('git', ['-C', root, 'cat-file', 'blob', record.from], { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (got.status !== 0) { note(`the ui.js the steps were moved from (${record.from}) is not in this clone's history; what the move did is not compared here`); return; }
  const start = got.stdout;
  const file = path.join(tmp('split-start'), 'ui.js');
  fs.writeFileSync(file, start);
  const before = startSteps(start);
  const names = steps.namesIn(file), needs = steps.needsIn(file);
  eq([before.map((s) => s.name), names.length], [names, before.length], 'the ui.js the steps were moved from, read line by line, starts the steps steps.namesIn() reads in it');
  eq(Object.keys(record.files), names, 'and the move left a file for each of them, in their order');

  const now = steps.load();
  const unchanged = names.filter((n) => now[n] && fs.existsSync(path.join(steps.DIR, `${n}.js`))
    && code.blobId(fs.readFileSync(path.join(steps.DIR, `${n}.js`), 'utf8')) === record.files[n]);
  if (unchanged.length < names.length) note(`${names.length - unchanged.length} of the ${names.length} steps' files changed or went since the move; they are not compared`);
  const order = Object.values(now).map((s) => s.name).filter((n) => unchanged.includes(n));
  eq(order, names.filter((n) => unchanged.includes(n)), `the ${unchanged.length} files as the move left them run their steps in the order ui.js started them`);
  const by = Object.fromEntries(before.map((s) => [s.name, s]));
  const read = Object.fromEntries(unchanged.map((n) => [n, code.readStepFile(fs.readFileSync(path.join(steps.DIR, `${n}.js`), 'utf8'))]));
  eq(unchanged.filter((n) => now[n].window !== by[n].window).map((n) => `${n}: ${by[n].window} -> ${now[n].window}`), [], 'each in the window it ran in');
  eq(unchanged.filter((n) => JSON.stringify(now[n].needs) !== JSON.stringify(needs[n] || [])).map((n) => n), [], 'each with the steps it needed');
  eq(unchanged.filter((n) => JSON.stringify(unindented(read[n].comment ? read[n].comment.replace(/\n$/, '').split('\n') : [])) !== JSON.stringify(unindented(by[n].comment))), [],
    'each with the comment it had above it');
  const lines = unchanged.reduce((t, n) => t + by[n].body.length, 0);
  eq(unchanged.filter((n) => JSON.stringify(unindented(read[n].body.split('\n'))) !== JSON.stringify(unindented(by[n].body))), [],
    `each with its body line for line but for the indent (${lines} lines)`);
  eq(unchanged.filter((n) => JSON.stringify(tokensOf(S, read[n].body)) !== JSON.stringify(tokensOf(S, by[n].body.join('\n')))), [],
    'and token for token, strings and templates as they were');

  /* The steps and windows a pattern picks, before and after. */
  const t = steps.table();
  const tests = windowTests(S, start);
  eq(Object.keys(tests).sort(), ['cc-earlier', 'codex'], 'the ui.js the steps were moved from opened two windows in ifs of their own');
  const picks = [];
  for (const p of PATTERNS) {
    const was = steps.chosen({ names, needs, only: new RegExp(p) });
    const is = steps.chosen({ ...t, only: new RegExp(p) });
    const r = steps.runner({ step: async () => {}, picked: is });
    // eslint-disable-next-line no-new-func
    const opened = (picked) => Object.keys(tests).filter((w) => Function('picked', `return (${tests[w]});`)(picked));
    picks.push([p, [...was].sort().join(' ') === [...is].sort().join(' '), was.size, JSON.stringify(opened(was)) === JSON.stringify(Object.keys(tests).filter((w) => r.wanted(w)))]);
  }
  eq(picks.filter(([, sameSteps, , sameWindows]) => !sameSteps || !sameWindows), [],
    `each of ${PATTERNS.length} patterns picks the same steps and opens the same windows of an if (${picks.map(([p, , n]) => `${p}: ${n}`).join(', ')})`);
}

/* ---- convert-steps.js on a made-up ui.js ------------------------------------------------------------------------- */

const OLD_UI = `// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A made-up window test, written the older way.
 *
 * The feature list check reads nothing here.
 */
const path = require('path');
const steps = require('./lib/steps');
const N = 5;

async function run(log, only = null) { return openWindows({ log, only }); }

async function openWindows({ log, only }) {
  let w = null, page = null;
  const picked = steps.chosen({ names: steps.namesIn(__filename), only,
    needs: steps.needsIn(__filename) });
  const done = new Set();
  const step = async (name, fn) => {
    if (picked && !picked.has(name)) return;
    log.push(\`step \${name}\`);
    try { await fn(); done.add(name); } catch (e) { log.push(\`\${name} broke: \${e.message}\`); }
  };
  const needs = (name) => { if (!done.has(name)) throw new Error(\`needs \${name}\`); };
  const viaUi = async (command, act) => act();

  const open = async (label) => { w = label; page = { label, n: 0 }; log.push(\`open \${label}\`); };
  const shut = async () => { log.push(\`shut \${w}\`); w = null; };

  /* alone */
  await open('alone');
  /* The first step. */
  await step('first', async () => {
    log.push(\`first in \${w} with \${N} in \${path.basename(__dirname)}\`);
  });
  await shut();

  await open('main');
  let said = '';
  const bump = () => { page = { ...page, n: page.n + 1 }; };
  await step('second', async () => {
    said = 'set by second';
    bump();
    log.push(\`second sees page \${page.n}\`);
  });

  /* A helper between two steps. */
  const late = () => \`\${said} (late)\`;
  // The third step.
  await step('third', async () => {
    needs('second');
    log.push(\`third reads \${late()}\`);
  });
  await shut();

  if (!picked || picked.has('fourth')) {
    const inBlock = 'a name of the block';
    await open('cc-earlier');
    await step('fourth', async () => {
      const t = \`\${inBlock}
  kept as written\`;
      log.push(\`fourth: \${t} \${await viaUi('x', async () => page.label)}\`);
    });
    await shut();
  }
}

module.exports = { run };
`;

/* A folder of the made-up test: its ui.js and lib/steps.js, and the steps' files of `from`, if given. */
function folder(tmp, name, { vscode, ui, from = null }) {
  const dir = tmp(name);
  fs.mkdirSync(path.join(dir, 'lib'));
  fs.copyFileSync(path.join(vscode, 'lib', 'steps.js'), path.join(dir, 'lib', 'steps.js'));
  fs.writeFileSync(path.join(dir, 'ui.js'), ui);
  if (from) fs.cpSync(path.join(from, 'steps'), path.join(dir, 'steps'), { recursive: true });
  return dir;
}

/* The log of the made-up test in `dir`, run afresh, for `only` (a RegExp or null). */
async function logOf(dir, only = null) {
  for (const k of Object.keys(require.cache)) if (k.startsWith(dir + path.sep)) delete require.cache[k];
  const log = [];
  await require(path.join(dir, 'ui.js')).run(log, only);
  return log;
}

async function madeUp({ eq, tmp, vscode }) {
  const C = require(path.join(vscode, 'convert-steps.js'));
  const code = require(path.join(vscode, 'lib', 'step-code.js'));
  const quiet = () => {};
  const dir = folder(tmp, 'split-made-up', { vscode, ui: OLD_UI });
  const onlys = [null, /^third$/, /^fourth$/, /^first$/];
  const was = [];
  for (const o of onlys) was.push(await logOf(dir, o));
  const r = C.convert(dir, { log: quiet });
  eq([r.moved, r.left, fs.readdirSync(path.join(dir, 'steps')).sort()], [['first', 'second', 'third', 'fourth'], [], ['first.js', 'fourth.js', 'second.js', 'third.js']],
    'convert-steps.js moves each step of a ui.js written the older way into its file');
  const is = [];
  for (const o of onlys) is.push(await logOf(dir, o));
  eq(is, was, 'and the windows open and the steps run as before, every step and some picked, a name set by one step and changed by a helper read by the next, a template kept as written');
  eq(was[0], ['open alone', 'step first', `first in alone with 5 in ${path.basename(dir)}`, 'shut alone', 'open main', 'step second', 'second sees page 1', 'step third',
    'third reads set by second (late)', 'shut main', 'open cc-earlier', 'step fourth', 'fourth: a name of the block\n  kept as written cc-earlier', 'shut cc-earlier'],
  'the made-up test logs what it does');
  const ui = fs.readFileSync(path.join(dir, 'ui.js'), 'utf8');
  eq([/await step\(/.test(ui), /stepFiles\.window\('alone', stepContext\);/.test(ui), /if \(stepFiles\.wanted\('cc-earlier'\)\) \{/.test(ui), /get inBlock\(\)/.test(ui),
    /set said\(to\)/.test(ui), /get __dirname\(\)/.test(ui), /steps\.table\(\)\.names/.test(ui), C.olderWay(dir)], [false, true, true, true, true, true, true, []],
  'ui.js then runs each window\'s steps from their files, gives them its names, a setter for one declared with let, and opens the window of its if when a step of it is picked');
  const third = code.readStepFile(fs.readFileSync(path.join(dir, 'steps', 'third.js'), 'utf8'));
  eq([third.comment, third.window, third.needs, third.order], ['// The third step.\n', 'main', ['second'], 30], 'a step\'s file has its comment, window, needs and order');
  const twice = C.convert(dir, { log: quiet });
  eq([twice.writes, twice.changed, twice.left], [[], false, []], 'run again it changes nothing');
  const dry = folder(tmp, 'split-dry', { vscode, ui: OLD_UI });
  const d = C.convert(dry, { dryRun: true, log: quiet });
  eq([d.moved.length, fs.existsSync(path.join(dry, 'steps')), fs.readFileSync(path.join(dry, 'ui.js'), 'utf8') === OLD_UI], [4, false, true], 'a dry run says what it would move and writes nothing');

  /* A merge: the files of this side, and the other side's ui.js, still the older way, with third changed, a step added
     after second and first taken out. */
  const theirs = OLD_UI.replace('third reads ${late()}', 'third now reads ${late()}')
    .replace("  /* A helper between two steps. */", "  await step('second-b', async () => {\n    needs('second');\n    log.push('second-b');\n  });\n\n  /* A helper between two steps. */")
    .replace(/ {2}\/\* The first step\. \*\/\n {2}await step\('first'[\s\S]*?\n {2}\}\);\n/, '');
  const theirsDir = folder(tmp, 'split-theirs', { vscode, ui: theirs });
  const want = [];
  for (const o of onlys) want.push(await logOf(theirsDir, o));
  const merged = folder(tmp, 'split-merged', { vscode, ui: theirs, from: dir });
  const m = C.convert(merged, { log: quiet, readBase: (rel) => (rel === 'ui.js' ? OLD_UI : null) });
  const mergedLogs = [];
  for (const o of onlys) mergedLogs.push(await logOf(merged, o));
  eq([m.left, m.moved, m.updated, m.gone, code.readStepFile(fs.readFileSync(path.join(merged, 'steps', 'second-b.js'), 'utf8')).order],
    [[], ['second-b'], ['third (from its step in ui.js)'], ['steps/first.js'], 25],
    'merged with a ui.js still the older way, the step changed there takes its file, one added there gets one between its neighbours, and one taken out there loses its own');
  eq(mergedLogs, want, 'and the merged test runs as the other side\'s ui.js would');
  const both = folder(tmp, 'split-both', { vscode, ui: theirs, from: dir });
  const ours = path.join(both, 'steps', 'third.js');
  fs.writeFileSync(ours, fs.readFileSync(ours, 'utf8').replace('third reads', 'third says'));
  const b = C.convert(both, { log: quiet, readBase: (rel) => (rel === 'ui.js' ? OLD_UI : null) });
  eq([b.left.filter((l) => l.startsWith('third:')).length, /third now reads/.test(fs.readFileSync(path.join(both, 'ui.js'), 'utf8')),
    fs.existsSync(path.join(both, C.RECORD))], [1, true, false],
  'a step changed on both sides is left in ui.js for the person merging, named, and no record of a move is written');

  /* A step added the older way to a ui.js already the new way: last in its window. */
  const added = folder(tmp, 'split-added', { vscode, ui: ui.replace("  await stepFiles.window('main', stepContext);",
    "  await step('extra', async () => {\n    log.push(`extra after ${said}`);\n  });\n  await stepFiles.window('main', stepContext);"), from: dir });
  const a = C.convert(added, { log: quiet });
  const extra = code.readStepFile(fs.readFileSync(path.join(added, 'steps', 'extra.js'), 'utf8'));
  eq([a.left, a.moved, a.placed.length, extra.window, extra.order, (await logOf(added)).filter((l) => /extra|third/.test(l))],
    [[], ['extra'], 1, 'main', 35, ['step third', 'third reads set by second (late)', 'step extra', 'extra after set by second']],
    'a step added the older way to a ui.js already the new way goes last in its window, and the output says so');
}

module.exports = async ({ eq, note, tmp, root }) => {
  const vscode = path.join(root, 'test', 'vscode');
  againstStart({ eq, note, tmp, root, vscode });
  await madeUp({ eq, tmp, vscode });
};
