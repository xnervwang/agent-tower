// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Plus keeping the supervisors' table while Claude Code Plus is not installed (src/supervisors/home.js): the copy
 * it takes once from Claude Code Plus's data folder, or from the folder Claude Code Plus left when it was uninstalled,
 * owner.json, giving the table back when Claude Code Plus is installed again, and the folder named for the processes it
 * starts. Also the table itself (src/supervisors/table.js, from Claude Code Plus's src/stewards.js) in that folder,
 * with the plan path of a Claude Code conversation kept.
 */
const fs = require('fs');
const path = require('path');

const S = (n) => `${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
const SUP = S(1), M = S(4);

module.exports = async ({ eq, tmp, root, claudeData }) => {
  const home = require(path.join(root, 'src', 'supervisors', 'home.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const keys = require(path.join(root, 'src', 'supervisors', 'keys.js'));
  const machine = (name) => {
    const base = tmp(`sup-home-${name}`);
    const config = path.join(base, 'claude');
    const env = { CLAUDE_CONFIG_DIR: config, AGENT_WORK_PLAN_HOME: path.join(base, 'agent-work-plan') };
    return { base, config, env, sup: path.join(env.AGENT_WORK_PLAN_HOME, 'supervisors') };
  };
  const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
  const TABLE = JSON.stringify({ version: 5, stewards: { [SUP]: { manages: [M], at: 1, names: { [M]: 'Fix the build' } } }, rev: 4 });

  /* ── Taken over from Claude Code Plus's data folder, once ── */
  {
    const m = machine('adopt');
    const data = claudeData(m.config);
    write(path.join(data, 'stewards.json'), TABLE);
    write(path.join(data, 'steward-questions.json'), '{}');
    write(path.join(data, 'steward-notices', SUP + '.json'), '{"a":1}');
    write(path.join(data, 'stewards-told', M + '.json'), '{"b":1}');
    write(path.join(data, 'relay', 'sends.json'), '{"c":1}');
    write(path.join(data, 'relay', 'x.v4.json'), '{}');
    write(path.join(data, SUP + '.steward-seen'), '{}');
    write(path.join(data, 'codex__Thread01.titling.json'), '{}');
    write(path.join(data, M + '.json'), '{"nodes":[]}');
    const got = home.adopt({ env: m.env, now: 1000 });
    eq([got.adopted, got.from, got.copied.sort()], [true, data, ['codex__Thread01.titling.json', `${SUP}.steward-seen`, 'relay/sends.json',
      `steward-notices/${SUP}.json`, 'steward-questions.json', 'stewards.json', `stewards-told/${M}.json`].sort()],
      'taking over copies the table and its records from Claude Code Plus\'s data folder, not the requests in flight nor the plans');
    eq([fs.readFileSync(path.join(m.sup, 'stewards.json'), 'utf8') === TABLE, home.ownerOf(m.sup) && home.ownerOf(m.sup).at,
      fs.existsSync(path.join(m.sup, 'relay', 'x.v4.json')), fs.existsSync(path.join(m.sup, M + '.json'))], [true, 1000, false, false],
      'the copy is the same, and owner.json says when');
    write(path.join(data, 'stewards.json'), '{"version":5,"stewards":{}}');
    eq([home.adopt({ env: m.env }).adopted, fs.readFileSync(path.join(m.sup, 'stewards.json'), 'utf8') === TABLE], [false, true],
      'once owner.json is there nothing is copied again');
  }

  /* ── From the folder Claude Code Plus left when it was uninstalled ── */
  {
    const m = machine('backup');
    const older = path.join(m.config, 'agent-work-plan-plans-100'), newer = path.join(m.config, 'agent-work-plan-plans-200');
    write(path.join(older, 'stewards.json'), '{"version":5,"stewards":{},"rev":1}');
    write(path.join(newer, 'stewards.json'), TABLE);
    fs.utimesSync(older, new Date(1e12), new Date(1e12));
    fs.utimesSync(newer, new Date(2e12), new Date(2e12));
    const got = home.adopt({ env: m.env });
    eq([got.from, fs.readFileSync(path.join(m.sup, 'stewards.json'), 'utf8') === TABLE], [newer, true],
      'with no table in Claude Code Plus\'s data folder, the newest folder it left behind is copied');
    const none = machine('none');
    const first = home.adopt({ env: none.env });
    eq([first.adopted, first.from, !!home.ownerOf(none.sup), fs.existsSync(path.join(none.sup, 'stewards.json'))], [true, '', true, false],
      'with no table anywhere, owner.json is written and nothing copied');
  }

  /* ── Given back to Claude Code Plus installed again ── */
  {
    const m = machine('back');
    const data = claudeData(m.config);
    home.adopt({ env: m.env, now: Date.now() - 60000 });
    write(path.join(m.sup, 'stewards.json'), TABLE);
    write(path.join(m.sup, 'steward-notices', SUP + '.json'), '{"a":2}');
    const got = home.handBack({ env: m.env });
    eq([got.returned, got.copied.sort(), fs.readFileSync(path.join(data, 'stewards.json'), 'utf8') === TABLE, home.ownerOf(m.sup),
      fs.existsSync(path.join(m.sup, home.RETURNED))], [true, [`steward-notices/${SUP}.json`, 'stewards.json'], true, null, true],
      'giving the table back copies it and its records into Claude Code Plus\'s data folder and moves owner.json aside');
    const n = machine('back-kept');
    const theirs = claudeData(n.config);
    home.adopt({ env: n.env, now: Date.now() - 60000 });
    write(path.join(n.sup, 'stewards.json'), TABLE);
    write(path.join(theirs, 'stewards.json'), '{"version":5,"stewards":{},"rev":9}');
    eq([home.handBack({ env: n.env }).copied, JSON.parse(fs.readFileSync(path.join(theirs, 'stewards.json'), 'utf8')).rev], [[], 9],
      'a table Claude Code Plus wrote after the take-over is kept');
  }

  /* ── The folder named for the processes it starts ── */
  {
    const env = {};
    home.tellProcesses('/a/supervisors', true, env);
    const set = env[home.ENV];
    home.tellProcesses('/b/supervisors', false, env);
    const other = env[home.ENV];
    home.tellProcesses('/a/supervisors', false, env);
    eq([set, other, home.ENV in env], ['/a/supervisors', '/a/supervisors', false],
      'AGENT_PLUS_SUPERVISORS names the folder while Agent Plus keeps the table, and only its own name is taken away');
  }

  /* ── The table in that folder ── */
  {
    const m = machine('table');
    home.adopt({ env: m.env });
    const plan = path.join(m.base, 'plans', M + '.json'), other = keys.managedId('opencode:ses_Managed01'), otherPlan = path.join(m.base, 'oc', 'ses_Managed01.json');
    table.setManaged(SUP, [M, other], { [M]: 'Fix the build', [other]: 'Docs' }, { dir: m.sup, paths: { [M]: plan, [other]: otherPlan }, title: 'Release' });
    const t = table.read(m.sup)[SUP];
    const st = table.state(m.sup);
    eq([t.manages, t.paths, st.leads[M] && st.leads[M].lead, st.leads[other] && st.leads[other].lead],
      [[M, other], { [M]: plan, [other]: otherPlan }, SUP, SUP],
      'a list set in Agent Plus\'s folder keeps the plan path of a Claude Code conversation as of another agent\'s, and its supervisor leads both');
    const ticked = table.tick(m.sup, SUP, S(5), { names: { [S(5)]: 'More' } });
    eq([ticked.outcome, table.read(m.sup)[SUP].manages.length, JSON.parse(fs.readFileSync(path.join(m.sup, 'stewards.json'), 'utf8')).version],
      ['ticked', 3, 5], 'a tick is written as Claude Code Plus writes the table, version 5');
  }
};
