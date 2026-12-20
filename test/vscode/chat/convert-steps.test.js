// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests convert-steps.js on a small chat test folder of its own, written the older way: a run.js whose steps are lines
 * and blocks, a NEEDS table in its lib/steps.js and a ui-features.json. Converted, its run.js starts the same steps in
 * the same order with the same arguments, the lines are files in steps/ and the features files in features/, and a
 * second run changes nothing. Then, as after a merge that kept both sides, the other side's new step, its entry in the
 * table and its features come back the older way beside copies of what has files already, and the conversion against
 * the merge base keeps each side's change.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { convert, olderWay, placeOrders, threeWay } = require('./convert-steps');
const { plan } = require('./list-steps');

const STEPS_JS = fs.readFileSync(path.join(__dirname, 'lib', 'steps.js'), 'utf8');
const TABLE = (entries) => `const NEEDS = {\n${entries.map(([n, v]) => `  '${n}': [${v.map((x) => `'${x}'`).join(', ')}],`).join('\n')}\n};\n`;
/* lib/steps.js the older way, a table of steps and what run.js reads of it; and this folder's lib/steps.js with such a
   table written into it, as a merge that kept both sides leaves it, which only convert-steps.js reads. */
const oldSteps = (entries) => `'use strict';\n${TABLE(entries)}module.exports = { NEEDS };\n`;
const withTable = (entries) => STEPS_JS.replace(/^(const NEEDS = Object\.fromEntries.*\n)/m, (m) => m + TABLE(entries));

const RUN = `'use strict';
const helper = require('./lib/helper');
const stepFilter = require('./lib/steps');

async function main(real = false, picked = null) {
  const log = [];
  const page = { name: 'the page' };
  const step = (name) => { if (picked && !picked.has(name)) return false; log.push(\`step \${name}\`); return true; };
  try {
    if (step('first')) {
      log.push('first ran');
    }
    /* The second step: a bound helper and an argument after the object. */
    if (!real && step('second')) await helper.run({ page, log }, 'two');
    if (!real && step('third')) await require('./lib/helper').run({ page, log, at: page.name }, 'three');
    if (step('fourth')) {
      log.push('fourth ran');
    }
    if (step('fifth')) await require('./lib/helper').run({ page, log }, 'five');
    if (!real && picked && picked.has('sixth') && step('sixth')) await require('./lib/helper').run({ log }, 'six');
  } finally {
    log.push('done');
  }
  return log;
}
module.exports = main;
`;
const HELPER = `'use strict';
exports.run = async ({ log, at = '' }, what) => { log.push(\`\${what}\${at ? \` at \${at}\` : ''}\`); };
`;
const ENTRIES = [['first', []], ['second', []], ['third', ['second']], ['fourth', []], ['fifth', ['third']], ['sixth', []]];
const FEATURES = [
  { id: 'one', what: 'The first two', steps: ['first', 'second'], looks: [], settings: [], commands: [], views: [] },
  { id: 'two', what: 'The others', steps: ['third', 'fourth', 'fifth', 'sixth'], looks: [], settings: [], commands: [], views: [] },
];

/* A chat test folder of its own, the older way, and its place in a repository folder of its own; each is removed when
   the tests end. */
const made = [];
test.after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
function folder() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'convert-steps-'));
  made.push(root);
  const dir = path.join(root, 'test', 'vscode', 'chat');
  fs.mkdirSync(path.join(dir, 'lib'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'run.js'), RUN);
  fs.writeFileSync(path.join(dir, 'lib', 'helper.js'), HELPER);
  fs.writeFileSync(path.join(dir, 'lib', 'steps.js'), oldSteps(ENTRIES));
  fs.writeFileSync(path.join(dir, 'ui-features.json'), JSON.stringify(FEATURES, null, 1));
  return dir;
}
/* The folder's lib/steps.js made this one, its table kept for convert-steps.js to take out, as when it was moved. */
const newSteps = (dir, entries = ENTRIES) => fs.writeFileSync(path.join(dir, 'lib', 'steps.js'), withTable(entries));
/* Every file of `dir` and its text. */
const snapshot = (dir) => {
  const out = {};
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else out[path.relative(dir, p)] = fs.readFileSync(p, 'utf8'); } };
  walk(dir);
  return out;
};
/* run.js of `dir` run afresh, its steps' files read again. */
const runOf = (dir) => {
  for (const k of Object.keys(require.cache)) if (k.startsWith(dir)) delete require.cache[k];
  return require(path.join(dir, 'run.js'));
};
const quiet = () => {};

