// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The token mode in a Codex conversation that is already open. Such a conversation goes on running the plugin's hooks
 * after Interface features tells Codex not to load the plugin, so each hook that adds text reads the plugin's
 * config.json, which Agent Tower rewrites at each change of mode (src/engines/codex/plugin.js settingsValues). From the
 * next message the supervisor note (tell-supervisor.py) and the note on a message from another conversation
 * (tell-message-from.py, which run-event.py runs) are left out in Interface features, as nothing is added in a Claude
 * Code conversation then, and come back in every other mode. The modes are written here by the extension's own code, in
 * the order a user may choose them: All, Interface, All again, Essential, Custom.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, note, tmp, root }) => {
  const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
  if (!python) { note('no Python 3.7 or later here: the Codex plugin\'s notes under the token mode were not checked'); return; }
  const plugin = require(path.join(root, 'src', 'engines', 'codex', 'plugin.js'));
  const names = require(path.join(root, 'src', 'engines', 'codex', 'plugin-names'));
  const hooks = path.join(root, 'chat', 'codex-plugin', 'agent-work-plan', 'hooks');
  const codexHome = tmp('tokenmode-codex-home');
  const sup = tmp('tokenmode-supervisors');
  const data = names.planDir(codexHome);
  const env = { ...process.env, PYTHONDONTWRITEBYTECODE: '1', CODEX_HOME: codexHome, AGENT_TOWER_SUPERVISORS: sup,
    AGENT_WORK_PLAN_HOME: tmp('tokenmode-shared'), CLAUDE_CONFIG_DIR: tmp('tokenmode-claude') };

  /* A Codex supervisor S that the user gave one Codex conversation M to look after. */
  const S = '5e000000-0000-7000-8000-000000000051', M = '5e000000-0000-7000-8000-000000000052';
  fs.writeFileSync(path.join(sup, 'stewards.json'), JSON.stringify({ version: 5,
    stewards: { [`codex:${S}`]: { manages: [`codex:${M}`], at: 1, title: 'Release supervisor', names: { [`codex:${M}`]: 'Fix the build' } } },
    leads: { [`codex:${M}`]: { lead: `codex:${S}`, term: 1, at: 1, why: 'first' } } }));

  /* What a hook adds to the turn, as Codex reads its answer: "" when it prints nothing. */
  const added = (script, payload) => {
    const r = cp.spawnSync(python, [path.join(hooks, script), data], { input: JSON.stringify(payload), env, encoding: 'utf8', timeout: 120000 });
    const out = String(r.stdout || '').trim();
    if (!out) return '';
    try { return String(JSON.parse(out).hookSpecificOutput.additionalContext || ''); } catch (_) { return `unreadable: ${out.slice(0, 200)}`; }
  };
  const turn = (thread, prompt) => ({ hook_event_name: 'UserPromptSubmit', session_id: thread, turn_id: 'turn-1', prompt });

  const seen = [];
  for (const mode of ['all', 'interface', 'all', 'essential', 'custom']) {
    plugin.writeSettings(codexHome, plugin.settingsValues({ mode }));
    const lead = added('tell-supervisor.py', turn(M, 'Go on.'));
    const list = added('tell-supervisor.py', turn(S, 'Go on.'));
    seen.push([mode, /^Your lead supervisor is (still )?"Release supervisor"/.test(lead), /^You are the supervisor of 1 conversation/.test(list),
      [lead, list].filter((t) => t === '').length]);
  }
  eq(seen, [['all', true, true, 0], ['interface', false, false, 2], ['all', true, true, 0], ['essential', true, true, 0], ['custom', true, true, 0]],
    'in an open Codex conversation, Interface features leaves out the supervisor note, for the supervised conversation and for its supervisor, '
    + 'from the next message: the hook adds nothing; back in All features it comes again from the next message, and Essential features and Custom keep it');

  /* A turn that brings a message from the supervisor, as Agent Tower types one in (messaging.first_line). */
  const relayed = `Message from "Release supervisor" (codex:${S}), not from the user:\nCheck the build.`;
  const told = [];
  for (const mode of ['all', 'interface', 'all', 'essential', 'custom']) {
    plugin.writeSettings(codexHome, plugin.settingsValues({ mode }));
    const text = added('run-event.py', turn(M, relayed));
    told.push([mode, /^You received a message from another conversation in this turn/.test(text), text === '']);
  }
  eq(told, [['all', true, false], ['interface', false, true], ['all', true, false], ['essential', true, false], ['custom', true, false]],
    'a turn that brings a message from another conversation gets no note about it in Interface features, and nothing else is added to it either; '
    + 'in All features again, Essential features and Custom it gets the note');
};
