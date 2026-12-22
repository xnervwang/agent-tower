// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The work plan plugin Agent Tower installs into Codex, chat/codex-plugin: a marketplace named agent-tower holding the
 * plugin agent-work-plan. Most of its Python is copied from shared/, where the same scripts serve every agent, and its
 * skills are the shared templates with each {{name}} line filled from shared/plugin/codex/: shared/copies.json lists
 * them and node build/copies.js writes them, so a change goes into the file in shared/ and is copied over. Its
 * plan_agent.py, copied from shared/plugin/codex/, names the data directory agent-work-plan-agent-tower, which Codex
 * gives a plugin of that marketplace. The files below in OWN are this plugin's own.
 */
const fs = require('fs');
const path = require('path');

const OWN = Object.freeze([
  'chat/codex-plugin/.agents/plugins/marketplace.json',
  'chat/codex-plugin/agent-work-plan/.codex-plugin/plugin.json',
  'chat/codex-plugin/agent-work-plan/.mcp.json',
  'chat/codex-plugin/agent-work-plan/assets/icon.png',
  'chat/codex-plugin/agent-work-plan/hooks/guard-work-plan.js',
  'chat/codex-plugin/agent-work-plan/hooks/guard-work-plan.py',
  'chat/codex-plugin/agent-work-plan/hooks/hooks.json',
  'chat/codex-plugin/agent-work-plan/hooks/mark-waiting.js',
  'chat/codex-plugin/agent-work-plan/hooks/mark-waiting.py',
  'chat/codex-plugin/agent-work-plan/hooks/plan-mcp.js',
  'chat/codex-plugin/agent-work-plan/hooks/plan-mcp.py',
  'chat/codex-plugin/agent-work-plan/hooks/refresh-work-plan.js',
  'chat/codex-plugin/agent-work-plan/hooks/refresh-work-plan.py',
  'chat/codex-plugin/agent-work-plan/hooks/run-event.js',
  'chat/codex-plugin/agent-work-plan/hooks/run-event.py',
  'chat/codex-plugin/agent-work-plan/hooks/tell-supervisor.js',
  'chat/codex-plugin/agent-work-plan/hooks/tell-supervisor.py',
]);
const SKILLS = Object.freeze(['maintain', 'messages', 'resources', 'retitle', 'skill-search', 'supervisor']);
const ROOT = 'chat/codex-plugin';