test('converted, run.js starts the same steps in the same order with the same arguments, on each backend and when picked', async () => {
  const dir = folder();
  const before = [await runOf(dir)(false), await runOf(dir)(true), await runOf(dir)(false, new Set(['first', 'third', 'sixth']))];
  newSteps(dir);
  const r = convert(dir, { log: quiet });
  assert.deepStrictEqual(r.left, []);
  assert.deepStrictEqual(r.moved.sort(), ['fifth', 'second', 'sixth', 'third']);
  assert.deepStrictEqual(r.inline.map((x) => x.split(' ')[0]), ['first', 'fourth']);
  const after = [await runOf(dir)(false), await runOf(dir)(true), await runOf(dir)(false, new Set(['first', 'third', 'sixth']))];
  assert.deepStrictEqual(after, before);
  assert.deepStrictEqual(before[2], ['step first', 'first ran', 'step third', 'three at the page', 'step sixth', 'six', 'done']);
  assert.deepStrictEqual(olderWay(dir), []);
  assert.ok(!fs.existsSync(path.join(dir, 'ui-features.json')));
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'features', 'two.json'), 'utf8')), FEATURES[1]);
  const second = fs.readFileSync(path.join(dir, 'steps', 'second.js'), 'utf8');
  assert.match(second, /^\/\* The second step: a bound helper and an argument after the object\. \*\/$/m, 'the comment above the line goes with it');
  assert.match(second, /^const helper = require\('\.\.\/lib\/helper'\);$/m, 'and a name bound to a require at the top of run.js is required again');
  assert.match(second, /order: 20,\n {2}needs: \[\],\n {2}runs: \['fake'\],\n {2}run: \(\{ page, log \}\) => helper\.run\(\{ page, log \}, 'two'\),/);
  assert.match(fs.readFileSync(path.join(dir, 'steps', 'sixth.js'), 'utf8'), /onlyPicked: true,/);
  assert.match(fs.readFileSync(path.join(dir, 'steps', 'fifth.js'), 'utf8'), /needs: \['third'\],\n {2}runs: \['fake', 'real'\],/);
  assert.deepStrictEqual(fs.readFileSync(path.join(dir, 'steps', 'first.js'), 'utf8').match(/order: \d+|inline: true/g), ['order: 10', 'inline: true']);
});

test('a second run changes nothing, and list-steps.js lists the steps in their order', async () => {
  const dir = folder();
  newSteps(dir);
  convert(dir, { log: quiet });
  const once = snapshot(dir);
  const r = convert(dir, { log: quiet });
  assert.deepStrictEqual([r.moved, r.inline, r.left, r.writes], [[], [], [], []]);
  assert.deepStrictEqual(snapshot(dir), once);
  for (const k of Object.keys(require.cache)) if (k.startsWith(dir)) delete require.cache[k];
  assert.deepStrictEqual((await plan(dir, {})).map((x) => x.name), ['first', 'second', 'third', 'fourth', 'fifth']);
  assert.deepStrictEqual((await plan(dir, { real: true })).map((x) => x.name), ['first', 'fourth', 'fifth']);
});

