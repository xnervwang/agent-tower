// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The two notes of Claude Code's plugin that have no setting of their own, the supervisor note (steward.js run as a hook)
 * and the note on a message from another conversation (tell-message-from.js, run by run-event.js), add nothing while
 * the plugin's config.json says `unloaded`, as the token mode's Interface features writes it: a claude program that
 * loaded the plugin before goes on running its hooks. steward.js --key, which the Codex and OpenCode plugins run after
 * checking `unloaded` themselves, answers as before. Run in a copy of the Claude Code plugin (which node build/copies.js
 * makes from shared/plugin/).
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const S = (n) => `${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
const LEAD = S(1), M = S(4);
const PEER = 'codex:0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a61';
const MESSAGE = `Message from "Release checks" (${PEER}), not from the user:\nRun the tests.`;
const MESSAGE_NOTE = 'You received a message from another conversation in this turn';
const LEAD_NOTE = 'Your lead supervisor is ';

module.exports = async ({ eq, tmp, root }) => {
  const plugin = tmp('unloaded-plugin');
  fs.cpSync(path.join(root, 'chat', 'claude-plugin', 'agent-work-plan'), plugin, { recursive: true });
  const hooks = path.join(plugin, 'hooks');
  const d = tmp('unloaded-data');
  fs.writeFileSync(path.join(d, 'stewards.json'), JSON.stringify({ version: 4,
    stewards: { [LEAD]: { manages: [M], at: 1, title: 'Release supervisor', names: { [M]: 'Fix the build' } } },
    leads: { [M]: { lead: LEAD, term: 1, at: 1, why: 'first' } } }));
  const env = { ...process.env, CLAUDE_CONFIG_DIR: tmp('unloaded-config'), AGENT_TOWER_SUPERVISORS: d };
  const setUnloaded = (v) => fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify(v === undefined ? {} : { unloaded: v }));
  const payload = JSON.stringify({ session_id: M, hook_event_name: 'UserPromptSubmit', prompt: MESSAGE });
  /* The text a hook adds for this turn, or "" when it adds nothing. */
  const added = (script, args = []) => {
    const r = cp.spawnSync(process.execPath, [path.join(hooks, script), ...args, d], { input: payload, encoding: 'utf8', env });
    if (!r.stdout.trim()) return r.stderr ? `(stderr) ${r.stderr.slice(-400)}` : '';
    if (args.includes('--key')) return r.stdout;
    try { return JSON.parse(r.stdout).hookSpecificOutput.additionalContext || ''; } catch (_) { return `(stdout) ${r.stdout}`; }
  };

  setUnloaded(undefined);
  const lead = added('steward.js'), message = added('run-event.js');
  eq([lead.startsWith(LEAD_NOTE), message.includes(MESSAGE_NOTE)], [true, true],
    'with no `unloaded` in config.json a Claude Code conversation gets the supervisor note and the note on a message from another conversation');

  setUnloaded(true);
  const quietLead = added('steward.js'), quietMessage = added('run-event.js');
  eq([quietLead, quietMessage.includes(MESSAGE_NOTE)], ['', false],
    'while config.json says `unloaded`, steward.js adds nothing and run-event.js leaves out the note on a message from another conversation');
  eq(added('steward.js', ['--key', `claude-code:${M}`]).startsWith(LEAD_NOTE), true,
    '  and steward.js --key, which the Codex and OpenCode plugins run after their own check of `unloaded`, still answers');

  setUnloaded(false);
  eq([added('steward.js').startsWith(LEAD_NOTE), added('run-event.js').includes(MESSAGE_NOTE)], [true, true],
    'once `unloaded` is false again both notes come back from the next turn');
};
