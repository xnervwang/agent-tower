// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Prompt suggestions of a Claude Code conversation on a third-party provider, as Claude Code's own panel has them: its
 * program makes none on Amazon Bedrock, Google Vertex AI, Microsoft Foundry and the like unless
 * CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION is on (src/engines/claude/conversation.js suggestionsWithheld()). A program
 * whose variables choose such a provider is started with them off; one whose answer to initialize names one is paused
 * once it answers, and a suggestion it sends all the same does not reach the page. The messages are shaped like those
 * of Claude Code 2.1.347 run with stream-json, with made-up ids; the program is a stand-in in this process.
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '3c9e1f7a-6b2d-4e8f-a1c5-0d7b9e2f4a68';
const SUGGESTION = 'Run the tests';

/*
 * A spawn that starts a stand-in program in this process. It answers initialize with `account` in its answer (none when
 * null), get_settings and every other request with success; a message is a turn whose reply is "ok", with the
 * program's prompt suggestion SUGGESTION sent before the turn's result, so that the turn has ended once both reached
 * the conversation. Every line the conversation writes is kept in `seen` of its start.
 */
function scripted({ account = null } = {}) {
  const starts = [];
  const spawn = (command, args) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 64000 + starts.length;
    const seen = [];
    const out = (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); };
    const answer = (id, response) => out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        seen.push(m);
        const sub = m.type === 'control_request' ? m.request.subtype : '';
        if (sub === 'initialize') {
          answer(m.request_id, { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1' }], current_permission_mode: 'default', ...(account ? { account } : {}) });
        } else if (sub === 'get_settings') answer(m.request_id, { applied: { model: 'claude-fake-1', effort: 'medium' }, effective: {} });
        else if (sub) answer(m.request_id, {});
        else if (m.type === 'user') {
          out({ type: 'command_lifecycle', command_uuid: m.uuid, state: 'started', session_id: SID });
          out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd: '/w' });
          out({ type: 'user', message: m.message, session_id: SID, parent_tool_use_id: null, uuid: m.uuid, isReplay: true });
          out({ type: 'assistant', message: { model: 'claude-fake-1', id: `m-${seen.length}`, role: 'assistant', content: [{ type: 'text', text: 'ok' }] }, parent_tool_use_id: null, session_id: SID });
          out({ type: 'prompt_suggestion', suggestion: SUGGESTION, uuid: `ps-${seen.length}`, session_id: SID });
          out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
        }
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    starts.push({ args, seen });
    return c;
  };
  return { spawn, starts };
}

