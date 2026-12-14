// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Moving the supervisors' table to Agent Tower (src/supervisors/migrate.js), with a stand-in for the switch record: the
 * precopy while Claude Code Plus keeps it, the part following `claude` to `migrating` and `agent-tower`, the table merged
 * entry by entry from the precopy, Claude Code Plus's data folder and the target, a move that runs again after it
 * stopped, and the table (src/supervisors/table.js) in Agent Tower's folder keeping a Claude Code conversation's plan.
 */
const fs = require('fs');
const path = require('path');

const S = (n) => `${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
const A = S(1), B = S(2), M = S(4);
const ORDER = ['legacy', 'migrating', 'agent-tower'];

/* The switch record in memory, shaped as src/switch-record.js: states only move forward, and only under withLock;
   `failing` makes the next advance to that state fail. */
function record(parts = {}) {
  const r = { parts: Object.assign({}, parts), failing: '', moves: [], locks: 0 };
  r.read = (part) => r.parts[part] || 'legacy';
  r.isLegacy = (part) => r.read(part) === 'legacy';
  const advance = (part, to) => {
    if (r.failing === to) { r.failing = ''; return { ok: false, state: r.read(part), error: 'failed' }; }
    if (ORDER.indexOf(to) <= ORDER.indexOf(r.read(part))) return { ok: false, state: r.read(part), error: 'backwards' };
    r.parts[part] = to;
    r.moves.push(`${part}:${to}`);
    return { ok: true, state: to, changed: true };
  };
  r.withLock = async (fn) => { r.locks++; return fn({ read: r.read, advance }); };
  return r;
}

module.exports = async ({ eq, tmp, root, claudeData }) => {
  const migrate = require(path.join(root, 'src', 'supervisors', 'migrate.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const keys = require(path.join(root, 'src', 'supervisors', 'keys.js'));
  const machine = (name, parts) => {
    const base = tmp(`sup-migrate-${name}`);
    const config = path.join(base, 'claude'), home = path.join(base, 'home'), shared = path.join(base, 'agent-work-plan');
    const rec = record(parts);
    const m = migrate.create({ record: rec, home, shared, env: { CLAUDE_CONFIG_DIR: config } });
    return { base, config, home, shared, rec, m, sup: path.join(shared, 'supervisors'), old: claudeData(config) };
  };
  const write = (file, text, at) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    if (at) fs.utimesSync(file, new Date(at), new Date(at));
  };
  const tableOf = (stewards, more = {}) => JSON.stringify(Object.assign({ version: 5, stewards, rev: 3 }, more));

  /* ── The precopy while Claude Code Plus keeps the table ── */
  {
    const x = machine('precopy');
    write(path.join(x.old, 'stewards.json'), tableOf({ [A]: { manages: [M], at: 1 } }));
    write(path.join(x.old, 'steward-notices', A + '.json'), '{}');
    write(path.join(x.old, 'relay', 'queued', 'q.json'), '{}');
    write(path.join(x.old, M + '.json'), '{"nodes":[]}');
    const first = await x.m.step(), copied = fs.readdirSync(path.join(x.m.precopyDir)).sort();
    eq([first, x.rec.moves, copied, fs.existsSync(path.join(x.m.precopyDir, M + '.json'))], ['legacy', [], ['relay', 'steward-notices', 'stewards.json'], false],
      'while claude is legacy the part stays legacy, and the table and its records are copied aside, not the plans');
    eq(x.m.precopy(), [], 'a second precopy copies nothing unchanged');
    write(path.join(x.old, 'steward-notices', A + '.json'), '{"told":1}', Date.now() + 5000);
    eq(x.m.precopy(), [`steward-notices/${A}.json`], 'and copies a record that changed');
    eq(JSON.parse(fs.readFileSync(path.join(x.old, 'stewards.json'), 'utf8')).rev, 3, 'Claude Code Plus\'s folder is only read');
  }

  /* ── The move, once claude is past legacy ── */
  {
    const x = machine('move', {});
    write(path.join(x.old, 'stewards.json'), tableOf({ [A]: { manages: [M], at: 1, title: 'old' } }, { leads: { [M]: { lead: A, term: 1 } }, extra: 'kept' }));
    x.m.precopy();
    write(path.join(x.old, 'stewards.json'), tableOf({ [A]: { manages: [M], at: 2, title: 'newer' }, [B]: { manages: [], all: true, at: 3 } },
      { leads: { [M]: { lead: A, term: 2 } } }), Date.now() + 5000);
    write(path.join(x.old, 'relay', 'sends.json'), '{"x":[]}');
    write(path.join(x.old, 'stewards-told', M + '.json'), 'not json');
    x.rec.parts.claude = 'agent-tower';
    const got = await x.m.step();
    const t = JSON.parse(fs.readFileSync(path.join(x.sup, 'stewards.json'), 'utf8'));
    eq([got, x.rec.moves, t.stewards[A].title, !!t.stewards[B], t.leads[M].term, t.extra, t.rev],
      ['agent-tower', ['supervisors:migrating', 'supervisors:agent-tower'], 'newer', true, 2, 'kept', 4],
      'with claude no longer legacy the part goes to migrating and, once moved, to agent-tower, under one lock; the table takes each entry from the newer source and keeps fields it does not know');
    eq(x.rec.locks, 1, 'the move takes the switch record\'s lock once');
    eq([fs.existsSync(path.join(x.sup, 'relay', 'sends.json')), fs.existsSync(path.join(x.sup, 'stewards-told', M + '.json')),
      fs.readdirSync(x.shared).filter((n) => n.includes('.tmp-'))], [true, false, []],
      'the records come too, a record that does not parse is left behind, and no temporary folder is left');
    eq([await x.m.step(), x.rec.moves.length], ['agent-tower', 2], 'once moved, a step does nothing');
  }

  /* ── After Claude Code Plus's folder is gone, from the precopy ── */
  {
    const x = machine('gone');
    write(path.join(x.old, 'stewards.json'), tableOf({ [A]: { manages: [M], at: 1 } }));
    x.m.precopy();
    fs.rmSync(x.old, { recursive: true, force: true });
    x.rec.parts.claude = 'agent-tower';
    eq([await x.m.step(), Object.keys(JSON.parse(fs.readFileSync(path.join(x.sup, 'stewards.json'), 'utf8')).stewards)], ['agent-tower', [A]],
      'with Claude Code Plus\'s data folder deleted, the table comes from the precopy');
  }

  /* ── A move that stopped runs again ── */
  {
    const x = machine('again', { claude: 'agent-tower' });
    write(path.join(x.old, 'stewards.json'), tableOf({ [A]: { manages: [M], at: 1 } }));
    x.rec.failing = 'agent-tower';
    const first = await x.m.step();
    write(path.join(x.sup, 'steward-questions.json'), '{"later":1}', Date.now() + 5000);
    const second = await x.m.step();
    eq([first, second, Object.keys(JSON.parse(fs.readFileSync(path.join(x.sup, 'stewards.json'), 'utf8')).stewards),
      JSON.parse(fs.readFileSync(path.join(x.sup, 'steward-questions.json'), 'utf8'))], ['migrating', 'agent-tower', [A], { later: 1 }],
      'a move that did not finish leaves the part migrating, and the next step merges into the target without losing what is there');
  }

  /* ── The table in Agent Tower's folder ── */
  {
    const dir = tmp('sup-table');
    const plan = path.join(dir, 'plans', M + '.json'), other = keys.managedId('opencode:ses_Managed01'), otherPlan = path.join(dir, 'oc', 'ses_Managed01.json');
    table.setManaged(A, [M, other], { [M]: 'Fix the build', [other]: 'Docs' }, { dir, paths: { [M]: plan, [other]: otherPlan }, title: 'Release' });
    const t = table.read(dir)[A], st = table.state(dir);
    eq([t.manages, t.paths, st.leads[M] && st.leads[M].lead, st.leads[other] && st.leads[other].lead], [[M, other], { [M]: plan, [other]: otherPlan }, A, A],
      'a list set in Agent Tower\'s folder keeps the plan path of a Claude Code conversation as of another agent\'s, and its supervisor leads both');
    const ticked = table.tick(dir, A, S(5), { names: { [S(5)]: 'More' } });
    eq([ticked.outcome, table.read(dir)[A].manages.length, JSON.parse(fs.readFileSync(path.join(dir, 'stewards.json'), 'utf8')).version],
      ['ticked', 3, 5], 'a tick is written as Claude Code Plus writes the table, version 5');
  }
};
