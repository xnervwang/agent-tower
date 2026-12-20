// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The work plan plugin Agent Tower installs into Codex, chat/codex-plugin: a marketplace named agent-tower holding the
 * plugin agent-work-plan. Most of its Python is copied from shared/, where the same scripts serve every agent; a change
 * goes into the file there and is copied over. Its skills are the shared templates with each {{name}} line filled from
 * chat/codex-skill-fills/. The files below in OWN are this plugin's own, plan_agent.py among them: it names the data
 * directory agent-work-plan-agent-tower, which Codex gives a plugin of that marketplace.
 */
const fs = require('fs');
const path = require('path');

/* [copy, the file it is copied from], from the repository root. */
const COPIES = Object.freeze([
  ['chat/codex-plugin/agent-work-plan/hooks/agent_states.py', 'shared/plugin/claude/agent_states.py'],
  ['chat/codex-plugin/agent-work-plan/hooks/changes.py', 'shared/plugin/hooks/changes.py'],
  ['chat/codex-plugin/agent-work-plan/hooks/claude_data.py', 'shared/plugin/hooks/claude_data.py'],
  ['chat/codex-plugin/agent-work-plan/hooks/hook_runner.py', 'shared/plugin/hooks/hook_runner.py'],
  ['chat/codex-plugin/agent-work-plan/hooks/inject-work-plan.py', 'shared/plugin/hooks/inject-work-plan.py'],
  ['chat/codex-plugin/agent-work-plan/hooks/messaging.py', 'shared/plugin/hooks/messaging.py'],
  ['chat/codex-plugin/agent-work-plan/hooks/nudge-work-plan.py', 'shared/plugin/hooks/nudge-work-plan.py'],
  ['chat/codex-plugin/agent-work-plan/hooks/peeking.py', 'shared/plugin/hooks/peeking.py'],
  ['chat/codex-plugin/agent-work-plan/hooks/plan-row.py', 'shared/plugin/hooks/plan-row.py'],
  ['chat/codex-plugin/agent-work-plan/hooks/plan_common.py', 'shared/plugin/hooks/plan_common.py'],
  ['chat/codex-plugin/agent-work-plan/hooks/plan_path.py', 'shared/plugin/hooks/plan_path.py'],
  ['chat/codex-plugin/agent-work-plan/hooks/proc_alive.py', 'shared/plugin/claude/proc_alive.py'],
  ['chat/codex-plugin/agent-work-plan/hooks/remind-work-plan.py', 'shared/plugin/hooks/remind-work-plan.py'],
  ['chat/codex-plugin/agent-work-plan/hooks/resume-work-plan.py', 'shared/plugin/hooks/resume-work-plan.py'],
  ['chat/codex-plugin/agent-work-plan/hooks/resources.py', 'shared/plugin/hooks/resources.py'],
  ['chat/codex-plugin/agent-work-plan/hooks/retitle.py', 'shared/plugin/hooks/retitle.py'],
  /* The Linux and macOS starter of every hook and of the MCP server: the same script as the Claude Code plugin's. */
  ['chat/codex-plugin/agent-work-plan/hooks/run-python.sh', 'chat/src/claude-workplan/run-python.sh'],
  ['chat/codex-plugin/agent-work-plan/hooks/skill-search.py', 'shared/plugin/hooks/skill-search.py'],
  ['chat/codex-plugin/agent-work-plan/hooks/source_ids.py', 'shared/plugin/hooks/source_ids.py'],
  ['chat/codex-plugin/agent-work-plan/hooks/steward.py', 'shared/plugin/claude/steward.py'],
  ['chat/codex-plugin/agent-work-plan/hooks/steward_table.py', 'shared/plugin/claude/steward_table.py'],
  ['chat/codex-plugin/agent-work-plan/hooks/supervising.py', 'shared/plugin/hooks/supervising.py'],
  ['chat/codex-plugin/agent-work-plan/hooks/supervisor_line.py', 'shared/plugin/hooks/supervisor_line.py'],
  ['chat/codex-plugin/agent-work-plan/hooks/tell-message-from.py', 'shared/plugin/hooks/tell-message-from.py'],
  ['chat/codex-plugin/agent-work-plan/hooks/tell-reply-images.py', 'shared/plugin/hooks/tell-reply-images.py'],
  ['chat/codex-plugin/agent-work-plan/hooks/tell-skill-search.py', 'shared/plugin/hooks/tell-skill-search.py'],
  ['chat/codex-plugin/agent-work-plan/hooks/tell-time-zone.py', 'shared/plugin/hooks/tell-time-zone.py'],
  ['chat/codex-plugin/agent-work-plan/vendor/skillfind/LICENSE.txt', 'shared/vendor/skillfind/LICENSE'],
  ['chat/codex-plugin/agent-work-plan/vendor/skillfind/skillfind/__init__.py', 'shared/vendor/skillfind/skillfind/__init__.py'],
  ['chat/codex-plugin/agent-work-plan/vendor/skillfind/skillfind/__main__.py', 'shared/vendor/skillfind/skillfind/__main__.py'],
  ['chat/codex-plugin/agent-work-plan/vendor/skillfind/skillfind/cli.py', 'shared/vendor/skillfind/skillfind/cli.py'],
  ['chat/codex-plugin/agent-work-plan/vendor/skillfind/skillfind/core.py', 'shared/vendor/skillfind/skillfind/core.py'],
  ['chat/codex-plugin/agent-work-plan/vendor/skillfind/skillfind/frontmatter.py', 'shared/vendor/skillfind/skillfind/frontmatter.py'],
  ['chat/codex-plugin/agent-work-plan/vendor/skillfind/skillfind/reader.py', 'shared/vendor/skillfind/skillfind/reader.py'],
  ['chat/codex-plugin/agent-work-plan/vendor/skillfind/skillfind/store.py', 'shared/vendor/skillfind/skillfind/store.py'],
]);
const OWN = Object.freeze([
  'chat/codex-plugin/.agents/plugins/marketplace.json',
  'chat/codex-plugin/agent-work-plan/.codex-plugin/plugin.json',
  'chat/codex-plugin/agent-work-plan/.mcp.json',
  'chat/codex-plugin/agent-work-plan/assets/icon.png',
  'chat/codex-plugin/agent-work-plan/hooks/guard-work-plan.py',
  'chat/codex-plugin/agent-work-plan/hooks/hooks.json',
  'chat/codex-plugin/agent-work-plan/hooks/mark-waiting.py',
  'chat/codex-plugin/agent-work-plan/hooks/plan-mcp.py',
  'chat/codex-plugin/agent-work-plan/hooks/plan_agent.py',
  'chat/codex-plugin/agent-work-plan/hooks/refresh-work-plan.py',
  'chat/codex-plugin/agent-work-plan/hooks/run-event.py',
  'chat/codex-plugin/agent-work-plan/hooks/tell-supervisor.py',
]);
const SKILLS = Object.freeze(['maintain', 'messages', 'resources', 'retitle', 'skill-search', 'supervisor']);
const ROOT = 'chat/codex-plugin';