module.exports = async ({ eq, tmp, root }) => {
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const PROVIDER_VARS = ['CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_FOUNDRY', 'CLAUDE_CODE_USE_ANTHROPIC_AWS', 'CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD', 'CLAUDE_CODE_USE_MANTLE', 'CLAUDE_CODE_USE_VERTEX'];
  /* The environment the checks start the program in: none of the variables that choose a provider or force
     suggestions, whatever the environment of the check itself has. */
  const baseEnv = (config) => {
    const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
    for (const k of [...PROVIDER_VARS, C.SUGGESTION_VAR]) delete env[k];
    return env;
  };
  const conversation = (fake, { env, channelEnv = {}, cwd }) => C.createConversation({
    ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: channelEnv }], claudeSettings: () => ({}) },
    cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null,
  });
  const listen = (c) => { const evs = []; c.on((ev) => evs.push(ev)); return evs; };
  const requests = (start, subtype) => start.seen.filter((m) => m.type === 'control_request' && m.request.subtype === subtype).map((m) => m.request);
  const shown = (evs) => evs.filter((e) => e.type === 'promptSuggestion').map((e) => e.suggestion);
  /* One conversation's turn: what the program was started with, what it was told, and what reached the page. With
     `between`, it is called after the turn and a second turn follows, so that what it had the conversation write has
     reached the program, which reads its input in order, before the second message. */
  const turn = async (what, { account = null, channelEnv = {}, settingsEnv = null, between = null } = {}) => {
    const config = tmp(`claude-sugg-provider-config-${what}`);
    const cwd = tmp(`claude-sugg-provider-cwd-${what}`);
    if (settingsEnv) fs.writeFileSync(path.join(config, 'settings.json'), JSON.stringify({ env: settingsEnv }));
    const fake = scripted({ account });
    const c = conversation(fake, { env: baseEnv(config), channelEnv, cwd });
    const evs = listen(c);
    try {
      await withTimeout(c.send('Fix the parser.'), 5000, `the turn (${what})`);
      if (between) {
        between(c);
        await withTimeout(c.send('And the lexer.'), 5000, `the second turn (${what})`);
      }
      return { initialize: requests(fake.starts[0], 'initialize')[0].promptSuggestions, paused: requests(fake.starts[0], 'set_prompt_suggestions_paused').map((r) => r.paused), shown: shown(evs) };
    } finally { c.dispose(); }
  };

  /* ---------- suggestionsWithheld() ---------- */
  {
    const layers = (vars) => [{ from: 'the environment VS Code runs in', vars }];
    eq([
      C.suggestionsWithheld(layers({}), null),
      C.suggestionsWithheld(layers({ CLAUDE_CODE_USE_BEDROCK: '1' }), null),
      C.suggestionsWithheld(layers({ CLAUDE_CODE_USE_VERTEX: 'true' }), null),
      C.suggestionsWithheld(layers({ CLAUDE_CODE_USE_BEDROCK: '0' }), null),
      C.suggestionsWithheld(layers({ CLAUDE_CODE_USE_POWERSHELL_TOOL: '1' }), null),
    ], [false, true, true, false, false],
    'before the answer, a variable that chooses a third-party provider withholds suggestions; one turned off, or one that chooses no provider, does not');
    eq([
      C.suggestionsWithheld(layers({}), { account: { apiProvider: 'bedrock' } }),
      C.suggestionsWithheld(layers({}), { account: { apiProvider: 'foundry' } }),
      C.suggestionsWithheld(layers({ CLAUDE_CODE_USE_BEDROCK: '1' }), { account: { apiProvider: 'firstParty' } }),
      C.suggestionsWithheld(layers({ CLAUDE_CODE_USE_BEDROCK: '1' }), { account: {} }),
      C.suggestionsWithheld(layers({}), { account: {} }),
    ], [true, true, false, true, false],
    'with the answer, the provider it names decides, firstParty being Anthropic\'s own API; an answer naming none leaves it to the variables');
    eq([
      C.suggestionsWithheld(layers({ CLAUDE_CODE_USE_BEDROCK: '1', [C.SUGGESTION_VAR]: 'true' }), null),
      C.suggestionsWithheld([...layers({ CLAUDE_CODE_USE_BEDROCK: '1' }), { from: 'settings.json', vars: { [C.SUGGESTION_VAR]: '1' } }], { account: { apiProvider: 'bedrock' } }),
      C.suggestionsWithheld([...layers({ [C.SUGGESTION_VAR]: '1' }), { from: 'settings.json', vars: { [C.SUGGESTION_VAR]: 'false' } }], { account: { apiProvider: 'bedrock' } }),
    ], [false, false, true],
    'CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION on where the program reads it keeps them, a later layer that turns it off does not');
  }

  /* ---------- a conversation on a third-party provider ---------- */
  {
    const r = await turn('bedrock-env', { channelEnv: { CLAUDE_CODE_USE_BEDROCK: '1' }, account: { apiProvider: 'bedrock' } });
    eq(r, { initialize: false, paused: [], shown: [] },
      'with its channel choosing Amazon Bedrock the program is started with suggestions off and told nothing more, and a suggestion it sends does not reach the page');
  }
  {
    const r = await turn('vertex-settings', { settingsEnv: { CLAUDE_CODE_USE_VERTEX: '1' }, account: { apiProvider: 'vertex' } });
    eq(r.initialize, false, 'the env of the user\'s settings file choosing Google Vertex AI starts it with them off too');
  }
  {
    const r = await turn('bedrock-answer', { account: { apiProvider: 'bedrock' } });
    eq(r, { initialize: true, paused: [true], shown: [] },
      'with no variable choosing it, a program whose answer to initialize names Amazon Bedrock is paused once it answers, and what it sends all the same does not reach the page');
  }
  {
    const r = await turn('bedrock-hidden-shown', {
      account: { apiProvider: 'bedrock' },
      between: (c) => { c.pauseSuggestions(true); c.pauseSuggestions(false); },
    });
    eq(r.paused, [true], 'the tab hidden and shown again does not let them go on');
  }
  {
    const r = await turn('bedrock-env-hidden', {
      channelEnv: { CLAUDE_CODE_USE_BEDROCK: '1' }, account: { apiProvider: 'bedrock' },
      between: (c) => { c.pauseSuggestions(true); c.pauseSuggestions(false); },
    });
    eq(r.paused, [], 'a program started with them off for its provider is not told to pause them or go on as the tab hides and shows');
  }
  {
    const r = await turn('bedrock-forced', { channelEnv: { CLAUDE_CODE_USE_BEDROCK: '1', [C.SUGGESTION_VAR]: 'true' }, account: { apiProvider: 'bedrock' } });
    eq(r, { initialize: true, paused: [], shown: [SUGGESTION] },
      'with CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION on, as Claude Code\'s panel has it, a program on Amazon Bedrock makes them and the page shows them');
  }
  {
    const r = await turn('first-party', { account: { apiProvider: 'firstParty' } });
    eq(r, { initialize: true, paused: [], shown: [SUGGESTION] }, 'with Anthropic\'s own API the suggestion reaches the page, and the program is not paused');
  }
};
