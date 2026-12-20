// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The tools the Antigravity work plan plugin's MCP server (hooks/plan-mcp.py) lists are sent to Gemini as function
 * declarations, and Gemini refuses the whole request when one of them breaks its rules: an empty string among an
 * enum's values is answered with INVALID_ARGUMENT "enum[n]: cannot be empty", so every turn fails. Each tool's
 * inputSchema is checked here for what Gemini's function calling documentation states (parameters are an object, not a
 * top-level anyOf or oneOf) and for empty enum values; and taking who a row waits on off it, which an empty value used
 * to say, is done with the value none, through the tools and through the row command alike.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = 'chat/antigravity-plugin/agent-work-plan';
const CONV = 'c0ffee00-0000-4000-8000-0000000000c3';

/* Every enum in `schema`, with the path to it. */
function enums(schema, at = '', out = []) {
  if (Array.isArray(schema)) { schema.forEach((s, i) => enums(s, `${at}[${i}]`, out)); return out; }
  if (!schema || typeof schema !== 'object') return out;
  if (Array.isArray(schema.enum)) out.push([at || '.', schema.enum]);
  for (const [k, v] of Object.entries(schema)) if (k !== 'enum' && v && typeof v === 'object') enums(v, `${at}.${k}`, out);
  return out;
}

module.exports = async ({ eq, note, tmp, root }) => {
  const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
  if (!python) { note('no Python 3.7 or later here: the Antigravity plan tools were not run'); return; }

  const home = tmp('agy-plan-tools-home');
  const plugin = path.join(home, '.gemini', 'config', 'plugins', 'agent-work-plan');
  fs.cpSync(path.join(root, ROOT), plugin, { recursive: true });
  const data = path.join(home, '.gemini', 'plugins', 'data', 'agent-work-plan-agent-tower');
  fs.mkdirSync(data, { recursive: true });
  const env = { ...process.env, HOME: home, USERPROFILE: home, AGENT_TOWER_CHAT_HOME: path.join(home, '.agent-tower-chat'),
    AGENT_WORK_PLAN_HOME: path.join(home, '.agent-work-plan') };
  delete env.AGENT_TOWER_ANTIGRAVITY_PANEL;
  const plan = path.join(data, `${CONV}.json`);
  const held = () => fs.writeFileSync(plan, JSON.stringify({ nodes: [
    { title: 'A', state: 'discussing', waitingOn: 'user', question: 'Which parser?', asked: '2026-01-02T03:04:05Z' },
    { title: 'B', state: 'waiting', waitingOn: 'build' }] }));
  const rows = () => { try { return JSON.parse(fs.readFileSync(plan, 'utf8')).nodes; } catch (_) { return []; } };
  const mcp = (msgs) => {
    const r = cp.spawnSync(python, ['-B', path.join(plugin, 'hooks', 'plan-mcp.py')], { cwd: plugin, encoding: 'utf8', env: { ...env, PLUGIN_ROOT: plugin },
      input: msgs.map((m, i) => JSON.stringify({ jsonrpc: '2.0', id: i + 1, ...m })).join('\n') + '\n', timeout: 60000 });
    const replies = new Map();
    for (const line of String(r.stdout || '').split('\n').filter(Boolean)) { try { const v = JSON.parse(line); replies.set(v.id, v); } catch (_) { /* skipped */ } }
    return replies;
  };

  const tools = ((mcp([{ method: 'initialize', params: { protocolVersion: '2025-06-18' } }, { method: 'tools/list' }]).get(2) || {}).result || {}).tools || [];
  eq(tools.length > 0, true, 'plan-mcp.py lists its tools');
  eq(tools.filter((t) => !t.inputSchema || t.inputSchema.type !== 'object' || t.inputSchema.anyOf || t.inputSchema.oneOf).map((t) => t.name), [],
    'each tool\'s parameters are an object, not a top-level anyOf or oneOf union, as Gemini\'s function calling requires');
  eq(tools.flatMap((t) => enums(t.inputSchema).filter(([, vals]) => vals.some((v) => typeof v !== 'string' || v === '')).map(([at, vals]) => `${t.name} ${at}: ${JSON.stringify(vals)}`)), [],
    'no enum in any tool\'s inputSchema has an empty or non-string value, which Gemini refuses with INVALID_ARGUMENT for every turn');
  {
    const waits = tools.filter((t) => t.inputSchema && t.inputSchema.properties && t.inputSchema.properties.waiting_on).map((t) => [t.name, t.inputSchema.properties.waiting_on.enum]);
    eq(waits, ['set_row', 'add_row'].map((n) => [n, ['user', 'build', 'someone', 'session', 'other', 'none']]),
      'set_row and add_row take waiting_on as one of the five parties or none');
  }

  held();
  {
    const r = mcp([{ method: 'tools/call', params: { name: 'set_row', arguments: { plan, row: '1', waiting_on: 'none' } } },
      { method: 'tools/call', params: { name: 'set_row', arguments: { plan, row: '2', state: 'doing', waiting_on: 'none' } } }]);
    const [a, b] = rows();
    eq([[1, 2].map((id) => ((r.get(id) || {}).result || {}).isError), a.state, 'waitingOn' in a, 'question' in a, 'asked' in a, b.state, 'waitingOn' in b],
      [[false, false], 'discussing', false, false, false, 'doing', false],
      'set_row with waiting_on none takes who the row waits on off it, and the question with it, and keeps its state unless one is given');
  }
  held();
  {
    const r = mcp([{ method: 'tools/call', params: { name: 'add_row', arguments: { plan, state: 'todo', title: 'C', waiting_on: 'none' } } }]);
    const c = rows()[2] || {};
    eq([((r.get(1) || {}).result || {}).isError, c.title, c.state, 'waitingOn' in c], [false, 'C', 'todo', false], 'add_row takes waiting_on none as no one');
  }

  /* The row command, the fallback the injected block names, takes the same word for the same change. */
  const row = (folder, file, args) => cp.spawnSync(python, ['-B', path.join(folder, 'hooks', 'plan-row.py'), file, ...args], { encoding: 'utf8', env, timeout: 60000 });
  held();
  {
    const r = row(plugin, plan, ['set', '1', '--waiting-on', 'none']);
    const a = rows()[0];
    eq([r.status, 'waitingOn' in a, 'question' in a], [0, false, false], 'the Antigravity plugin\'s plan-row.py takes --waiting-on none as an empty --waiting-on');
  }
  /* The plugins of the other agents keep taking an empty value only; none stays a value they refuse. */
  for (const [agent, id] of [['claude', CONV], ['codex', CONV], ['opencode', 'ses_0fakeSessionForPlanTools']]) {
    const theirs = path.join(home, `${agent}-plugin`);
    fs.cpSync(path.join(root, 'chat', `${agent}-plugin`, 'agent-work-plan'), theirs, { recursive: true });
    const file = path.join(home, `${agent}-plans`, `${id}.json`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ nodes: [{ title: 'A', state: 'waiting', waitingOn: 'build' }] }));
    const r = row(theirs, file, ['set', '1', '--waiting-on', 'none']);
    eq([r.status, /--waiting-on is one of user, build, someone, session, other, not 'none'/.test(r.stderr || ''), JSON.parse(fs.readFileSync(file, 'utf8')).nodes[0].waitingOn],
      [1, true, 'build'], `${agent}'s plan-row.py still refuses --waiting-on none and leaves the row as it was`);
  }
};