module.exports = async ({ eq, note, tmp, root }) => {
  const { render } = require(path.join(root, 'shared', 'build', 'sync-shared.js'));
  const read = (f) => fs.readFileSync(path.join(root, f));
  const differ = COPIES.filter(([copy, from]) => !read(copy).equals(read(from))).map(([copy]) => copy);
  eq(differ, [], 'each copy in the Codex plugin is the same as the shared file it is copied from');
  const stale = SKILLS.filter((n) => read(`${ROOT}/agent-work-plan/skills/${n}/SKILL.md`).toString('utf8')
    !== render(read(`shared/plugin/skills/${n}/SKILL.md`).toString('utf8'), read(`chat/codex-skill-fills/${n}-skill.txt`).toString('utf8')));
  eq(stale, [], 'each skill is its shared template filled from chat/codex-skill-fills');
  {
    const sup = read(`${ROOT}/agent-work-plan/skills/supervisor/SKILL.md`).toString('utf8');
    eq([/sends this notice for Claude Code, Codex and OpenCode conversations/.test(sup), /an OpenCode conversation "has been idle/.test(sup)], [true, false],
      'the supervisor skill says a waiting row\'s notice comes for all three agents\' conversations, not only OpenCode\'s');
    eq([/archive conversations, move conversations to another supervisor, or put a suggested answer/.test(sup), /No supervisor can move conversations/.test(sup)], [true, false],
      'and lists moving conversations to another supervisor among what only a Claude Code supervisor does');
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
  const known = new Set([...COPIES.map(([c]) => c), ...OWN, ...SKILLS.map((n) => `${ROOT}/agent-work-plan/skills/${n}/SKILL.md`)]);
  eq([all.filter((f) => !known.has(f)).sort(), [...known].filter((f) => !all.includes(f)).sort()], [[], []],
    'every file of the Codex plugin is a copy, a filled skill or one of its own, and each of those is there');
  const market = JSON.parse(read(`${ROOT}/.agents/plugins/marketplace.json`));
  eq([market.name, market.plugins.map((p) => p.name)], ['agent-tower', ['agent-work-plan']],
    'its marketplace is agent-tower with the one plugin agent-work-plan');

  /* The plugin's MCP server, started as Codex starts it, writes a plan in the data directory Codex gives this plugin. */
  const home = tmp('codex-plugin-home');
  const thread = '5e000000-0000-7000-8000-000000000042';
  const plan = path.join(home, 'plugins', 'data', 'agent-work-plan-agent-tower', `${thread}.json`);
  const lines = [{ id: 1, method: 'initialize', params: {} }, { id: 2, method: 'tools/list', params: {} },
    { id: 3, method: 'tools/call', params: { name: 'add_row', arguments: { plan, state: 'doing', title: 'Port the parser' } } }];
  const python = process.platform === 'win32' ? 'python' : 'python3';
  const r = require('child_process').spawnSync(python, [path.join(root, ROOT, 'agent-work-plan', 'hooks', 'plan-mcp.py')], {
    cwd: path.join(root, ROOT, 'agent-work-plan'), input: lines.map((l) => JSON.stringify({ jsonrpc: '2.0', ...l })).join('\n') + '\n',
    env: { ...process.env, CODEX_HOME: home }, encoding: 'utf8', timeout: 60000 });
  if (r.error) { note(`the Codex plugin's MCP server was not run: no ${python} here`); return; }
  const answers = String(r.stdout || '').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const tools = ((answers.find((a) => a.id === 2) || {}).result || {}).tools || [];
  let written = null;
  try { written = JSON.parse(fs.readFileSync(plan, 'utf8')); } catch (_) { /* not written */ }
  eq([((answers.find((a) => a.id === 1) || {}).result || {}).serverInfo, ['set_row', 'add_row', 'set_wakeup', 'set_title'].every((n) => tools.some((t) => t.name === n)),
    written && written.nodes.map((n) => [n.title, n.state])],
  [{ name: 'work_plan', version: '1.0.0' }, true, [['Port the parser', 'doing']]],
  'the plugin\'s MCP server is work_plan, offers the row, wake-up and title tools, and add_row writes the plan in the agent-work-plan-agent-tower data directory');
};