test('after a merge that kept both sides, the other side\'s new step and features are converted, and the copies of what has files go', async () => {
  const dir = folder();
  const base = { 'run.js': RUN, 'lib/steps.js': oldSteps(ENTRIES), 'ui-features.json': JSON.stringify(FEATURES) };
  newSteps(dir);
  convert(dir, { log: quiet });
  /* Our side, after the conversion: feature one says something else. */
  const oneFile = path.join(dir, 'features', 'one.json');
  fs.writeFileSync(oneFile, `${JSON.stringify({ ...FEATURES[0], what: 'The first two steps' }, null, 2)}\n`);
  /* The other side added third-b after third, in run.js, in the table and in feature one's steps, and a feature. */
  const line = "    if (!real && step('third-b')) await require('./lib/helper').run({ page, log }, 'three b');\n";
  const theirsLines = RUN.split('\n').filter((l) => /step\('(second|third)'\)/.test(l)).map((l) => `${l}\n`).join('');
  let run = fs.readFileSync(path.join(dir, 'run.js'), 'utf8');
  run = run.replace("    await stepFiles.before('fourth');\n", `${theirsLines}${line}    await stepFiles.before('fourth');\n`);
  fs.writeFileSync(path.join(dir, 'run.js'), run);
  const theirsEntries = [...ENTRIES.slice(0, 3), ['third-b', ['third']], ...ENTRIES.slice(3)];
  newSteps(dir, theirsEntries);
  const theirsFeatures = [{ ...FEATURES[0], steps: [...FEATURES[0].steps, 'third-b'] }, FEATURES[1],
    { id: 'three-b', what: 'The new one', steps: ['third-b'], looks: [], settings: [], commands: [], views: [] }];
  fs.writeFileSync(path.join(dir, 'ui-features.json'), JSON.stringify(theirsFeatures, null, 1));

  const r = convert(dir, { log: quiet, readBase: (rel) => base[rel] || null });
  assert.deepStrictEqual(r.left, []);
  assert.deepStrictEqual(r.moved, ['third-b']);
  assert.deepStrictEqual(olderWay(dir), []);
  const third = require(path.join(dir, 'steps', 'third.js')).order, fourth = require(path.join(dir, 'steps', 'fourth.js')).order;
  const b = require(path.join(dir, 'steps', 'third-b.js'));
  assert.ok(b.order > third && b.order < fourth, `third-b's order ${b.order} is between third's ${third} and fourth's ${fourth}`);
  assert.deepStrictEqual(b.needs, ['third']);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(oneFile, 'utf8')), { ...FEATURES[0], what: 'The first two steps', steps: ['first', 'second', 'third-b'] },
    'feature one keeps our words and takes their step');
  assert.ok(fs.existsSync(path.join(dir, 'features', 'three-b.json')));
  const log = await runOf(dir)(false);
  assert.deepStrictEqual(log.filter((x) => x.startsWith('step ')), ['step first', 'step second', 'step third', 'step third-b', 'step fourth', 'step fifth']);
  assert.ok(log.includes('three b'));
});

test('without the merge base, a copy that differs from its file is left for the person merging, and the check names it', () => {
  const dir = folder();
  newSteps(dir);
  convert(dir, { log: quiet });
  let run = fs.readFileSync(path.join(dir, 'run.js'), 'utf8');
  run = run.replace("    await stepFiles.before('fourth');\n", "    if (!real && step('third')) await require('./lib/helper').run({ page, log }, 'three, changed');\n    await stepFiles.before('fourth');\n");
  fs.writeFileSync(path.join(dir, 'run.js'), run);
  const r = convert(dir, { log: quiet });
  assert.strictEqual(r.left.length, 1);
  assert.match(r.left[0], /^third: its line in run\.js \(line \d+\) and steps\/third\.js differ$/);
  assert.match(olderWay(dir).join('\n'), /starts third, whose file steps\/third\.js runs it/);
});