module.exports = async ({ eq, note, tmp, root }) => {
  const copies = require(path.join(root, 'build', 'copies.js'));
  const read = (f) => fs.readFileSync(path.join(root, f));
  const listed = copies.list(root).filter((c) => c.path.startsWith(`${ROOT}/`));
  const off = copies.check(root).filter((p) => p.startsWith(`${ROOT}/`));
  eq([listed.filter((c) => !c.fill).length > 0, off.filter((p) => !/\/SKILL\.md:/.test(p))], [true, []],
    'each copy in the Codex plugin is the same as the shared file it is copied from');
  eq([listed.filter((c) => c.fill).map((c) => [c.path.split('/').slice(-2)[0], c.fill]), off.filter((p) => /\/SKILL\.md:/.test(p))],
    [SKILLS.map((n) => [n, `shared/plugin/codex/${n}-skill.txt`]), []], 'each skill is its shared template filled from shared/plugin/codex');
  {
    const sup = read(`${ROOT}/agent-work-plan/skills/supervisor/SKILL.md`).toString('utf8');
    eq([/sends this notice for Claude Code, Codex and OpenCode conversations/.test(sup), /an OpenCode conversation "has been idle/.test(sup)], [true, false],
      'the supervisor skill says a waiting row\'s notice comes for all three agents\' conversations, not only OpenCode\'s');
    eq([/Only a Claude Code or an Antigravity supervisor can open a new conversation/.test(sup.replace(/\s+/g, ' ')),
      /archive conversations, move conversations to another supervisor, or put a suggested answer/.test(sup), /No supervisor can move conversations/.test(sup)],
    [true, true, false], 'and lists moving conversations to another supervisor among what only a Claude Code or an Antigravity supervisor does');
    eq(/including a background session or `claude -p` worker of its own that ended without finishing/.test(sup.replace(/\s+/g, ' ')), true,
      'and says a lead is told when a background session or claude -p worker of a conversation ended without finishing');
  }
  const all = [];
  const walk = (rel) => {
    for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
      if (e.name === '__pycache__') continue;
      const r = `${rel}/${e.name}`;
      if (e.isDirectory()) walk(r); else all.push(r);
    }
  };
  walk(ROOT);
  const known = new Set([...listed.map((c) => c.path), ...OWN]);
  eq([all.filter((f) => !known.has(f)).sort(), [...known].filter((f) => !all.includes(f)).sort()], [[], []],
    'every file of the Codex plugin is a copy, a filled skill or one of its own, and each of those is there');
  const market = JSON.parse(read(`${ROOT}/.agents/plugins/marketplace.json`));
  eq([market.name, market.plugins.map((p) => p.name)], ['agent-tower', ['agent-work-plan']],
    'its marketplace is agent-tower with the one plugin agent-work-plan');

  /* The plugin's MCP server, started as Codex starts it, writes a plan in the data directory Codex gives this plugin:
     plan-mcp.js, which Agent Tower's Node launcher starts, and plan-mcp.py, kept beside it for the conversations that
     started it before, where a Python is at hand. */
  const python = process.platform === 'win32' ? 'python' : 'python3';
  const serve = (script, home, msgs) => require('child_process').spawnSync(script.endsWith('.js') ? process.execPath : python,
    [path.join(root, ROOT, 'agent-work-plan', 'hooks', script)], {
      cwd: path.join(root, ROOT, 'agent-work-plan'), input: msgs.map((l) => JSON.stringify({ jsonrpc: '2.0', ...l })).join('\n') + '\n',
      env: { ...process.env, CODEX_HOME: home, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8', timeout: 60000 });
  for (const script of ['plan-mcp.js', 'plan-mcp.py']) {
    const home = tmp(`codex-plugin-home-${script}`);
    const thread = '5e000000-0000-7000-8000-000000000042';
    const plan = path.join(home, 'plugins', 'data', 'agent-work-plan-agent-tower', `${thread}.json`);
    const r = serve(script, home, [{ id: 1, method: 'initialize', params: {} }, { id: 2, method: 'tools/list', params: {} },
      { id: 3, method: 'tools/call', params: { name: 'add_row', arguments: { plan, state: 'doing', title: 'Port the parser' } } }]);
    if (r.error) { note(`the Codex plugin's MCP server ${script} was not run: no ${python} here`); continue; }
    const answers = String(r.stdout || '').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
    const tools = ((answers.find((a) => a.id === 2) || {}).result || {}).tools || [];
    let written = null;
    try { written = JSON.parse(fs.readFileSync(plan, 'utf8')); } catch (_) { /* not written */ }
    eq([((answers.find((a) => a.id === 1) || {}).result || {}).serverInfo, ['set_row', 'add_row', 'set_wakeup', 'set_title'].every((n) => tools.some((t) => t.name === n)),
      written && written.nodes.map((n) => [n.title, n.state])],
    [{ name: 'work_plan', version: '1.0.0' }, true, [['Port the parser', 'doing']]],
    `the plugin's MCP server (${script}) is work_plan, offers the row, wake-up and title tools, and add_row writes the plan in the agent-work-plan-agent-tower data directory`);

    /* Its tools as a model given them through Codex may be Gemini, which refuses a request whose tools have parameters
       that are not an object (a top-level anyOf or oneOf) or an enum value that is empty or not a string; taking who a
       row waits on off it is said with waiting_on none. */
    const enums = (schema, at, out = []) => {
      if (!schema || typeof schema !== 'object') return out;
      if (Array.isArray(schema.enum)) out.push({ at, values: schema.enum });
      for (const [k, v] of Object.entries(schema)) if (k !== 'enum' && v && typeof v === 'object') enums(v, `${at}.${k}`, out);
      return out;
    };
    eq([tools.filter((t) => !t.inputSchema || t.inputSchema.type !== 'object' || t.inputSchema.anyOf || t.inputSchema.oneOf).map((t) => t.name),
      tools.flatMap((t) => enums(t.inputSchema, t.name)).filter((e) => e.values.some((v) => typeof v !== 'string' || v === '')),
      ['set_row', 'add_row'].map((n) => ((tools.find((t) => t.name === n) || {}).inputSchema || { properties: {} }).properties.waiting_on.enum)],
    [[], [], [['user', 'build', 'someone', 'session', 'other', 'none'], ['user', 'build', 'someone', 'session', 'other', 'none']]],
    `its tools' parameters (${script}) are objects with no empty or non-string enum value, as Gemini's function calling takes, and waiting_on offers none`);
    const r2 = serve(script, home, [{ id: 1, method: 'initialize', params: {} },
      { id: 2, method: 'tools/call', params: { name: 'add_row', arguments: { plan, state: 'waiting', title: 'Ship', waiting_on: 'build' } } },
      { id: 3, method: 'tools/call', params: { name: 'set_row', arguments: { plan, row: '2', waiting_on: 'none' } } }]);
    let after = null;
    try { after = JSON.parse(fs.readFileSync(plan, 'utf8')); } catch (_) { /* not written */ }
    const ship = after && after.nodes.find((n) => n.title === 'Ship');
    eq([r2.status, ship && [ship.state, ship.waitingOn || null]], [0, ['waiting', null]],
      `set_row with waiting_on none (${script}) takes who the row waits on off it, the row keeping its state`);
  }
};
