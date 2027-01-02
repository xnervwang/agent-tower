// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model a new Claude Code conversation starts on where Agent Tower gives its program none
 * (src/engines/claude/index.js startModel, which the router's startModels() asks for Choose Model for New
 * Conversations): the one the user settings' `model` names, as the program reads it, named as the row of the models
 * the first channel's program listed last that it is (its value, its resolved model, or the same without the
 * million-token mark), else as the settings name it; Default when they name none; ANTHROPIC_MODEL over them, as the
 * program takes it. No program is started: the settings file and the kept list are the check's own.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const config = tmp('start-model-config');
  const dataDir = path.join(tmp('start-model-data'), 'engines', 'claude');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'claude-models.json'), JSON.stringify({ Fake: [
    { value: 'default', displayName: 'Default (recommended)' },
    { value: 'opus', resolvedModel: 'claude-fake-opus-9', displayName: 'Opus' },
    { value: 'sonnet', resolvedModel: 'claude-fake-sonnet-9', displayName: 'Sonnet' },
  ] }));
  const chan = { name: 'Fake', program: process.execPath, args: ['-e', ''], env: {} };
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT', 'ANTHROPIC_MODEL']) delete env[k];
  const cwd = tmp('start-model-cwd');
  const settings = (o) => fs.writeFileSync(path.join(config, 'settings.json'), JSON.stringify(o));
  const engine = createEngine({ env, dataDir, channels: () => [chan], log: () => {} });
  try {
    eq(typeof engine.startModel, 'function', 'the engine says the model its new conversations start on');
    settings({ theme: 'dark' });
    eq(await engine.startModel({ cwd }), 'claude/default', 'the settings name no model: Default');
    settings({ model: 'opus' });
    eq(await engine.startModel({ cwd }), 'claude/opus', 'the model the settings name, as its row');
    settings({ model: 'claude-fake-sonnet-9' });
    eq(await engine.startModel({ cwd }), 'claude/sonnet', 'a model named as a row resolves it is that row');
    settings({ model: 'opus[1m]' });
    eq(await engine.startModel({ cwd }), 'claude/opus', 'the million-token mark of a listed row\'s model');
    settings({ model: 'claude-fake-haiku-1' });
    eq(await engine.startModel({ cwd }), 'claude/claude-fake-haiku-1', 'a model no row is: as the settings name it');
    const over = createEngine({ env: { ...env, ANTHROPIC_MODEL: 'sonnet' }, dataDir, channels: () => [chan], log: () => {} });
    try {
      eq(await over.startModel({ cwd }), 'claude/sonnet', 'ANTHROPIC_MODEL over the settings, as the program takes it');
    } finally { await over.dispose(); }
  } finally {
    await engine.dispose();
  }
};
