// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The models a Claude Code program lists as ones the account cannot use (its initialize answer's unavailable_models,
 * src/engines/claude/index.js keepModels, unavailableModels): kept with the channel's models, marked, but left out of
 * the engine's list (listModels), which every other picker reads. A conversation reports them as its program listed
 * them, or as its channel's program last listed them until its own program answers, and the conversation host passes
 * that field on (remoteFields). A listed model's overflow and disabled marks reach the list. Also the model the
 * settings name (conversation.js savedModel), Default when they name none, whatever was picked. Against the stand-in
 * program of 96b-engine-claude.js, with those fields in its initialize answer, in folders made for this check.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, wait, root }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);

  const ROW = "{ value: 'claude-fake-2', resolvedModel: 'claude-fake-2', displayName: 'Fake Two', description: 'Another model', supportsEffort: false }],";
  const source = fakeProgram.toString();
  eq(source.includes(ROW), true, 'the stand-in\'s model list has the row after which the check adds models');
  const more = "{ value: 'claude-fake-2', resolvedModel: 'claude-fake-2', displayName: 'Fake Two', description: 'Another model', supportsEffort: false, overflow: true },"
    + " { value: 'claude-fake-3', displayName: 'Fake Three', description: 'A third model', overflow: true, disabled: true }],"
    + " unavailable_models: [{ value: 'claude-locked-1', resolvedModel: 'claude-locked-1', displayName: 'Locked One', description: 'Not on this plan' }, { value: 7 }],";
  const fake = path.join(tmp('locked-fake'), 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${source.replace(ROW, more)})();\n`);

  const config = tmp('locked-config');
  fs.mkdirSync(path.join(config, 'sessions'), { recursive: true });
  const cwd = tmp('locked-cwd');
  const dataDir = path.join(tmp('locked-data'), 'engines', 'claude');
  const chan = { name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_CHANNEL: 'Fake' } };
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const engine = createEngine({ env, dataDir, channels: () => [chan], log: () => {} });
  const shape = (l) => l.map((m) => [m.id, !!m.overflow, !!m.disabled]);
  try {
    const c = await engine.createSession(cwd, {});
    eq([c.remoteFields.includes('unavailableModels'), c.remoteFields.includes('savedModel'), c.unavailableModels(), c.savedModel()], [true, true, [], 'claude/default'],
      'before any program lists them a conversation has no locked models, and with no model in the settings the saved one is Default; the conversation host passes both fields on');
    await withTimeout(c.send('hi'), 20000, 'the first message');
    eq(shape(await engine.listModels()), [['claude/default', false, false], ['claude/claude-fake-2', true, false], ['claude/claude-fake-3', true, true]],
      'the engine\'s list has the models on offer with their marks, and not the ones the account cannot use');
    eq(c.unavailableModels().map((m) => [m.id, m.name, m.description, m.resolvedModel]), [['claude/claude-locked-1', 'Locked One', 'Not on this plan', 'claude-locked-1']],
      'the conversation reports the models its program listed, named as the engine names models, leaving out one with no name');
    const kept = JSON.parse(fs.readFileSync(path.join(dataDir, 'claude-models.json'), 'utf8')).Fake;
    eq(kept.map((m) => [m.value, m.unavailable === true]), [['default', false], ['claude-fake-2', false], ['claude-fake-3', false], ['claude-locked-1', true]],
      'they are kept with the channel\'s models, after them, marked');
    const next = await engine.createSession(cwd, {});
    eq(next.unavailableModels().map((m) => m.id), ['claude/claude-locked-1'], 'a conversation whose program has not answered gives those its channel\'s program listed last');
    const again = createEngine({ env, dataDir, channels: () => [chan], log: () => {} });
    try {
      const later = await again.createSession(cwd, {});
      eq([later.unavailableModels().map((m) => m.id), shape(await again.listModels()).length], [['claude/claude-locked-1'], 3], 'and so does one of an engine started later, from the file');
      later.dispose();
    } finally { await again.dispose(); }
    await withTimeout(c.setModel('claude/claude-fake-2'), 20000, 'the pick');
    eq([c.modelSelection(), c.savedModel()], ['claude/claude-fake-2', 'claude/default'], 'a pick is what the list checks; the saved model stays the one the settings name');
    c.dispose();
    next.dispose();
    await wait(0);
  } finally {
    await engine.dispose();
  }
};
