// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The plan format as plan-row.py writes it: a plan it starts carries the format number, and a plan or a closed-rows
 * archive of a later format than the script writes is left byte for byte as it is, with a sentence to the model and a
 * failing exit. A later format comes from a newer Agent Tower, and an older plugin copy that rewrote it would drop what
 * the newer format holds.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const { PLAN_FORMAT } = require('../../src/workplan');

const AGENTS = ['claude', 'codex'];
const SID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

module.exports = async ({ eq, note, tmp, root }) => {
  const shared = path.join(root, 'shared', 'plugin');
  const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
  if (!python) { note('no Python 3.7 or later here: the row command was not run'); return; }
  const DAY = 86400;
  const iso = (sec) => new Date(sec * 1000).toISOString().replace(/\.\d+Z$/, '+00:00');
  for (const agent of AGENTS) {
    const hooks = path.join(tmp(`format-hooks-${agent}`), 'hooks');
    fs.mkdirSync(hooks, { recursive: true });
    for (const f of fs.readdirSync(path.join(shared, 'hooks'))) fs.copyFileSync(path.join(shared, 'hooks', f), path.join(hooks, f));
    fs.copyFileSync(path.join(shared, agent, 'plan_agent.py'), path.join(hooks, 'plan_agent.py'));
    const row = (file, ...args) => cp.spawnSync(python, ['-B', path.join(hooks, 'plan-row.py'), file, ...args],
      { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
    const probe = cp.spawnSync(python, ['-B', '-c', 'import sys; sys.path.insert(0, sys.argv[1]); import plan_path; print(plan_path.PLAN_FORMAT)', hooks],
      { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
    eq(probe.stdout.trim(), String(PLAN_FORMAT), `${agent}: the plugin's PLAN_FORMAT is the format src/workplan.js reads`);

    /* ── A plan the row command starts carries the format ── */
    {
      const data = tmp(`format-${agent}-new`);
      const file = path.join(data, SID + '.json');
      const r = row(file, 'add', 'todo', 'First');
      const plan = JSON.parse(fs.readFileSync(file, 'utf8'));
      eq([r.status, plan.format, plan.nodes.length], [0, PLAN_FORMAT, 1], `${agent}: a plan started by adding a row is written with "format": ${PLAN_FORMAT}`);
      const s = row(path.join(data, 'bbbbbbbb-bbbb-cccc-dddd-eeeeeeeeeeee.json'), 'summary', 'What this is for');
      eq([s.status, JSON.parse(fs.readFileSync(path.join(data, 'bbbbbbbb-bbbb-cccc-dddd-eeeeeeeeeeee.json'), 'utf8')).format], [0, PLAN_FORMAT],
        `${agent}: and so is one started by writing the summary`);
    }

    /* ── A plan of the same format, or of none, is changed as before ── */
    for (const [name, body] of [['none', { nodes: [{ title: 'A', state: 'todo' }] }], ['same', { format: PLAN_FORMAT, nodes: [{ title: 'A', state: 'todo' }] }]]) {
      const data = tmp(`format-${agent}-${name}`);
      const file = path.join(data, SID + '.json');
      fs.writeFileSync(file, JSON.stringify(body, null, 2));
      const r = row(file, 'set', '1', 'doing');
      const plan = JSON.parse(fs.readFileSync(file, 'utf8'));
      eq([r.status, plan.nodes[0].state, plan.format], [0, 'doing', body.format], `${agent}: a plan ${name === 'none' ? 'without a format' : `of format ${PLAN_FORMAT}`} is changed and keeps the format it had`);
    }

    /* ── A plan of a later format is left as it is ── */
    {
      const data = tmp(`format-${agent}-later`);
      const file = path.join(data, SID + '.json');
      const text = JSON.stringify({ format: PLAN_FORMAT + 1, nodes: [{ title: 'A', state: 'todo', later: { kept: true } }] }, null, 2);
      fs.writeFileSync(file, text);
      const before = fs.statSync(file);
      const tries = [['set', '1', 'doing'], ['add', 'todo', 'B'], ['summary', 'S'], ['status', '--doing', 'd', '--progress', 'p', '--next', 'n']].map((a) => row(file, ...a));
      const after = fs.statSync(file);
      eq(tries.map((r) => r.status), [1, 1, 1, 1], `${agent}: every row command on a plan of format ${PLAN_FORMAT + 1} fails`);
      eq([fs.readFileSync(file, 'utf8') === text, after.ino === before.ino, after.mtimeMs === before.mtimeMs], [true, true, true],
        `${agent}: and the plan is not rewritten`);
      eq(tries.every((r) => r.stdout === '' && /newer/.test(r.stderr) && /format 2/.test(r.stderr) && /Nothing was written/.test(r.stderr)
        && r.stderr.trim().split('\n').length === 1), true,
      `${agent}: each says on one line of standard error that nothing was written because the plan is in a newer format`);
      eq(fs.readdirSync(data).sort(), [SID + '.json'], `${agent}: and leaves no temporary file or lock beside it`);
    }

    /* ── A closed-rows archive of a later format is left as it is ── */
    {
      const data = tmp(`format-${agent}-archive`);
      const file = path.join(data, SID + '.json');
      const now = Date.now() / 1000;
      fs.writeFileSync(file, JSON.stringify({ format: PLAN_FORMAT, nodes: [
        { title: 'Moved', state: 'done', archived: true },
        { title: 'Old', state: 'done', closed: iso(now - 3 * DAY) },
        { title: 'Open', state: 'todo' }] }, null, 2));
      fs.mkdirSync(path.join(data, 'closed'));
      const closed = path.join(data, 'closed', SID + '.json');
      const archive = JSON.stringify({ format: PLAN_FORMAT + 1, nodes: [{ row: '1', title: 'Moved', state: 'done', later: 1 }] }, null, 2);
      fs.writeFileSync(closed, archive);
      const plan = fs.readFileSync(file, 'utf8');
      const r = [row(file, 'set', '1', '--note', 'n'), row(file, 'set', '3', 'doing')];
      eq([r.map((x) => x.status), fs.readFileSync(closed, 'utf8') === archive, fs.readFileSync(file, 'utf8') === plan], [[1, 1], true, true],
        `${agent}: a command that would read or rewrite an archive of format ${PLAN_FORMAT + 1} fails and leaves the archive and the plan as they are`);
      eq(r.every((x) => /newer/.test(x.stderr) && /Nothing was written/.test(x.stderr)), true, `${agent}: and says why`);
    }
  }
};
