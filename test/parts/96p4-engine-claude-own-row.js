// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a page's model list needs from the Claude Code engine to keep the row of a conversation's chosen model once the
 * program's list no longer has it (chat/src/host/claude-own-model-row.js): the program run the choice is held on
 * (conversation.js pickHeldBy), which is '' while no program runs or the choice comes only from the settings, changes
 * with each run, and is passed on by the conversation host (remoteFields); and the account each model was listed for
 * (index.js listModels listedFor), from the program's initialize answer. Against the stand-in program of
 * 96b-engine-claude.js, in folders made for this check.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, wait, root }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const until = async (fn, ms, what) => {
    const end = Date.now() + ms;
    for (;;) {
      const v = fn();
      if (v) return v;
      if (Date.now() > end) throw new Error(`${what} timed out`);
      await wait(50);
    }
  };

  const fake = path.join(tmp('ownrow-fake'), 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
  const config = tmp('ownrow-config');
  fs.mkdirSync(path.join(config, 'sessions'), { recursive: true });
  const cwd = tmp('ownrow-cwd');
  const dataDir = path.join(tmp('ownrow-data'), 'engines', 'claude');
  const chan = { name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_CHANNEL: 'Fake' } };
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const engine = createEngine({ env, dataDir, channels: () => [chan], log: () => {} });
  try {
    const c = await engine.createSession(cwd, {});
    eq([c.remoteFields.includes('pickHeldBy'), c.pickHeldBy()], [true, ''], 'before a program runs, the choice is held by none, and the conversation host passes the field on');
    eq((await engine.listModels()).some((m) => 'listedFor' in m), false, 'before any program has run, the aliases the engine lists name no account');
    await withTimeout(c.start(), 20000, 'the start');
    eq([c.running(), c.pickHeldBy()], [true, ''], 'a program runs, but the choice is still the settings\' alone: not held');
    await withTimeout(c.send('hi'), 20000, 'the first message');
    const first = c.pickHeldBy();
    eq(first, `${c.pid()}:1`, 'once the program has begun a turn, the choice is held by that run');
    eq([...new Set((await engine.listModels()).map((m) => m.listedFor))], [JSON.stringify({ apiProvider: 'firstParty' })],
      'each listed model names the account it was listed for');
    await withTimeout(c.setModel('claude/claude-fake-2'), 20000, 'the pick');
    eq(c.pickHeldBy(), first, 'a pick on the same run keeps it');
    process.kill(c.pid());
    await until(() => !c.running(), 20000, 'the program\'s end');
    eq(c.pickHeldBy(), '', 'once the program has exited, the choice is held by none');
    await withTimeout(c.send('again'), 20000, 'the next message');
    eq([c.pickHeldBy() !== first, c.pickHeldBy().endsWith(':2')], [true, true], 'the next program gets a new run key');
    c.dispose();
    const picked = await engine.createSession(cwd, { model: 'claude/claude-fake-2' });
    await withTimeout(picked.start(), 20000, 'the start of a conversation with a model of its own');
    eq(picked.pickHeldBy(), `${picked.pid()}:1`, 'a conversation started on a model of its own holds it from its program\'s start');
    picked.dispose();
    await wait(0);
  } finally {
    await engine.dispose();
  }
};
