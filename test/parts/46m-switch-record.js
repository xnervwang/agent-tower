// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The machine's switch record (src/switch-record.js, and shared/plugin/hooks/switch_record.py reading it): a missing
 * file, one that does not parse, and a part it does not name read as legacy, while a state this build does not know does
 * not; a part only moves forward, and a record of a newer format is not rewritten; fields this build does not know are
 * kept; the lock keeps a second taker waiting, gives up after its wait, and is taken over once it is older than the stale
 * time; a watcher hears of a change, and makes no folder for the record; and the Python reader agrees with the Node one.
 */
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

module.exports = async ({ eq, note, tmp, root }) => {
  const record = require(path.join(root, 'src', 'switch-record.js'));
  const file = (home) => path.join(home, record.FILE);

  {
    const home = tmp('switch-none');
    const missing = record.readAll({ home });
    fs.writeFileSync(file(home), '{ not json');
    const broken = record.readAll({ home });
    fs.writeFileSync(file(home), JSON.stringify({ format: 1, parts: { claude: { state: 'agent-tower' }, codex: { state: 'gone' }, opencode: 'agent-tower', supervisors: { state: 'legacy' } } }));
    const mixed = record.readAll({ home });
    const legacyOnes = record.PARTS.filter((p) => record.isLegacy(p, { home }));
    fs.writeFileSync(file(home), JSON.stringify({ format: 7, parts: { claude: { state: 'migrating' } } }));
    const newer = record.readAll({ home });
    eq([missing, broken, mixed, legacyOnes, record.read('nothing', { home }), newer],
      [{ claude: 'legacy', codex: 'legacy', opencode: 'legacy', supervisors: 'legacy' },
        { claude: 'legacy', codex: 'legacy', opencode: 'legacy', supervisors: 'legacy' },
        { claude: 'agent-tower', codex: 'gone', opencode: 'unknown', supervisors: 'legacy' }, ['supervisors'], 'legacy',
        { claude: 'migrating', codex: 'legacy', opencode: 'legacy', supervisors: 'legacy' }],
      'a missing record, one that does not parse, a part it does not name and the state legacy read as legacy; a state this build '
        + 'does not know, and a record of a newer format, do not');
  }

  {
    const home = tmp('switch-forward');
    fs.writeFileSync(file(home), JSON.stringify({ format: 1, future: { kept: true }, parts: { robots: { state: 'agent-tower', extra: 1 }, opencode: { state: 'later' } } }));
    const steps = [];
    const t0 = Date.now();
    for (const [part, to] of [['claude', 'migrating'], ['claude', 'migrating'], ['claude', 'agent-tower'], ['claude', 'legacy'],
      ['claude', 'migrating'], ['codex', 'done'], ['robots', 'legacy'], ['opencode', 'agent-tower'], ['supervisors', 'agent-tower']]) {
      const r = await record.advance(part, to, { home, by: part === 'claude' ? 'take-over' : undefined });
      steps.push([part, to, r.ok, r.state, !!r.changed]);
    }
    const kept = JSON.parse(fs.readFileSync(file(home), 'utf8'));
    eq(steps, [
      ['claude', 'migrating', true, 'migrating', true],
      ['claude', 'migrating', true, 'migrating', false],
      ['claude', 'agent-tower', true, 'agent-tower', true],
      ['claude', 'legacy', false, 'agent-tower', false],
      ['claude', 'migrating', false, 'agent-tower', false],
      ['codex', 'done', false, 'legacy', false],
      ['robots', 'legacy', false, 'agent-tower', false],
      ['opencode', 'agent-tower', false, 'later', false],
      ['supervisors', 'agent-tower', true, 'agent-tower', true],
    ], 'a part moves only forward, the same state again changes nothing, a part or state this build does not write is refused, '
      + 'and a part in a state it does not know is left alone');
    eq([kept.format, kept.future, kept.parts.robots, kept.parts.opencode, Object.keys(kept.parts).sort(), kept.parts.claude.by,
      kept.parts.supervisors.by, kept.parts.claude.since >= t0 && kept.parts.claude.since <= Date.now(), fs.existsSync(path.join(home, record.LOCK))],
    [1, { kept: true }, { state: 'agent-tower', extra: 1 }, { state: 'later' }, ['claude', 'opencode', 'robots', 'supervisors'], 'take-over',
      'host', true, false],
    'what the record held that this build does not know is kept, each step records since and by, and the lock is gone afterwards');
    const newer = tmp('switch-newer');
    fs.writeFileSync(file(newer), JSON.stringify({ format: 2, parts: {} }));
    const r = await record.advance('claude', 'migrating', { home: newer });
    eq([r.ok, JSON.parse(fs.readFileSync(file(newer), 'utf8'))], [false, { format: 2, parts: {} }], 'a record of a newer format is not rewritten');
  }

  {
    const home = tmp('switch-lock');
    let release;
    const held = record.withLock(() => new Promise((r) => { release = r; }), { home });
    await new Promise((r) => setTimeout(r, 50));
    const t0 = Date.now();
    const gaveUp = await record.advance('claude', 'migrating', { home, waitMs: 300 });
    const waited = Date.now() - t0;
    const second = record.advance('claude', 'migrating', { home, waitMs: 5000 });
    await new Promise((r) => setTimeout(r, 200));
    const before = record.read('claude', { home });
    release('done');
    const [first, after] = await Promise.all([held, second]);
    eq([gaveUp.ok, waited >= 250, before, first, after.ok, after.state], [false, true, 'legacy', 'done', true, 'migrating'],
      'while the lock is held a second taker waits, gives up after its wait, and goes ahead once the holder lets go');
  }

  {
    const home = tmp('switch-stale');
    const lock = path.join(home, record.LOCK);
    fs.mkdirSync(lock, { recursive: true });
    fs.writeFileSync(path.join(lock, 'owner.json'), JSON.stringify({ pid: process.pid, host: os.hostname(), at: Date.now() - record.STALE_MS - 1000 }));
    const byAge = await record.advance('claude', 'migrating', { home, waitMs: 2000 });
    fs.mkdirSync(lock, { recursive: true });
    fs.writeFileSync(path.join(lock, 'owner.json'), JSON.stringify({ pid: process.pid + 1000000, host: 'another-host', at: Date.now() }));
    const live = await record.advance('codex', 'migrating', { home, waitMs: 300 });
    fs.rmSync(lock, { recursive: true, force: true });
    const owner = await record.withLock(() => JSON.parse(fs.readFileSync(path.join(lock, 'owner.json'), 'utf8')), { home });
    const leftovers = fs.readdirSync(home).filter((n) => n.startsWith(`${record.LOCK}.stale-`));
    eq([byAge.ok, live.ok, record.read('codex', { home }), leftovers, [owner.pid, owner.host, Math.abs(owner.at - Date.now()) < 5000]],
      [true, false, 'legacy', [], [process.pid, os.hostname(), true]],
      'a lock taken more than the stale time ago is taken over and cleared away, a fresh one is waited for, and the lock '
        + 'names its holder and when it took it');
  }

  {
    const home = tmp('switch-watch');
    const heard = [];
    const w = record.watch((states) => heard.push(states.claude), { home, pollMs: 100 });
    await record.advance('claude', 'migrating', { home });
    await new Promise((r) => setTimeout(r, 400));
    await record.advance('claude', 'agent-tower', { home });
    await new Promise((r) => setTimeout(r, 400));
    w.dispose();
    await record.advance('supervisors', 'agent-tower', { home });
    await new Promise((r) => setTimeout(r, 300));
    eq(heard, ['migrating', 'agent-tower'], 'a watcher hears each change of the record once, and nothing after it is disposed');
  }

  {
    const home = path.join(tmp('switch-watch-none'), 'not-yet');
    const heard = [];
    const w = record.watch((states) => heard.push(states.claude), { home, pollMs: 100 });
    await new Promise((r) => setTimeout(r, 300));
    const made = fs.existsSync(home);
    await record.advance('claude', 'migrating', { home });
    await new Promise((r) => setTimeout(r, 400));
    await record.advance('claude', 'agent-tower', { home });
    await new Promise((r) => setTimeout(r, 400));
    w.dispose();
    eq([made, heard], [false, ['migrating', 'agent-tower']],
      'a watcher of a folder that is not there makes none, and hears the record once Agent Tower writes it');
  }

  {
    const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
    if (!python) { note('no Python 3.7 or later here: the Python reader of the switch record was not checked'); return; }
    const hooks = path.join(root, 'shared', 'plugin', 'hooks');
    const cases = [];
    const read = (home) => {
      const r = cp.spawnSync(python, ['-B', '-c', `import json, sys\nsys.path.insert(0, ${JSON.stringify(hooks)})\nimport switch_record as s\n`
        + `print(json.dumps({p: s.read(p, sys.argv[1]) for p in s.PARTS + ("nothing",)}))`, home], { encoding: 'utf8' });
      try { return JSON.parse(r.stdout); } catch (_) { return { err: (r.stderr || '').slice(-400) }; }
    };
    const node = (home) => ({ ...record.readAll({ home }), nothing: record.read('nothing', { home }) });
    const home = tmp('switch-python');
    cases.push([read(home), node(home)]);
    fs.writeFileSync(file(home), '[1, 2]');
    cases.push([read(home), node(home)]);
    fs.unlinkSync(file(home));
    await record.advance('claude', 'agent-tower', { home });
    await record.advance('supervisors', 'migrating', { home });
    cases.push([read(home), node(home)]);
    fs.writeFileSync(file(home), JSON.stringify({ format: 3, parts: { codex: { state: 'gone' }, opencode: 'x', claude: null, supervisors: { state: 5 } } }));
    cases.push([read(home), node(home)]);
    const pyParts = cp.spawnSync(python, ['-B', '-c', `import json, sys\nsys.path.insert(0, ${JSON.stringify(hooks)})\nimport switch_record as s\n`
      + 'print(json.dumps([list(s.PARTS), list(s.STATES)]))'], { encoding: 'utf8' }).stdout;
    eq([cases.map(([py, js]) => JSON.stringify(py) === JSON.stringify(js)), cases[2][0].claude, cases[2][0].supervisors,
      [cases[3][0].claude, cases[3][0].codex, cases[3][0].opencode, cases[3][0].supervisors], JSON.parse(pyParts)],
      [[true, true, true, true], 'agent-tower', 'migrating', ['legacy', 'gone', 'unknown', 'unknown'], [[...record.PARTS], [...record.STATES]]],
      'switch_record.py reads every part as the Node module does, with the same parts and states');
  }
};