test('after such a merge, a step and a feature our side took out stay out when the other side left them as they were, and its change to another is taken', () => {
  const dir = folder();
  const base = { 'run.js': RUN, 'lib/steps.js': oldSteps(ENTRIES), 'ui-features.json': JSON.stringify(FEATURES) };
  newSteps(dir);
  convert(dir, { log: quiet });
  /* Our side took second out, and feature one with it; the other side changed nothing of them, and changed sixth's
     call. */
  fs.rmSync(path.join(dir, 'steps', 'second.js'));
  fs.rmSync(path.join(dir, 'features', 'one.json'));
  fs.writeFileSync(path.join(dir, 'features', 'two.json'), `${JSON.stringify({ ...FEATURES[1], steps: ['third', 'fourth', 'fifth', 'sixth'] }, null, 2)}\n`);
  fs.writeFileSync(path.join(dir, 'steps', 'third.js'), fs.readFileSync(path.join(dir, 'steps', 'third.js'), 'utf8').replace("needs: ['second']", 'needs: []'));
  let run = fs.readFileSync(path.join(dir, 'run.js'), 'utf8');
  const lines = RUN.split('\n').filter((l) => /step\('(second|sixth)'\)/.test(l)).map((l) => `${l.replace("'six'", "'six, changed'")}\n`).join('');
  run = run.replace("    await stepFiles.rest();\n", `${lines}    await stepFiles.rest();\n`);
  fs.writeFileSync(path.join(dir, 'run.js'), run);
  newSteps(dir, ENTRIES);
  fs.writeFileSync(path.join(dir, 'ui-features.json'), JSON.stringify(FEATURES, null, 1));
  const r = convert(dir, { log: quiet, readBase: (rel) => base[rel] || null });
  assert.deepStrictEqual(r.moved, []);
  assert.ok(!fs.existsSync(path.join(dir, 'steps', 'second.js')), 'second stays out');
  assert.ok(!fs.existsSync(path.join(dir, 'features', 'one.json')), 'and so does its feature');
  assert.ok(r.dropped.includes('second (taken out on our side since the merge base)'));
  assert.deepStrictEqual(r.left, []);
  assert.match(fs.readFileSync(path.join(dir, 'steps', 'sixth.js'), 'utf8'), /'six, changed'/, 'the other side\'s change to sixth, which ours left as it was, is taken');
  assert.deepStrictEqual(olderWay(dir), []);
});

/* The other side of a merge, the older way: fifth and feature one taken out, feature two without fifth. */
const theirsTookOut = () => {
  const entries = ENTRIES.filter(([n]) => n !== 'fifth');
  const features = [{ ...FEATURES[1], steps: FEATURES[1].steps.filter((s) => s !== 'fifth') }];
  return {
    entries, features,
    files: { 'run.js': RUN.split('\n').filter((l) => !/step\('fifth'\)/.test(l)).join('\n'), 'lib/steps.js': oldSteps(entries), 'ui-features.json': JSON.stringify(features) },
  };
};

test('after such a merge, a step and a feature the other side took out go when our side left them as they were', async () => {
  const dir = folder();
  const base = { 'run.js': RUN, 'lib/steps.js': oldSteps(ENTRIES), 'ui-features.json': JSON.stringify(FEATURES) };
  newSteps(dir);
  convert(dir, { log: quiet });
  const theirs = theirsTookOut();
  /* As the merge that kept both sides leaves it: their table in lib/steps.js, their ui-features.json. */
  newSteps(dir, theirs.entries);
  fs.writeFileSync(path.join(dir, 'ui-features.json'), JSON.stringify(theirs.features, null, 1));
  const r = convert(dir, { log: quiet, readBase: (rel) => base[rel] || null, readTheirs: (rel) => theirs.files[rel] || null });
  assert.deepStrictEqual(r.left, []);
  assert.deepStrictEqual(r.gone.sort(), ['features/one.json', 'steps/fifth.js']);
  assert.ok(!fs.existsSync(path.join(dir, 'steps', 'fifth.js')), 'fifth goes');
  assert.ok(!fs.existsSync(path.join(dir, 'features', 'one.json')), 'and so does feature one');
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'features', 'two.json'), 'utf8')).steps, ['third', 'fourth', 'sixth']);
  assert.deepStrictEqual(olderWay(dir), []);
  const log = await runOf(dir)(false);
  assert.deepStrictEqual(log.filter((x) => x.startsWith('step ')), ['step first', 'step second', 'step third', 'step fourth']);
  const again = convert(dir, { log: quiet, readBase: (rel) => base[rel] || null, readTheirs: (rel) => theirs.files[rel] || null });
  assert.deepStrictEqual([again.gone, again.left, again.writes], [[], [], []], 'a second run changes nothing');
});

