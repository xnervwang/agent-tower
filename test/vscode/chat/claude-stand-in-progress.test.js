// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Checks that the stand-in claude program (helper/claude-stand-in.js) sends a task_progress message as each call of a
   subagent begins, as the program (2.1.352) does. The message carries the program's description of the call
   ("Reading", "Writing" or "Editing" with the file relative to its folder; "Running" with a command's description, or
   the command itself; "Searching for" with a pattern; "Finding" with a glob; otherwise the task's own description), the
   tool, and the number of calls so far. Also checks that the Claude Code engine passes these messages on to the
   subagent's events as its `progress`. */
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const STAND_IN = path.join(__dirname, 'helper', 'claude-stand-in.js');
const TURN = require(path.join(__dirname, 'helper', 'stand-in-turns', 'claude-sub-progress.js'));
const { createEngine } = require(path.join(ROOT, 'src', 'engines', 'claude', 'index.js'));

const tmp = (name) => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `claude-stand-in-${name}-`)));
const WORDS = ['Reading src/a.js', 'Writing notes.txt', 'Editing notes.txt', 'Running List files in src directory', 'Running wc -l src/b.js', 'Searching for TODO', 'Finding **/*.md', TURN.AGENT.description];

test('each call of a subagent comes after the program\'s task_progress message for it', () => {
  const cwd = tmp('progress');
  const r = cp.spawnSync(process.execPath, [STAND_IN, '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose'], {
    cwd, encoding: 'utf8', timeout: 20000, env: { ...process.env, CLAUDE_CONFIG_DIR: tmp('progress-config') },
    input: `${JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: '[turn:claude-sub-progress] go' }] } })}\n` });
  const lines = r.stdout.trim().split('\n').map((l) => JSON.parse(l));
  const agent = lines.find((m) => m.type === 'assistant' && !m.parent_tool_use_id && m.message.content[0].name === 'Agent').message.content[0].id;
  const seen = [];
  lines.forEach((m, i) => {
    if (m.type !== 'assistant' || m.parent_tool_use_id !== agent || m.message.content[0].type !== 'tool_use') return;
    const before = lines[i - 1];
    seen.push([m.message.content[0].name, before.type, before.subtype, before.tool_use_id, before.description, before.last_tool_name, before.usage.tool_uses]);
  });
  assert.deepStrictEqual(seen, TURN.CALLS(cwd).map(([name], i) => [name, 'system', 'task_progress', agent, WORDS[i], name, i + 1]));
  assert.ok(lines.filter((m) => m.subtype === 'task_progress').every((m) => m.usage.total_tokens === 0), 'no tokens are counted');
});

test('the engine gives the subagent\'s events what the stand-in\'s progress said', async (t) => {
  const cwd = tmp('progress-engine');
  const channels = () => [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN], env: {} }];
  const env = { ...process.env, CLAUDE_CONFIG_DIR: tmp('progress-engine-config') };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const engine = createEngine({ env, storageDir: tmp('progress-storage'), channels, log: () => {}, claudeSettings: () => ({}) });
  t.after(() => engine.dispose());
  const c = await engine.createSession(cwd, {});
  const events = [];
  c.on((ev) => events.push(ev));
  await Promise.race([c.send('[turn:claude-sub-progress] go'),
    new Promise((_, reject) => { const x = setTimeout(() => reject(new Error('the turn did not end in 30 s')), 30000); x.unref(); })]);
  const steps = events.filter((e) => e.type === 'subagent' && !e.event && e.status === 'running' && e.progress).map((e) => [e.progress.step, e.progress.tool, e.progress.toolUses])
    .filter((s, i, all) => i === 0 || JSON.stringify(s) !== JSON.stringify(all[i - 1]));
  assert.deepStrictEqual(steps, TURN.CALLS(cwd).map(([name], i) => [i === WORDS.length - 1 ? name : WORDS[i], name, i + 1]),
    'each progress message gives the next event its step (the tool where the words are the task\'s own), its tool and its count');
});
