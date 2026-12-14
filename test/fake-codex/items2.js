// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for test/parts/96w-codex-items2.js, loaded through FAKE_CODEX_EXTRA.
 *
 *   config/read            config.toml's model is FAKE_CODEX_ITEMS2_MODEL (unset: none), as Codex reads it for a folder
 *   turn/start "hooks"     a turn with the hook runs of a work plan: a UserPromptSubmit hook that adds context, a
 *                          PreToolUse hook that blocks a command (its reason the run's feedback), one that lets the next
 *                          command run, a PostToolUse hook that warns, and a Stop hook whose program is missing
 *   turn/start "images"    three image generations: one Codex saved to a file, one it gives only inline (a JPEG), and
 *                          one the account's image limit stopped
 *   turn/start "foreign"   a turn with a message of the user's that another client sent into it, with no
 *                          clientUserMessageId, after the one that began the turn
 */
const IMAGE_FILE = '/home/u/.codex/generated_images/thread/ig_saved.png';
/* The start of a JPEG's data, as Codex gives an image inline. */
const JPEG_DATA = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/';

function run(id, eventName, status, entries, more = {}) {
  return { id, eventName, handlerType: 'command', executionMode: 'sync', scope: 'turn', sourcePath: '/home/u/.codex/hooks.json', source: 'user',
    displayOrder: 0, status, statusMessage: null, startedAt: 1797000000, completedAt: status === 'running' ? null : 1797000001,
    durationMs: status === 'running' ? null : 12, entries, ...more };
}

function hooksTurn(n, turnId) {
  const both = (r) => { n('hook/started', { run: { ...r, status: 'running', entries: [], completedAt: null, durationMs: null } }); n('hook/completed', { run: r }); };
  both(run('user-prompt-submit:0', 'userPromptSubmit', 'completed', [{ kind: 'context', text: 'The project uses Python 3.12.' }]));
  both(run('pre-tool-use:1:call_a', 'preToolUse', 'blocked', [{ kind: 'feedback', text: 'Pushing is not allowed from this demo project.' }]));
  both(run('pre-tool-use:1:call_b', 'preToolUse', 'completed', []));
  n('item/started', { item: { type: 'commandExecution', id: 'call_b', command: 'echo built', cwd: '/w', status: 'inProgress', commandActions: [], aggregatedOutput: null, exitCode: null }, startedAtMs: Date.now() });
  n('item/completed', { item: { type: 'commandExecution', id: 'call_b', command: 'echo built', cwd: '/w', status: 'completed', commandActions: [], aggregatedOutput: 'built\n', exitCode: 0 }, completedAtMs: Date.now() });
  both(run('post-tool-use:2:call_b', 'postToolUse', 'completed', [{ kind: 'warning', text: 'The build cache is older than a day; run make clean.' }]));
  n('item/completed', { item: { type: 'agentMessage', id: 'm1', text: 'Built it. The push was blocked by a hook.' }, completedAtMs: Date.now() });
  both(run('stop:3', 'stop', 'failed', [{ kind: 'error', text: 'hook exited with code 127' }]));
  n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
}

function imagesTurn(n, turnId) {
  const gen = (item) => {
    n('item/started', { item: { type: 'imageGeneration', id: item.id, status: 'in_progress', revisedPrompt: null, result: '' }, startedAtMs: Date.now() });
    n('item/completed', { item: { type: 'imageGeneration', ...item }, completedAtMs: Date.now() });
  };
  gen({ id: 'ig_saved', status: 'completed', revisedPrompt: 'A bar chart of spending', result: '', savedPath: IMAGE_FILE });
  gen({ id: 'ig_inline', status: 'completed', revisedPrompt: 'A pie chart of spending', result: JPEG_DATA });
  gen({ id: 'ig_limit', status: 'failed', revisedPrompt: 'A line chart of spending', result: '', failure: { type: 'usageLimitExceeded', limitId: 'images', resetsAt: null } });
  n('item/completed', { item: { type: 'agentMessage', id: 'm2', text: 'Here are the charts.' }, completedAtMs: Date.now() });
  n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
}

function foreignTurn(n, turnId) {
  const msg = { type: 'userMessage', id: 'u-other', content: [{ type: 'text', text: 'Also check the totals.', text_elements: [] }] };
  n('item/started', { item: msg, startedAtMs: Date.now() });
  n('item/completed', { item: msg, completedAtMs: Date.now() });
  n('item/completed', { item: { type: 'agentMessage', id: 'm3', text: 'Checked the totals too.' }, completedAtMs: Date.now() });
  n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
}

const TURNS = { hooks: hooksTurn, images: imagesTurn, foreign: foreignTurn };
let seq = 0;

function handle(method, params, fake) {
  if (method === 'config/read') {
    const model = process.env.FAKE_CODEX_ITEMS2_MODEL || '';
    fake.reply({ config: { ...(model ? { model } : {}), skills: { config: [] } } });
    return true;
  }
  if (method !== 'turn/start') return false;
  const text = ((params.input || []).find((c) => c && c.type === 'text') || {}).text || '';
  const fn = TURNS[text];
  if (!fn) return false;
  const turnId = `items2-turn-${++seq}`;
  const threadId = params.threadId;
  fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  const n = (m, p) => fake.send({ method: m, params: { threadId, turnId, ...p } });
  setImmediate(() => {
    n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    const own = { type: 'userMessage', id: `u-own-${seq}`, clientId: params.clientUserMessageId || null, content: [{ type: 'text', text, text_elements: [] }] };
    n('item/started', { item: own, startedAtMs: Date.now() });
    n('item/completed', { item: own, completedAtMs: Date.now() });
    fn(n, turnId);
  });
  return true;
}

module.exports = { handle, IMAGE_FILE, JPEG_DATA };
