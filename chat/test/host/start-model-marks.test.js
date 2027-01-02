// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Choose Model for New Conversations marks, in the list of every agent's models, the model each agent's new
 * conversations start with now (the router's startModels(): its settings, the model used last that Agent Tower keeps,
 * Claude Code's settings.json and Codex's config.toml), in the row's second line, as the model menu's row of the
 * settings for new conversations says it. An agent whose new conversations start on no model Agent Tower can name
 * (agy's own default, OpenCode's first message asking) has none marked. The list of an OpenCode conversation's first
 * message, that conversation's own choice, marks none.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const fake = require('./fake-vscode');
const { createModels } = require('../../src/host/models');

const OPUS = { id: 'claude/opus', name: 'Opus', providerId: 'claude', vendor: 'Anthropic' };
const DEF = { id: 'claude/default', name: 'Default (recommended)', providerId: 'claude', vendor: 'Anthropic' };
const GPT = { id: 'codex/gpt-5.5', name: 'gpt-5.5', providerId: 'codex', vendor: 'openai' };
const MINI = { id: 'codex/gpt-5.4-mini', name: 'gpt-5.4-mini', providerId: 'codex', vendor: 'openai' };
const GEM = { id: 'antigravity/gemini-3-flash', invokeId: 'gemini-3-flash', name: 'Gemini 3 Flash', providerId: 'antigravity', vendor: 'Google' };
const KIMI = { id: 'amazon-bedrock/moonshotai.kimi-k2.5', invokeId: 'moonshotai.kimi-k2.5', providerId: 'amazon-bedrock', name: 'Kimi K2.5', contextWindow: 256000 };
const GROK = { id: 'amazon-bedrock/us.xai.grok-4.7', invokeId: 'us.xai.grok-4.7', providerId: 'amazon-bedrock', name: 'Grok 4.7' };

function setup(starts) {
  const { vscode, control } = fake.create();
  const asked = [];
  const m = createModels({ vscode, listModels: async () => [OPUS, DEF, GPT, MINI, GEM, KIMI, GROK],
    startModels: async () => { asked.push(1); if (starts instanceof Error) throw starts; return starts; } });
  control.state.pickAnswer = () => undefined;
  return { m, control, asked };
}
const rows = (s) => s.control.state.picks[0].list.filter((i) => i.model).map((i) => [i.model.id, i.detail || '']);

test('each agent\'s model its new conversations start with is marked in its row', async () => {
  const s = setup({ claude: 'claude/default', codex: 'codex/gpt-5.4-mini', antigravity: 'antigravity/gemini-3-flash', opencode: 'amazon-bedrock/moonshotai.kimi-k2.5' });
  await s.m.pick();
  assert.deepStrictEqual(rows(s), [
    ['claude/opus', ''],
    ['claude/default', 'New Claude Code conversations start with this model'],
    ['codex/gpt-5.5', ''],
    ['codex/gpt-5.4-mini', 'New Codex conversations start with this model'],
    ['antigravity/gemini-3-flash', 'New Antigravity conversations start with this model'],
    ['amazon-bedrock/moonshotai.kimi-k2.5', 'New OpenCode conversations start with this model · 256K context'],
    ['amazon-bedrock/us.xai.grok-4.7', ''],
  ]);
  const handbook = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'docs', 'chat.md'), 'utf8');
  assert.match(handbook, /`New Claude Code conversations start with this model`/, 'the handbook quotes the row\'s words');
});

test('an agent whose new conversations start on no model named here has none marked; the first message\'s list marks none', async () => {
  const s = setup({ claude: 'claude/opus' });
  await s.m.pick();
  assert.deepStrictEqual(rows(s).filter(([, d]) => /start with this model/.test(d)).map(([id]) => id), ['claude/opus']);
  const failed = setup(new Error('the host is gone'));
  await failed.m.pick();
  assert.deepStrictEqual(rows(failed).filter(([, d]) => d && !/context$/.test(d)), [], 'nothing marked when the router cannot say');
  const first = setup({ opencode: 'amazon-bedrock/moonshotai.kimi-k2.5' });
  await first.m.pick(undefined, { agent: 'opencode', firstMessage: true });
  assert.deepStrictEqual(rows(first).map(([, d]) => d), ['256K context', ''], 'an OpenCode conversation\'s first message');
  assert.strictEqual(first.asked.length, 0, 'which does not ask the router');
});

test('the window gives the command the router\'s startModels() for its folder, in the conversation host too', async () => {
  const root = path.join(__dirname, '..', '..', '..');
  const src = fs.readFileSync(path.join(root, 'chat', 'index.js'), 'utf8');
  assert.match(src, /createModels\(\{ vscode, listModels: \(\) => backend\.listModels\(\), startModels: \(\) => backend\.startModels\(\{ cwd: folder\(\) \}\),/);
  for (const f of [['src', 'agent-host', 'remote.js'], ['src', 'agent-host', 'host.js']]) {
    const calls = /const CALLS = (?:Object\.freeze\()?\[([^\]]*)\]/.exec(fs.readFileSync(path.join(root, ...f), 'utf8'));
    assert.ok(calls && /'startModels'/.test(calls[1]), `${f.join('/')}: a window may call startModels() in the host`);
  }
  const { createBackend } = require('../../src/host/backend');
  const b = createBackend({ load: () => ({ createBackend: () => ({ startModels: async (o) => ({ claude: `claude/${o.cwd}` }) }) }) });
  assert.deepStrictEqual(await b.startModels({ cwd: 'w' }), { claude: 'claude/w' }, 'the chat pages\' backend passes it on');
  const none = createBackend({ load: () => ({ createBackend: () => ({}) }) });
  none.listen();
  assert.deepStrictEqual(await none.startModels({ cwd: 'w' }), {}, 'and answers none where the module has no startModels()');
});
