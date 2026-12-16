// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Checks the settings the chat window test gives the window of lib/agent-logos.js: its Claude Code channel, run by the
   Claude Code engine (src/engines/claude/), leaves a conversation that the engine lists in its folder, under the title
   it was renamed to, once the program has stopped, as the step's empty pages list the folder's latest conversations
   after every tab was closed. */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const logos = require('./lib/agent-logos');
const { TURN } = require('./helper/claude-stand-in');
const { createEngine } = require(path.join(ROOT, 'src', 'engines', 'claude', 'index.js'));

const tmp = (name) => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `agent-logos-${name}-`)));

test("the step's Claude Code conversation stays in its folder's list, renamed, after its program has stopped", async (t) => {
  const cwd = tmp('cwd');
  fs.writeFileSync(path.join(cwd, TURN.read.file), `${TURN.read.content}\n`);
  const channels = logos.settings(tmp('run'))['agentTower.chat.claude.channels'];
  const env = { ...process.env, CLAUDE_CONFIG_DIR: tmp('config') };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const storageDir = tmp('storage');
  const engine = () => createEngine({ env, storageDir, channels: () => channels, log: () => {}, claudeSettings: () => ({}) });
  const first = engine();
  const c = await first.createSession(cwd, {});
  const end = await Promise.race([c.send('Look around the project.'),
    new Promise((_, reject) => { const x = setTimeout(() => reject(new Error('the turn did not end in 30 s')), 30000); x.unref(); })]);
  assert.strictEqual(end.type, 'turnEnd');
  await c.rename('Claude Code chat');
  await first.dispose();
  const second = engine();
  t.after(() => second.dispose());
  const rows = await second.listSessions({ folders: [cwd] });
  assert.deepStrictEqual(rows.map((r) => [r.id, r.title]), [[c.id, 'Claude Code chat']],
    'the conversation is listed in its folder, under the title it was renamed to, by an engine that did not run it');
});
