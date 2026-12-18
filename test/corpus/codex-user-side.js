// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex rollouts of the entries on the user's side of a conversation and around its turns, for the test corpus and for
 * test/vscode/chat/compare/user-side.js: what the user typed (one line, many lines, long, markdown, attachments), what
 * came in while a turn ran, what hooks and other programs put in, compactions, the context Codex adds, how turns end,
 * the errors and warnings of a session, review mode, a change of model, a fork and an undo.
 *
 * conversation({ id, cwd, start }) starts a rollout as Codex 0.179 writes one (session_meta first, then for each turn
 * its task_started event, its turn_context, the user's message as a response item and a user_message event, the reply,
 * a token_count event and the turn's end) and returns a builder: turn({ ... }) adds a turn, line(type, payload, at)
 * adds any other line, and `lines` is the rollout. Every word and id is made up and fixed, so the same call writes the
 * same file.
 */

const CLI_VERSION = '0.179.0-alpha.5';
const MODEL = 'gpt-5.5';
const WINDOW = 272000;
const iso = (ms) => new Date(Math.round(ms)).toISOString();
/* The id of turn `n` of conversation `id`: the conversation's id with its last twelve digits made the turn's number. */
const turnIdOf = (id, n) => `${id.slice(0, 24)}${String(n + 1).padStart(12, '0')}`.replace(/^(.{14})./, '$1f');

function conversation({ id, cwd, start, model = MODEL, source = 'vscode', originator = 'codex_vscode', extraMeta = {} }) {
  const lines = [];
  let clock = start;
  let turns = 0;
  const line = (type, payload, at = clock) => { lines.push({ timestamp: iso(at), type, payload }); clock = Math.max(clock, at); return payload; };
  line('session_meta', { id, timestamp: iso(start), cwd, originator, cli_version: CLI_VERSION, source, model_provider: 'openai',
    base_instructions: { text: 'You are a coding agent.' }, ...extraMeta }, start);
  /* The first turn's context, which Codex puts before the first message and never shows. */
  let first = true;
  /*
   * A turn: `user` the text typed (or null for a turn with none), `images` data URLs and `localImages` paths that came
   * with it, `elements` its text_elements, `reply` the model's answer ('' for none), `end` 'complete' (default),
   * 'aborted' with `reason` ('interrupted' by default), or 'none' for a turn still running; `before` and `after` lines
   * of [type, payload] put after the user's message and before the turn's end; `took` how many seconds it ran.
   */
  const turn = ({ user = 'Hello.', images = [], localImages = [], elements = [], reply = 'Done.', end = 'complete', reason = 'interrupted',
    before = [], after = [], took = 9, model: turnModel = model, effort = 'medium', contextItems = null } = {}) => {
    const t = clock + 60000;
    const turnId = turnIdOf(id, turns++);
    line('event_msg', { type: 'task_started', turn_id: turnId, started_at: Math.floor(t / 1000), model_context_window: WINDOW, collaboration_mode_kind: 'default' }, t);
    line('turn_context', { turn_id: turnId, cwd, approval_policy: 'on-request', sandbox_policy: { type: 'workspace-write' }, model: turnModel, effort, summary: 'auto' }, t);
    if (first) {
      for (const text of contextItems || [`<environment_context>\n  <cwd>${cwd}</cwd>\n  <shell>bash</shell>\n</environment_context>`]) {
        line('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text }] }, t);
      }
      first = false;
    }
    if (user !== null) {
      const content = [...images.map((url) => ({ type: 'input_image', image_url: url })), { type: 'input_text', text: user }];
      line('response_item', { type: 'message', role: 'user', content }, t);
      line('event_msg', { type: 'user_message', message: user, images, local_images: localImages, text_elements: elements }, t);
    }
    for (const [type, payload, at] of before) line(type, payload, at === undefined ? t + 1000 : t + at * 1000);
    const done = t + took * 1000;
    if (reply) {
      line('response_item', { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: reply }], phase: 'final_answer' }, done - 400);
      line('event_msg', { type: 'agent_message', message: reply, phase: 'final_answer' }, done - 400);
    }
    for (const [type, payload, at] of after) line(type, payload, at === undefined ? done - 200 : t + at * 1000);
    const usage = { input_tokens: 21000 + turns * 1500, cached_input_tokens: 0, output_tokens: 400, reasoning_output_tokens: 100, total_tokens: 21400 + turns * 1500 };
    line('event_msg', { type: 'token_count', info: { total_token_usage: usage, last_token_usage: usage, model_context_window: WINDOW }, rate_limits: null }, done - 100);
    if (end === 'complete') {
      line('event_msg', { type: 'task_complete', turn_id: turnId, last_agent_message: reply || null, started_at: Math.floor(t / 1000),
        completed_at: Math.floor(done / 1000), duration_ms: done - t }, done);
    } else if (end === 'aborted') {
      line('event_msg', { type: 'turn_aborted', turn_id: turnId, reason }, done);
    }
    return turnId;
  };
  return { lines, line, turn, at: () => clock, id, cwd };
}

module.exports = { conversation, turnIdOf, CLI_VERSION, MODEL, iso };
