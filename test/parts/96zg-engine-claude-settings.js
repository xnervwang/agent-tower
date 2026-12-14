// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code engine and the window's settings for its conversations (src/engines/claude/index.js and
 * conversation.js): when they change, each open conversation says its options again, so the mode option gains or
 * loses Bypass permissions as allowDangerouslySkipPermissions allows it, and a conversation in Bypass permissions goes
 * back to Ask before edits once they no longer allow it, its running program switched at once; and Show Status's token
 * mode line says whether the notices when a detached command stops are on, as the settings say.
 */
const fs = require('fs');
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
  const modeNow = (opts) => ((opts || []).find((o) => o.id === 'mode') || {}).value;
  settings.allowDangerouslySkipPermissions = true;
  for (const fn of subs) fn();
  await c.setOption('mode', 'bypassPermissions');
  settings.allowDangerouslySkipPermissions = false;
  for (const fn of subs) fn();
  eq([modeNow(c.options()), modeNow(evs.filter((e) => e.type === 'options').pop().options), modes(c.options()).includes('bypassPermissions')], ['default', 'default', false],
    'a conversation in Bypass permissions whose program does not run goes back to Ask before edits once the settings no longer allow it');

  /* With its program running, in a conversation no page shows. */
  {
    const { fakeProgram } = require('./96b-engine-claude.js');
    const fake = path.join(tmp('claude-settings-fake'), 'fake-claude.js');
    fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
    const live = createEngine({
      env: { ...process.env, PATH: '/nowhere', CLAUDE_CONFIG_DIR: tmp('claude-settings-config2') }, storageDir: tmp('claude-settings-store2'),
      channels: () => [{ name: 'Fake', program: process.execPath, args: [fake], env: {} }], log: () => {},
      claudeSettings: () => ({ ...settings }),
      onDidChangeSettings: (fn) => { subs.add(fn); return { dispose: () => subs.delete(fn) }; },
    });
    try {
      settings.allowDangerouslySkipPermissions = true;
      const r = await live.createSession(tmp('claude-settings-cwd2'), {});
      const seen = [];
      r.on((ev) => seen.push(ev));
      await r.send('hello');
      await r.setOption('mode', 'bypassPermissions');
      const before = modeNow(r.options());
      settings.allowDangerouslySkipPermissions = false;
      for (const fn of subs) fn();
      const end = Date.now() + 5000;
      while (Date.now() < end && modeNow((seen.filter((e) => e.type === 'options').pop() || {}).options) !== 'default') await new Promise((res) => setTimeout(res, 20));
      eq([before, r.running(), modeNow(seen.filter((e) => e.type === 'options').pop().options), modeNow(r.options())], ['bypassPermissions', true, 'default', 'default'],
        'one whose program runs is switched back to Ask before edits in that program, which keeps running, and says its options again');
    } finally {
      await live.dispose();
    }
  }

  const tokenLine = async () => (await engine.statusRows()).find((l) => /^Token mode in Claude Code conversations/.test(l)) || '';
  const on = await tokenLine();
  settings.detachedEndNotices = false;
  const off = await tokenLine();
  eq([/detached command stops on/.test(on), /detached command stops off/.test(off)], [true, true],
    'Show Status says whether the notices when a detached command stops are on, as the settings say');
  await engine.dispose();
  eq(subs.size, 0, 'the engine stops listening to the settings when it is disposed');
};
