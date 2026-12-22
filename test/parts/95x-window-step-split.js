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
 *
 * And its features: the made-up test's ui-features.json goes into features/<id>.json, each file its feature as it
 * was, and a second run and a dry run write nothing. After a merge, the other side's ui-features.json beside this
 * side's files: a new feature gets its file, a key changed on one side takes that change, a feature taken out on one
 * side and unchanged on the other goes, and one changed on both, or taken out on one and changed on the other, is left,
 * named, in ui-features.json or as its file; the same with the older way on this side, nothing taken out without the
 * other side of the merge, and both ways of a real merge in a git repository of its own.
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

  /* The steps and windows a pattern picks, before and after, of the steps there were then: a step added since is
     picked by its own name. */
  const t = steps.table();
  const tests = windowTests(S, start);
  eq(Object.keys(tests).sort(), ['cc-earlier', 'codex'], 'the ui.js the steps were moved from opened two windows in ifs of their own');
  const picks = [];
  for (const p of PATTERNS) {
    const was = steps.chosen({ names, needs, only: new RegExp(p) });
    const is = new Set([...steps.chosen({ ...t, only: new RegExp(p) })].filter((n) => names.includes(n)));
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

/* ---- convert-steps.js on the features of a made-up test ---------------------------------------------------------- */

/* The made-up test's features, as ui-features.json lists them. */
const FEATURES = [
  { id: 'first-window', what: 'The first window', steps: ['first'], looks: [], settings: [], commands: [], views: [] },
  { id: 'main', what: 'The main window', steps: ['second', 'third'], looks: ['main-a'], settings: [], commands: [], views: [] },
  { id: 'cc-earlier', what: 'The window of an if', steps: ['fourth'], looks: [], settings: [], commands: [], views: [] },
  { id: 'nowhere', what: 'Shown by no window', steps: [], looks: [], settings: [], commands: [], views: [], notInWindow: 'a check of its own covers it' },
];
const extra = (id) => ({ id, what: `The feature ${id}`, steps: ['first'], looks: [], settings: [], commands: [], views: [] });
/* ui-features.json laid out otherwise than the features' files, as the older way had it. */
const listText = (list) => `${JSON.stringify(list, null, 1)}\n`;
const featureText = (f) => `${JSON.stringify(f, null, 2)}\n`;
const featureFiles = (dir) => {
  const d = path.join(dir, 'features');
  return fs.existsSync(d) ? Object.fromEntries(fs.readdirSync(d).sort().map((f) => [f, fs.readFileSync(path.join(d, f), 'utf8')])) : {};
};
const listOf = (dir) => (fs.existsSync(path.join(dir, 'ui-features.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'ui-features.json'), 'utf8')) : null);

async function movesFeatures({ eq, note, tmp, vscode }) {
  const C = require(path.join(vscode, 'convert-steps.js'));
  const F = require(path.join(vscode, 'lib', 'features.js'));
  const quiet = () => {};
  const withList = (name, opts, list) => { const d = folder(tmp, name, opts); fs.writeFileSync(path.join(d, 'ui-features.json'), listText(list)); return d; };
  const byFile = (list) => Object.fromEntries(list.map((f) => [`${f.id}.json`, featureText(f)]).sort(([a], [b]) => (a < b ? -1 : 1)));

  /* A test still the older way, its steps and its features. */
  const dir = withList('features-plain', { vscode, ui: OLD_UI }, FEATURES);
  const dry = C.convert(dir, { dryRun: true, log: quiet });
  eq([dry.features, dry.writes.filter((w) => w.startsWith('features/')).length, fs.existsSync(path.join(dir, 'features')), fs.readFileSync(path.join(dir, 'ui-features.json'), 'utf8'),
    C.olderWay(dir).includes('ui-features.json is there')], [FEATURES.map((f) => f.id), FEATURES.length, false, listText(FEATURES), true],
  'a dry run says which features of ui-features.json it would move and writes nothing, and the check names ui-features.json');
  const said = [];
  const r = C.convert(dir, { log: (l) => said.push(l) });
  eq([r.left, r.moved.length, r.features, fs.existsSync(path.join(dir, 'ui-features.json')), C.olderWay(dir), said.includes('features into features/: 4; ui-features.json taken out')],
    [[], 4, FEATURES.map((f) => f.id), false, [], true], 'convert-steps.js moves each feature of ui-features.json into its file with the steps, and takes ui-features.json out');
  eq(featureFiles(dir), byFile(FEATURES), 'each file holds its feature as it was, keys in their order, two spaces of indent and a newline at the end');
  eq(F.load(path.join(dir, 'features')).map((f) => f.id), ['cc-earlier', 'first-window', 'main', 'nowhere'], 'lib/features.js reads them in the order of their files\' names');
  const files = featureFiles(dir);
  const again = C.convert(dir, { log: quiet });
  eq([again.writes, again.gone, again.left, again.features, featureFiles(dir)], [[], [], [], [], files], 'run again it changes nothing');

  /* A merge: the files of this side, and the other side's ui-features.json, the older way. The merge base had two
     features more; since, this side changed main, cc-earlier and first-window and took kept-there and changed-there out,
     and the other side changed main and cc-earlier, took first-window and nowhere out, changed changed-there and added
     new-one. */
  const base = [...FEATURES, extra('kept-there'), extra('changed-there')];
  const ours = (name) => {
    const d = withList(name, { vscode, ui: fs.readFileSync(path.join(dir, 'ui.js'), 'utf8'), from: dir }, base);
    C.convert(d, { log: quiet });
    const put = (id, f) => fs.writeFileSync(path.join(d, 'features', `${id}.json`), featureText(f));
    put('main', { ...FEATURES[1], what: 'The main window, its two steps' });
    put('cc-earlier', { ...FEATURES[2], looks: ['cc-a'] });
    put('first-window', { ...FEATURES[0], what: 'The first window, alone' });
    for (const id of ['kept-there', 'changed-there']) fs.rmSync(path.join(d, 'features', `${id}.json`));
    return d;
  };
  const theirs = [{ ...FEATURES[1], looks: ['main-a', 'main-b'] }, { ...FEATURES[2], looks: ['cc-b'] }, extra('kept-there'),
    { ...extra('changed-there'), what: 'Changed there' }, extra('new-one')];
  const merged = ours('features-merged');
  fs.writeFileSync(path.join(merged, 'ui-features.json'), listText(theirs));
  const reads = { readBase: (rel) => (rel === 'ui-features.json' ? listText(base) : null), readTheirs: (rel) => (rel === 'ui-features.json' ? listText(theirs) : null), readOurs: () => null };
  const m = C.convert(merged, { log: quiet, ...reads });
  eq([m.features, m.updated, m.gone, m.dropped.filter((d) => d.startsWith('feature ')).sort()],
    [['new-one'], ['feature main (from ui-features.json)'], ['features/nowhere.json'],
      ['feature kept-there (taken out on the side of the files since the merge base)', 'feature nowhere (taken out in ui-features.json since the merge base)']],
    'merged, a new feature gets its file, one changed on one side takes the change, and one taken out on either side unchanged on the other stays out');
  eq(JSON.parse(fs.readFileSync(path.join(merged, 'features', 'main.json'), 'utf8')), { ...FEATURES[1], what: 'The main window, its two steps', looks: ['main-a', 'main-b'] },
    'a feature changed on both sides in keys of its own takes each side\'s change');
  eq(m.left.slice().sort(), ['feature cc-earlier: ui-features.json and features/cc-earlier.json differ',
    'feature changed-there: taken out on the side of the files since the merge base, and changed in ui-features.json',
    'feature first-window: taken out in ui-features.json since the merge base, and features/first-window.json changed since'],
  'a key changed on both sides, and a feature taken out on one side and changed on the other, are left for the person merging, named, so the script exits 1');
  const after = featureFiles(merged);
  eq([listOf(merged), after['cc-earlier.json'], after['first-window.json'], 'changed-there.json' in after, C.olderWay(merged)],
    [[theirs[1], theirs[3]], featureText({ ...FEATURES[2], looks: ['cc-a'] }), featureText({ ...FEATURES[0], what: 'The first window, alone' }), false, ['ui-features.json is there']],
    'ui-features.json keeps only what is left, this side\'s files of those stay as they were, and the check still names ui-features.json');
  const twice = C.convert(merged, { log: quiet, ...reads });
  eq([twice.writes, twice.gone, twice.left.slice().sort(), featureFiles(merged), listOf(merged)], [[], [], m.left.slice().sort(), after, [theirs[1], theirs[3]]],
    'run again it changes nothing and names the same three');

  /* The other way round: this side keeps the features the older way, the other side has the files. */
  const older = ours('features-older');
  fs.writeFileSync(path.join(older, 'ui-features.json'), listText(theirs));
  const o = C.convert(older, { log: quiet, readBase: reads.readBase, readTheirs: () => null, readOurs: reads.readTheirs });
  eq([o.gone, o.left.length], [['features/nowhere.json'], 3], 'with the older way on this side, a feature it took out goes as well, read from HEAD');
  const unknown = ours('features-no-side');
  fs.writeFileSync(path.join(unknown, 'ui-features.json'), listText(theirs));
  const u = C.convert(unknown, { log: quiet, readBase: reads.readBase });
  eq([u.gone, u.left.length, fs.existsSync(path.join(unknown, 'features', 'nowhere.json'))], [[], 2, true],
    'without the other side of a merge, no feature is taken out for a side');

  await movesFeaturesInGit({ eq, note, tmp, vscode, dir });
}

/* The same through git: a merge base with ui-features.json, a branch that moved its features into files and one that
   changed ui-features.json, merged each way, convert-steps.js reading the merge base and both sides from git. */
async function movesFeaturesInGit({ eq, note, tmp, vscode, dir }) {
  const C = require(path.join(vscode, 'convert-steps.js'));
  const quiet = () => {};
  if (cp.spawnSync('git', ['--version']).status !== 0) { note('git is not installed here; convert-steps.js reading a merge from git is not tried'); return; }
  const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' };
  const git = (root, ...args) => cp.spawnSync('git', ['-c', 'commit.gpgsign=false', '-C', root, ...args], { encoding: 'utf8', env });
  const theirs = [...FEATURES.slice(0, 3).map((f) => (f.id === 'main' ? { ...f, looks: ['main-a', 'main-b'] } : f)), extra('new-one')];
  const repo = (name) => {
    const root = tmp(name);
    const vs = path.join(root, 'test', 'vscode');
    fs.mkdirSync(path.join(vs, 'lib'), { recursive: true });
    fs.copyFileSync(path.join(vscode, 'lib', 'steps.js'), path.join(vs, 'lib', 'steps.js'));
    fs.copyFileSync(path.join(dir, 'ui.js'), path.join(vs, 'ui.js'));
    fs.cpSync(path.join(dir, 'steps'), path.join(vs, 'steps'), { recursive: true });
    fs.writeFileSync(path.join(vs, 'ui-features.json'), listText(FEATURES));
    git(root, 'init', '-q');
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'base');
    git(root, 'branch', '-q', 'older');
    git(root, 'checkout', '-q', '-b', 'files');
    C.convert(vs, { log: quiet });
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'files');
    git(root, 'checkout', '-q', 'older');
    fs.writeFileSync(path.join(vs, 'ui-features.json'), listText(theirs));
    git(root, 'commit', '-q', '-am', 'older');
    return { root, vs };
  };
  const want = { 'cc-earlier.json': featureText(FEATURES[2]), 'first-window.json': featureText(FEATURES[0]), 'main.json': featureText(theirs[1]), 'new-one.json': featureText(extra('new-one')) };
  const runs = [];
  for (const [into, from] of [['files', 'older'], ['older', 'files']]) {
    const { root, vs } = repo(`features-git-${into}`);
    git(root, 'checkout', '-q', into);
    const merge = git(root, 'merge', '-q', from);
    const r = C.convert(vs, { log: quiet });
    runs.push([into, merge.status !== 0, fs.existsSync(path.join(root, '.git', 'MERGE_HEAD')), r.left, r.features, r.gone, fs.existsSync(path.join(vs, 'ui-features.json')), featureFiles(vs)]);
  }
  eq(runs, [['files', true, true, [], ['new-one'], ['features/nowhere.json'], false, want], ['older', true, true, [], ['new-one'], ['features/nowhere.json'], false, want]],
    'merged either way, git leaves the older side\'s ui-features.json, and convert-steps.js, reading the merge base and both sides from git, moves its new feature and its change and takes out the one it took out');
}

module.exports = async ({ eq, note, tmp, root }) => {
  const vscode = path.join(root, 'test', 'vscode');
  againstStart({ eq, note, tmp, root, vscode });
  await madeUp({ eq, tmp, vscode });
  await movesFeatures({ eq, note, tmp, vscode });
};
