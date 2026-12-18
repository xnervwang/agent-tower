// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex rollouts of the entries on the user's side of a conversation and around its turns, for the test corpus and for
 * test/vscode/chat/compare/user-side.js: what the user typed (one line, many lines, long, markdown, attachments), what
 * came in while a turn ran, what hooks and other programs put in, compactions, the context Codex adds, how turns end,
 * review mode, a change of model, a fork and an old rollback. Every word and id is made up and fixed, so the same call
 * writes the same file.
 *
 * Codex 0.179 writes a rollout in one of two dialects (session_meta's history_mode), and its app-server reads each back
 * its own way:
 *
 *   paginated   what a thread started through the app-server now gets: every line has an ordinal, counted from 0, and
 *               what a client is shown comes from event_msg item_completed lines, each holding a TurnItem tagged with
 *               its PascalCase name (UserMessage, AgentMessage, HookPrompt, ContextCompaction, EnteredReviewMode, ...).
 *               Only task_started, task_complete, turn_aborted and item_completed lines make turns and items.
 *   legacy      what earlier Codex wrote: no ordinals, and the shown entries come from the fan-out events user_message,
 *               agent_message, context_compacted, entered_review_mode and exited_review_mode; a user message whose
 *               every part is a <hook_prompt> fragment comes back as a hook prompt, and thread_rolled_back drops the
 *               turns before it.
 *
 * In both, a response_item is what the model reads: a turn's context (environment, AGENTS.md, developer messages) is
 * response items alone and is never shown. Errors, warnings, reconnects and hook runs are not written at all; a failed
 * turn keeps only its task_complete's error.
 *
 * conversation({ id, cwd, start, dialect }) starts a rollout and returns a builder:
 *   turn({ parts, end, reason, error, took, model, effort, context, review })   one turn, its lines in the order given;
 *                     the earlier form { user, images, localImages, reply, before, after, contextItems } is taken too
 *   line(type, payload, at)                                                     any other line
 *   lines                                                                       the rollout
 * A turn's parts, each an array:
 *   ['user', text, { images, localImages, inputs }]   the user's message: data: URLs, image paths, more UserInput items
 *                                                     (skills, mentions) a paginated rollout keeps for the client
 *   ['reply', text, phase]                            the model's message ('final_answer' unless given)
 *   ['hook', text]                                    a Stop hook's prompt that keeps the turn going
 *   ['compaction']                                    a compaction, its summary kept for the model
 *   ['developer', text], ['context', text]            a developer message, a contextual user message (never shown)
 *   ['raw', type, payload]                            a line as given
 * `end` is 'complete' (default), 'failed' with `error` ({ message, codex_error_info }), 'aborted' with `reason`
 * ('interrupted' by default) or 'none' for a turn the file leaves open. `review` makes it a review turn ({ target,
 * hint, output }): no task_started, the review's entry and exit items around its parts.
 */

const CLI_VERSION = '0.179.0-alpha.5';
const MODEL = 'gpt-5.5';
const WINDOW = 272000;
const SUMMARY_PREFIX = 'Another language model started to solve this problem and produced a summary of its thinking process. You also have '
  + 'access to the state of the tools that were used by that language model. Use this to build on the work that has already been done and '
  + 'avoid duplicating work. Here is the summary produced by the other language model, use the information in this summary to assist with '
  + 'your own analysis:';
const iso = (ms) => new Date(Math.round(ms)).toISOString();
/* A made-up UUID of the shape Codex gives items and turns: conversation `id`'s with a kind digit for its version and,
   in its last group, the end of `id` and counter `n`, so that no two conversations share one. */
const subId = (id, kind, n) => `${id.slice(0, 14)}${kind}${id.slice(15, 24)}${id.slice(-6)}${String(n).padStart(6, '0')}`;

/*
 * A turn given in the earlier form, { user, images, localImages, reply, before, after, contextItems, ... }, as parts:
 * the user's message (none for user null), the lines of `before`, the reply (none for ''), the lines of `after`, a
 * `compacted` line among them as a compaction and its context_compacted event left to it. A turn given with `parts`, or
 * with none of those keys, as it is.
 */
const PLAIN_KEYS = ['user', 'images', 'localImages', 'elements', 'reply', 'before', 'after', 'contextItems'];
function plainTurn(given) {
  if (!given || given.parts || !PLAIN_KEYS.some((k) => k in given)) return given || {};
  const { user = 'Hello.', images = [], localImages = [], reply = 'Done.', before = [], after = [], contextItems = null, ...rest } = given;
  delete rest.elements;
  const lines = (list) => list.flatMap(([type, payload]) => {
    if (type === 'compacted') return [['compaction', String((payload && payload.message) || '')]];
    if (type === 'event_msg' && payload && payload.type === 'context_compacted') return [];
    return [['raw', type, payload]];
  });
  const parts = [...(user === null ? [] : [['user', user, { images, localImages }]]), ...lines(before), ...(reply ? [['reply', reply]] : []), ...lines(after)];
  return { ...rest, parts, ...(contextItems ? { context: contextItems } : {}) };
}

function conversation({ id, cwd, start, dialect = 'paginated', model = MODEL, source = 'vscode', originator = 'codex_vscode', meta = {} }) {
  if (!['paginated', 'legacy'].includes(dialect)) throw new Error(`unknown dialect ${dialect}`);
  const paged = dialect === 'paginated';
  const lines = [];
  let clock = start;
  let ordinal = 0;
  let turns = 0;
  let items = 0;
  let first = true;
  const line = (type, payload, at = clock) => {
    lines.push(paged ? { timestamp: iso(at), ordinal: ordinal++, type, payload } : { timestamp: iso(at), type, payload });
    clock = Math.max(clock, at);
    return payload;
  };
  const itemId = () => subId(id, 'a', ++items);
  const completed = (turnId, item, at) => line('event_msg', { type: 'item_completed', thread_id: id, turn_id: turnId, item,
    started_at_ms: Math.round(at), completed_at_ms: Math.round(at) }, at);
  line('session_meta', { id, timestamp: iso(start), cwd, originator, cli_version: CLI_VERSION, source, model_provider: 'openai',
    base_instructions: { text: 'You are a coding agent.' }, history_mode: dialect, ...meta }, start);

  const write = {
    user(turnId, at, text, { images = [], localImages = [], inputs = [] } = {}) {
      const msg = itemId();
      const content = [{ type: 'input_text', text }];
      localImages.forEach((p, i) => content.push({ type: 'input_text', text: `<image name=[Image #${i + 1}] path=${JSON.stringify(p)}>` },
        { type: 'input_image', image_url: 'data:image/png;base64,iVBORw0KGgo=', detail: 'high' }, { type: 'input_text', text: '</image>' }));
      images.forEach((url) => content.push({ type: 'input_image', image_url: url, detail: 'high' }));
      line('response_item', { type: 'message', id: `msg_input_${msg}`, role: 'user', content }, at);
      if (paged) {
        completed(turnId, { type: 'UserMessage', id: msg, content: [{ type: 'text', text, text_elements: [] },
          ...localImages.map((path) => ({ type: 'local_image', path })), ...images.map((url) => ({ type: 'image', image_url: url })), ...inputs] }, at);
      } else {
        line('event_msg', { type: 'user_message', message: text, images, local_images: localImages, audio: [], local_audio: [], text_elements: [] }, at);
      }
    },
    reply(turnId, at, text, phase = 'final_answer') {
      const msg = itemId();
      line('response_item', { type: 'message', id: `msg_${msg}`, role: 'assistant', content: [{ type: 'output_text', text }], phase }, at);
      if (paged) completed(turnId, { type: 'AgentMessage', id: msg, content: [{ type: 'Text', text }], phase }, at);
      else line('event_msg', { type: 'agent_message', message: text, phase }, at);
    },
    hook(turnId, at, text) {
      const msg = `msg_${itemId()}`;
      const run = `stop:0:${cwd}/.codex/hooks.json`;
      const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      line('response_item', { type: 'message', id: msg, role: 'user', content: [{ type: 'input_text', text: `<hook_prompt hook_run_id="${run}">${esc(text)}</hook_prompt>` }] }, at);
      if (paged) completed(turnId, { type: 'HookPrompt', id: msg, fragments: [{ text, hookRunId: run }] }, at);
    },
    compaction(turnId, at, summary = 'The user asked about the retry delay of the inventory sync; it is set in src/sync/retry.ts.') {
      line('compacted', { message: `${SUMMARY_PREFIX}\n${summary}`, replacement_history: [
        { type: 'message', role: 'user', content: [{ type: 'input_text', text: `${SUMMARY_PREFIX}\n${summary}` }] }], window_number: 1 }, at);
      if (paged) completed(turnId, { type: 'ContextCompaction', id: itemId() }, at);
      else line('event_msg', { type: 'context_compacted' }, at);
    },
    developer(turnId, at, text) {
      line('response_item', { type: 'message', id: `msg_${itemId()}`, role: 'developer', content: [{ type: 'input_text', text }] }, at);
    },
    context(turnId, at, text) {
      line('response_item', { type: 'message', id: `msg_${itemId()}`, role: 'user', content: [{ type: 'input_text', text }] }, at);
    },
    raw(turnId, at, type, payload) { line(type, payload, at); },
  };

  const turn = (given = {}) => {
    const { parts = [['user', 'Hello.'], ['reply', 'Done.']], end = 'complete', reason = 'interrupted', error = null, took = 9,
      model: turnModel = model, effort = 'medium', context = null, review = null } = plainTurn(given);
    const t = clock + 60000;
    const turnId = subId(id, 'f', ++turns);
    if (!review) line('event_msg', { type: 'task_started', turn_id: turnId, root_turn_id: turnId, started_at: Math.floor(t / 1000), model_context_window: WINDOW, collaboration_mode_kind: 'default' }, t);
    if (first) {
      for (const text of context || [`<environment_context>\n  <cwd>${cwd}</cwd>\n  <shell>bash</shell>\n</environment_context>`]) write.context(turnId, t, text);
      first = false;
    }
    line('turn_context', { turn_id: turnId, cwd, approval_policy: 'on-request', sandbox_policy: { type: 'workspace-write' }, model: turnModel, effort, summary: 'auto' }, t);
    if (review) {
      const enteredId = itemId();
      if (paged) completed(turnId, { type: 'EnteredReviewMode', id: enteredId, target: review.target, user_facing_hint: review.hint }, t);
      else line('event_msg', { type: 'entered_review_mode', target: review.target, user_facing_hint: review.hint, turn_id: turnId, item_id: enteredId }, t);
    }
    const step = Math.max(1, Math.floor((took * 1000) / (parts.length + 1)));
    parts.forEach(([kind, ...a], i) => {
      if (!write[kind]) throw new Error(`unknown part ${kind}`);
      write[kind](turnId, t + (i + 1) * step - 400, ...a);
    });
    const done = t + took * 1000;
    if (review) {
      const exitedId = itemId();
      if (paged) completed(turnId, { type: 'ExitedReviewMode', id: exitedId, review_output: review.output || null }, done - 300);
      else line('event_msg', { type: 'exited_review_mode', turn_id: turnId, item_id: exitedId, review_output: review.output || null }, done - 300);
    }
    const usage = { input_tokens: 21000 + turns * 1500, cached_input_tokens: 0, output_tokens: 400, reasoning_output_tokens: 100, total_tokens: 21400 + turns * 1500 };
    line('event_msg', { type: 'token_count', info: { total_token_usage: usage, last_token_usage: usage, model_context_window: WINDOW }, rate_limits: null }, done - 100);
    const last = [...parts].reverse().find(([k]) => k === 'reply');
    const times = { started_at: Math.floor(t / 1000), completed_at: Math.floor(done / 1000), duration_ms: done - t };
    if (end === 'complete') line('event_msg', { type: 'task_complete', turn_id: turnId, root_turn_id: turnId, last_agent_message: last ? last[1] : null, ...times }, done);
    else if (end === 'failed') line('event_msg', { type: 'task_complete', turn_id: turnId, root_turn_id: turnId, last_agent_message: null, error, ...times }, done);
    else if (end === 'aborted') line('event_msg', { type: 'turn_aborted', turn_id: turnId, root_turn_id: turnId, reason, ...times }, done);
    else if (end !== 'none') throw new Error(`unknown end ${end}`);
    return turnId;
  };
  return { lines, line, turn, at: () => clock, id, cwd, dialect };
}

/* A PNG `w` by `h` of one colour, as a Buffer. */
function png(w, h, [r, g, b]) {
  const zlib = require('zlib');
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const x of buf) c = table[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const t = Buffer.from(type, 'ascii');
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(Buffer.concat([t, data])));
    return Buffer.concat([len, t, data, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => [r, g, b]).flat())]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(Buffer.concat(Array.from({ length: h }, () => row)))), chunk('IEND', Buffer.alloc(0))]);
}
const dataUrl = (buf) => `data:image/png;base64,${buf.toString('base64')}`;

module.exports = { conversation, png, dataUrl, subId, SUMMARY_PREFIX, CLI_VERSION, MODEL, iso };
