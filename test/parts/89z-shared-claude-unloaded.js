// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The two notes of Claude Code's plugin that have no setting of their own, the supervisor note (steward.py run as a hook)
 * and the note on a message from another conversation (tell-message-from.py, run by run-event.py), add nothing while
 * the plugin's config.json says `unloaded`, as the token mode's Interface features writes it: a claude program that
 * loaded the plugin before goes on running its hooks. steward.py --key, which the Codex and OpenCode plugins run after
 * checking `unloaded` themselves, answers as before.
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

module.exports = async ({ eq, note, tmp, root }) => {
  const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
  if (!python) { note('no Python 3.7 or later here: the checks of the unloaded Claude Code plugin were not run'); return; }
  const shared = path.join(root, 'shared', 'plugin');
  const hooks = path.join(tmp('unloaded-plugin'), 'hooks');
  fs.mkdirSync(hooks, { recursive: true });
  for (const f of fs.readdirSync(path.join(shared, 'hooks'))) fs.copyFileSync(path.join(shared, 'hooks', f), path.join(hooks, f));
  for (const f of fs.readdirSync(path.join(shared, 'claude')).filter((x) => x.endsWith('.py'))) {
    fs.copyFileSync(path.join(shared, 'claude', f), path.join(hooks, f));
  }
  const d = tmp('unloaded-data');
  fs.writeFileSync(path.join(d, 'stewards.json'), JSON.stringify({ version: 4,
    stewards: { [LEAD]: { manages: [M], at: 1, title: 'Release supervisor', names: { [M]: 'Fix the build' } } },
    leads: { [M]: { lead: LEAD, term: 1, at: 1, why: 'first' } } }));
  const env = { ...process.env, PYTHONDONTWRITEBYTECODE: '1', CLAUDE_CONFIG_DIR: tmp('unloaded-config'), AGENT_TOWER_SUPERVISORS: d };
  const setUnloaded = (v) => fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify(v === undefined ? {} : { unloaded: v }));
  const payload = JSON.stringify({ session_id: M, hook_event_name: 'UserPromptSubmit', prompt: MESSAGE });
  /* The text a hook adds for this turn, or "" when it adds nothing. */
  const added = (script, args = []) => {
    const r = cp.spawnSync(python, ['-B', path.join(hooks, script), ...args, d], { input: payload, encoding: 'utf8', env });
    if (!r.stdout.trim()) return r.stderr ? `(stderr) ${r.stderr.slice(-400)}` : '';
    if (args.includes('--key')) return r.stdout;
    try { return JSON.parse(r.stdout).hookSpecificOutput.additionalContext || ''; } catch (_) { return `(stdout) ${r.stdout}`; }
  };

  setUnloaded(undefined);
  const lead = added('steward.py'), message = added('run-event.py');
  eq([lead.startsWith(LEAD_NOTE), message.includes(MESSAGE_NOTE)], [true, true],
    'with no `unloaded` in config.json a Claude Code conversation gets the supervisor note and the note on a message from another conversation');

  setUnloaded(true);
  const quietLead = added('steward.py'), quietMessage = added('run-event.py');
  eq([quietLead, quietMessage.includes(MESSAGE_NOTE)], ['', false],
    'while config.json says `unloaded`, steward.py adds nothing and run-event.py leaves out the note on a message from another conversation');
  eq(added('steward.py', ['--key', `claude-code:${M}`]).startsWith(LEAD_NOTE), true,
    '  and steward.py --key, which the Codex and OpenCode plugins run after their own check of `unloaded`, still answers');

  setUnloaded(false);
  eq([added('steward.py').startsWith(LEAD_NOTE), added('run-event.py').includes(MESSAGE_NOTE)], [true, true],
    'once `unloaded` is false again both notes come back from the next turn');
};
