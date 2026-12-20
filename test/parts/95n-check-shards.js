// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the suite is split to run side by side. test/lib/shards.js packs work into shards of about equal expected time:
 * the longest first, each into the shard where it adds least to that shard's time, with what it needs alongside it.
 * Then test/check.js itself, copied into a stand-in repository with five stand-in parts: a whole run splits them over
 * four processes and prints each part's lines together under its name, a FAIL line under the part it came in, a part
 * that ends its process under that part with the parts of its shard it kept from running, one summary line for all,
 * and a line per shard; it records each part's time, which the next run's split reads. --plan prints the split and
 * runs nothing, --shard i/N runs one shard in this process, --shards 1 the whole suite in this process, and a run of
 * some parts by name runs in this process and leaves the record as it was.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = ({ eq, tmp, root }) => {
  const lib = path.join(root, 'test', 'lib', 'shards.js');
  eq(fs.existsSync(lib), true, 'test/lib/shards.js packs work into shards');
  if (fs.existsSync(lib)) packing(require(lib), eq);
  splitRun({ eq, tmp, root });
};

function packing({ pack, fewest, median }, eq) {
  const ids = (shards) => shards.map((s) => s.ids);
  const items = [['a', 5], ['b', 4], ['c', 3], ['d', 3], ['e', 2], ['f', 1]].map(([id, seconds], order) => ({ id, seconds, order, needs: [] }));
  eq([ids(pack(items, 2)), pack(items, 2).map((s) => s.seconds)], [[['a', 'd', 'f'], ['b', 'c', 'e']], [9, 9]],
    'the longest go first, each into the shard with the least so far (the lower one on a tie), and each shard keeps the run order');
  eq(ids(pack(items, 8)), [['a'], ['b'], ['c'], ['d'], ['e'], ['f'], [], []], 'with more shards than items each item has one and the rest are empty, last');
  const needing = [{ id: 'base', seconds: 2, order: 0, needs: [] }, { id: 'x', seconds: 10, order: 1, needs: ['base'] },
    { id: 'y', seconds: 9, order: 2, needs: ['base'] }, { id: 'z', seconds: 1, order: 3, needs: ['y'] }];
  eq([ids(pack(needing, 2)), pack(needing, 2).map((s) => s.seconds)], [[['base', 'x'], ['base', 'y', 'z']], [12, 12]],
    'an item goes with the items it needs, followed through, so one needed in two shards runs, and counts, in both');
  eq([fewest(items, 9).count, fewest(items, 6).count, fewest(items, 4).count, fewest(items, 4).shards.length], [2, 3, 4, 4],
    'fewest() gives the least shards whose longest fits the time; when none does, the least whose longest is no longer than with one item a shard');
  eq([median([3, 1, 2]), median([4, 1, 2, 3]), median([])], [2, 2.5, 0], 'median() of the recorded times');
}