test('after such a merge, a step and a feature the other side took out stay for the person merging when our side changed them', () => {
  const dir = folder();
  const base = { 'run.js': RUN, 'lib/steps.js': oldSteps(ENTRIES), 'ui-features.json': JSON.stringify(FEATURES) };
  newSteps(dir);
  convert(dir, { log: quiet });
  /* Our side changed fifth's call and feature one's words. */
  const fifth = path.join(dir, 'steps', 'fifth.js');
  fs.writeFileSync(fifth, fs.readFileSync(fifth, 'utf8').replace("'five'", "'five, changed'"));
  const one = path.join(dir, 'features', 'one.json');
  fs.writeFileSync(one, `${JSON.stringify({ ...FEATURES[0], what: 'The first two steps' }, null, 2)}\n`);
  const theirs = theirsTookOut();
  newSteps(dir, theirs.entries);
  fs.writeFileSync(path.join(dir, 'ui-features.json'), JSON.stringify(theirs.features, null, 1));
  const r = convert(dir, { log: quiet, readBase: (rel) => base[rel] || null, readTheirs: (rel) => theirs.files[rel] || null });
  assert.deepStrictEqual(r.gone, []);
  assert.deepStrictEqual(r.left.sort(), [
    'feature one: taken out on the other side since the merge base, and changed on our side',
    'fifth: taken out on the other side since the merge base, and changed on our side',
  ]);
  assert.ok(fs.existsSync(fifth) && fs.existsSync(one), 'both stay');
});

test('without the other side, nothing is taken out for it', () => {
  const dir = folder();
  const base = { 'run.js': RUN, 'lib/steps.js': oldSteps(ENTRIES), 'ui-features.json': JSON.stringify(FEATURES) };
  newSteps(dir);
  convert(dir, { log: quiet });
  const theirs = theirsTookOut();
  newSteps(dir, theirs.entries);
  fs.writeFileSync(path.join(dir, 'ui-features.json'), JSON.stringify(theirs.features, null, 1));
  const r = convert(dir, { log: quiet, readBase: (rel) => base[rel] || null, readTheirs: () => null });
  assert.deepStrictEqual(r.gone, []);
  assert.ok(fs.existsSync(path.join(dir, 'steps', 'fifth.js')) && fs.existsSync(path.join(dir, 'features', 'one.json')));
});

test('new steps are numbered between the steps around them, in tens after the last', () => {
  assert.deepStrictEqual(placeOrders(['a', 'b', 'c'], {}), { a: 10, b: 20, c: 30 });
  assert.deepStrictEqual(placeOrders(['a', 'x', 'y', 'b'], { a: 10, b: 40 }), { x: 20, y: 30 });
  assert.deepStrictEqual(placeOrders(['a', 'x'], { a: 10, z: 20 }), { x: 15 }, 'a step with a file and no line bounds them too');
  assert.deepStrictEqual(placeOrders(['a', 'x', 'y', 'b'], { a: 10, b: 11 }), { x: 10.333, y: 10.667 });
});

test('a value of both sides with the base: either side\'s change is kept, and two changes are a conflict', () => {
  assert.deepStrictEqual(threeWay([1], [1], undefined), { value: [1] });
  assert.deepStrictEqual(threeWay([1], [0], [0]), { value: [1] });
  assert.deepStrictEqual(threeWay([0], [2], [0]), { value: [2] });
  assert.deepStrictEqual(threeWay([1], [2], [0]), { conflict: true });
  assert.deepStrictEqual(threeWay([1], [2], undefined), { conflict: true });
});
