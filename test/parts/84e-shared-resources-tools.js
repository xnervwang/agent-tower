// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The `resources` tool of the Codex plugin's MCP server and of the OpenCode plugin: each runs resources.py, or the
 * Codex server's Node form resources.js, so a call writes the conversation's registration in Agent Tower's own folder.
 * OpenCode's tool is there only while config.json does not switch registering off.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const THREAD = '5e000000-0000-7000-8000-0000000000b2';
const SES = 'ses_df3c20000ffeFakeSession0b3';

module.exports = async ({ eq, note, tmp, root }) => {
  const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
  const base = fs.realpathSync(tmp('resources-tools'));
  const chatHome = path.join(base, 'chat-home');
  const made = path.join(base, 'made');
  fs.mkdirSync(made);

  /* ── Codex: its server in Node, which Agent Tower's launcher starts, and in Python, kept for the conversations that
     started it before ── */
  for (const script of ['plan-mcp.js', 'plan-mcp.py']) {
    if (script.endsWith('.py') && !python) { note('no Python 3.7 or later here: the Codex server\'s Python form was not run'); continue; }
    const home = path.join(base, `codex-home-${script}`);
    const chat = path.join(base, `codex-chat-home-${script}`);
    const plan = path.join(home, 'plugins', 'data', 'agent-work-plan-agent-tower', `${THREAD}.json`);
    const call = (id, args) => ({ id, method: 'tools/call', params: { name: 'resources', arguments: args } });
    const lines = [{ id: 1, method: 'initialize', params: {} }, { id: 2, method: 'tools/list', params: {} },
      call(3, { plan, action: 'add', path: made, note: 'the build output' }), call(4, { plan, action: 'list' }),
      call(5, { plan, action: 'add', path: 'relative/path' }), call(6, { plan, action: 'remove', path: made })];
    const r = cp.spawnSync(script.endsWith('.js') ? process.execPath : python, [path.join(root, 'chat', 'codex-plugin', 'agent-work-plan', 'hooks', script)], {
      cwd: base, input: lines.map((l) => JSON.stringify({ jsonrpc: '2.0', ...l })).join('\n') + '\n',
      env: { ...process.env, CODEX_HOME: home, AGENT_TOWER_CHAT_HOME: chat, PYTHONDONTWRITEBYTECODE: '1', ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8', timeout: 60000 });
    const answers = String(r.stdout || '').trim().split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (_) { return {}; } });
    const of = (id) => (answers.find((a) => a.id === id) || {}).result || {};
    const text = (id) => ((of(id).content || [])[0] || {}).text || '';
    const tool = (of(2).tools || []).find((t) => t.name === 'resources') || {};
    const schema = tool.inputSchema || {};
    eq([Object.keys(schema.properties || {}).sort(), schema.required, (schema.properties || {}).action && schema.properties.action.enum],
      [['action', 'kind', 'move', 'note', 'path', 'plan', 'to'], ['plan', 'action'], ['add', 'drop', 'list', 'share']],
      `the Codex plugin's MCP server (${script}) offers resources with plan, action, path, kind, note, to and move`);
    let reg = null;
    try { reg = JSON.parse(fs.readFileSync(path.join(chat, 'resources', 'codex', `${THREAD}.json`), 'utf8')); } catch (_) { /* not written */ }
    eq([text(3), reg && reg.resources.map((x) => [x.path, x.kind, x.note]), text(4)],
      [`registered ${made} (dir)`, [[made, 'dir', 'the build output']], `${made} (dir) - the build output`],
      `and a call (${script}) runs resources: add writes the thread's registration in Agent Tower's folder, list reads it`);
    eq([of(5).isError, /absolute path/.test(text(5)), of(6).isError, /action is one of/.test(text(6))], [true, true, true, true],
      `a relative path, or an action resources does not have, is refused before the script runs (${script})`);
  }

  if (!python) { note('no Python 3.7 or later here: the OpenCode resources tool was not run'); return; }
  /* ── OpenCode ── */
  {
    const hooks = path.join(base, 'opencode-hooks');
    fs.mkdirSync(hooks);
    /* The scripts as the OpenCode plugin ships them: the shared ones, its plan_agent and the modules they load. */
    const shipped = path.join(root, 'chat', 'opencode-plugin', 'agent-work-plan', 'hooks');
    for (const f of fs.readdirSync(shipped)) if (fs.statSync(path.join(shipped, f)).isFile()) fs.copyFileSync(path.join(shipped, f), path.join(hooks, f));
    /* The plugin starts resources.js with Agent Tower's Node launcher in the home folder, written here for this Node. */
    const home = path.join(base, 'opencode-home');
    const keys = ['AGENT_TOWER_CHAT_HOME', 'AGENT_TOWER_CHAT_HOOKS_DIR', 'AGENT_TOWER_OPENCODE_ID', 'HOME', 'USERPROFILE'];
    const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
    Object.assign(process.env, { AGENT_TOWER_CHAT_HOME: chatHome, AGENT_TOWER_CHAT_HOOKS_DIR: hooks, AGENT_TOWER_OPENCODE_ID: 'opencode', HOME: home, USERPROFILE: home });
    require(path.join(root, 'src', 'node-launcher.js')).write({ home, execPath: process.execPath, electron: false });
    const file = path.join(root, 'chat', 'opencode-plugin', 'agent-work-plan', 'index.js');
    const start = async () => {
      delete require.cache[require.resolve(file)];
      const plugin = require(file);
      const added = [];
      const ctx = {
        session: { hook: async () => ({ dispose: async () => {} }) },
        tool: { transform: async (fn) => { const mine = []; fn({ add: (t) => mine.push(t) }); added.push(...mine); return { dispose: async () => { added.length = 0; } }; } },
        event: { subscribe: ({ signal }) => ({ [Symbol.asyncIterator]: () => ({ next: () => new Promise((res) => signal.addEventListener('abort', () => res({ done: true }), { once: true })) }) }) },
      };
      const stop = await plugin.setup(ctx);
      return { added, stop };
    };
    try {
      const on = await start();
      const tool = on.added.find((t) => t.name === 'resources');
      const said = tool ? (await tool.execute({ action: 'add', path: made, kind: 'dir' }, { sessionID: SES })).content : '';
      let reg = null;
      try { reg = JSON.parse(fs.readFileSync(path.join(chatHome, 'resources', 'opencode', `${SES}.json`), 'utf8')); } catch (_) { /* not written */ }
      const relative = tool ? (await tool.execute({ action: 'drop', path: 'made' }, { sessionID: SES })).content : '';
      await on.stop();
      eq([!!tool, said, reg && reg.resources.map((x) => [x.path, x.kind]), /absolute path/.test(relative)],
        [true, `registered ${made} (dir)`, [[made, 'dir']], true],
        'the OpenCode plugin has a resources tool that runs resources.js for the session it is called in, and refuses a relative path');
      fs.mkdirSync(path.join(chatHome, 'plans'), { recursive: true });
      fs.writeFileSync(path.join(chatHome, 'plans', 'config.json'), JSON.stringify({ resources: false }));
      const off = await start();
      const names = off.added.map((t) => t.name);
      await off.stop();
      eq([names.includes('resources'), names.includes('set_title')], [false, true],
        'with config.json\'s resources false, which the token mode writes, the tool is not registered');
    } finally {
      for (const k of keys) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
      delete require.cache[require.resolve(file)];
    }
  }
};