function splitRun({ eq, tmp, root }) {
  /* test/check.js in a stand-in repository: what it reads at its start, and five parts. */
  const repo = tmp('check-shards-repo');
  for (const d of ['test/parts', 'test/lib', 'shared/plugin/hooks']) fs.mkdirSync(path.join(repo, d), { recursive: true });
  fs.copyFileSync(path.join(root, 'test', 'check.js'), path.join(repo, 'test', 'check.js'));
  for (const f of fs.readdirSync(path.join(root, 'test', 'lib'))) {
    if (f.endsWith('.js')) fs.copyFileSync(path.join(root, 'test', 'lib', f), path.join(repo, 'test', 'lib', f));
  }
  fs.copyFileSync(path.join(root, 'shared', 'plugin', 'hooks', 'claude_data.py'), path.join(repo, 'shared', 'plugin', 'hooks', 'claude_data.py'));
  const parts = {
    'a-fast': "module.exports = ({ ok }) => { ok('a is fine'); };",
    'b-slow': "module.exports = async ({ ok, wait }) => { await wait(150); ok('b is fine'); };",
    'c-fails': "module.exports = ({ ok, bad }) => { ok('c starts'); bad('c is wrong'); };",
    'd-note': "module.exports = ({ note }) => { note('d cannot run here'); };",
    'e-ends': "module.exports = ({ ok }) => { ok('e starts'); process.exit(3); };",
  };
  for (const [name, body] of Object.entries(parts)) fs.writeFileSync(path.join(repo, 'test', 'parts', `${name}.js`), `'use strict';\n${body}\n`);
  const record = path.join(repo, 'test', '.check-times.json');
  const recorded = () => { try { return JSON.parse(fs.readFileSync(record, 'utf8')).parts || {}; } catch (_) { return {}; } };
  const env = { ...process.env };
  delete env.AGENT_TOWER_CHECK_SHARDS;
  const check = (...args) => cp.spawnSync(process.execPath, [path.join(repo, 'test', 'check.js'), ...args], { encoding: 'utf8', env, timeout: 60000 });
  /* The lines under each `── <part>` line, by part. */
  const blocks = (text) => {
    const out = {};
    let at = null;
    for (const line of String(text).split('\n')) {
      const h = /^── (.+)$/.exec(line);
      if (h) { at = h[1]; out[at] = out[at] || []; continue; }
      if (at && line.trim()) out[at].push(line);
    }
    return out;
  };
  const heads = (text) => String(text).split('\n').filter((l) => /^── /.test(l)).map((l) => l.slice(3));

  /* No record yet: the five parts go over four shards by count, a and e in the first. */
  const plan = check('--plan');
  eq([plan.status, /no record of part times/.test(plan.stdout), plan.stdout.split('\n').filter((l) => /^ {2}shard \d\/\d:/.test(l)).map((l) => l.replace(/:.*?: /, ': '))],
    [0, true, ['  shard 1/4: a-fast e-ends', '  shard 2/4: b-slow', '  shard 3/4: c-fails', '  shard 4/4: d-note']],
    '--plan with no record splits the parts by count over four shards, says there is no record, and runs nothing');
  eq(fs.existsSync(record), false, 'and writes no record');

  const whole = check();
  const b = blocks(whole.stdout);
  const summary = whole.stdout.split('\n').filter((l) => /^\d+ passed, \d+ failed, \d+ could not run here$/.test(l));
  eq([whole.status, heads(whole.stdout).filter((h) => h in parts).sort(), b['c-fails'], b['b-slow'], b['d-note']],
    [1, Object.keys(parts), ['  ok    c starts', '  FAIL  c is wrong'], ['  ok    b is fine'], ['  note  d cannot run here']],
    'a whole run prints each part once, with its own lines together under its name, and fails when a check fails');
  eq([(b['e-ends'] || []).length, (b['e-ends'] || [])[0], /^ {2}FAIL {2}shard 1\/4 ended in this part with exit code 3, before its summary line$/.test((b['e-ends'] || [])[1] || '')],
    [2, '  ok    e starts', true], 'a part that ends its process is named, with the shard and how it ended, under that part');
  eq([summary.length, summary[0], heads(whole.stdout).includes('shards'), (b.shards || []).length],
    [1, '5 passed, 2 failed, 1 could not run here', true, 4],
    'one summary line counts every shard\'s checks and the comparison of the real home folder, and a line under `shards` says how each shard went');
  const { annotations } = require(path.join(root, 'test', 'lib', 'annotate.js'));
  eq(annotations(whole.stdout, 'test/check.js', 'suite').sort(), ['::error title=test/check.js failed::c-fails: c is wrong',
    '::error title=test/check.js failed::e-ends: shard 1/4 ended in this part with exit code 3, before its summary line'],
  'test/annotate.js reads the FAIL lines of a split run under the parts they came in');
  let kept = null;
  try { kept = JSON.parse(fs.readFileSync(record, 'utf8')); } catch (_) { /* not written */ }
  eq([!!kept, kept && Object.keys(kept.parts).sort(), kept && kept.parts['b-slow'] >= 0.1], [true, ['a-fast', 'b-slow', 'c-fails', 'd-note'], true],
    'the whole run records the time of each part that ran to its end, in test/.check-times.json');

  /* With a record: a part that takes long has a shard to itself; a part not in the record counts at the median. */
  fs.writeFileSync(record, JSON.stringify({ kind: 'agent-tower-check-times', at: '2026-01-02T03:04:05.000Z', parts: { 'a-fast': 10, 'b-slow': 1, 'c-fails': 1, 'd-note': 1 } }));
  const timed = check('--plan', '--shards', '2');
  eq([timed.status, timed.stdout.split('\n').filter((l) => /^ {2}shard \d\/\d:/.test(l)).map((l) => l.replace(/:.*?: /, ': ')), /2026-01-02T03:04:05/.test(timed.stdout),
    /1 part not in it is counted at the median, 1 s/.test(timed.stdout)],
  [0, ['  shard 1/2: a-fast', '  shard 2/2: b-slow c-fails d-note e-ends'], true, true],
  'with a record each part counts its time, the split says which run it comes from, and a part not in it counts at the median');

  const one = check('--shard', '2/2');
  eq([heads(one.stdout), one.stdout.split('\n').filter((l) => /could not run here$/.test(l))], [['b-slow', 'c-fails', 'd-note', 'e-ends'], []],
    '--shard 2/2 runs that shard\'s parts in this process, in order');
  const named = check('b-slow');
  eq([named.status, heads(named.stdout), /^1 passed, 0 failed, 0 could not run here$/m.test(named.stdout), recorded()['b-slow']],
    [0, ['b-slow'], true, 1], 'a run of some parts by name runs them in this process as before and leaves the record as it was');
  fs.rmSync(path.join(repo, 'test', 'parts', 'e-ends.js'));
  const serial = check('--shards', '1');
  let at = '';
  try { at = JSON.parse(fs.readFileSync(record, 'utf8')).at; } catch (_) { /* not written */ }
  eq([serial.status, heads(serial.stdout), (blocks(serial.stdout).shards || null), recorded()['b-slow'] >= 0.1 && recorded()['b-slow'] < 1, at !== '2026-01-02T03:04:05.000Z'],
    [1, ['a-fast', 'b-slow', 'c-fails', 'd-note', 'the real home folder'], null, true, true],
    '--shards 1 runs the whole suite in this process in file-name order, as a run did before the split, and records the times');
}
