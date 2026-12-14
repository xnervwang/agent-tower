// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code engine and the window's settings for its conversations (src/engines/claude/index.js and
 * conversation.js): when they change, each open conversation says its options again, so the mode option gains or
 * loses Bypass permissions as allowDangerouslySkipPermissions allows it; and Show Status's token mode line says
 * whether the notices when a detached command stops are on, as the settings say.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const config = tmp('claude-settings-config');
  const cwd = tmp('claude-settings-cwd');
  const settings = { allowDangerouslySkipPermissions: false, detachedEndNotices: true };
  const subs = new Set();
  const engine = createEngine({
    env: { ...process.env, PATH: '/nowhere', CLAUDE_CONFIG_DIR: config }, storageDir: tmp('claude-settings-store'),
    channels: () => [{ name: 'Claude Code', program: process.execPath, args: [], env: {} }], log: () => {},
    claudeSettings: () => ({ ...settings }),
    onDidChangeSettings: (fn) => { subs.add(fn); return { dispose: () => subs.delete(fn) }; },
  });
  const modes = (opts) => ((opts || []).find((o) => o.id === 'mode') || { values: [] }).values.map((v) => v.value);
  const c = await engine.createSession(cwd, {});
  const evs = [];
  c.on((ev) => evs.push(ev));
  eq(modes(c.options()).includes('bypassPermissions'), false, 'with Bypass permissions not allowed, the mode option does not offer it');
  settings.allowDangerouslySkipPermissions = true;
  for (const fn of subs) fn();
  const said = evs.filter((e) => e.type === 'options').pop();
  eq([!!said, said && modes(said.options).includes('bypassPermissions')], [true, true],
    'when the settings allow it, the open conversation says its options again with Bypass permissions');
  settings.allowDangerouslySkipPermissions = false;
  for (const fn of subs) fn();
  eq(modes(evs.filter((e) => e.type === 'options').pop().options).includes('bypassPermissions'), false, 'and without it again once they do not');

  const tokenLine = async () => (await engine.statusRows()).find((l) => /^Token mode in Claude Code conversations/.test(l)) || '';
  const on = await tokenLine();
  settings.detachedEndNotices = false;
  const off = await tokenLine();
  eq([/detached command stops on/.test(on), /detached command stops off/.test(off)], [true, true],
    'Show Status says whether the notices when a detached command stops are on, as the settings say');
  await engine.dispose();
  eq(subs.size, 0, 'the engine stops listening to the settings when it is disposed');
};
