// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for test/parts/96u-codex-pagehelp.js, loaded through FAKE_CODEX_EXTRA ahead of
 * test/fake-codex/modes.js. What it answers from is the JSON file FAKE_PAGEHELP_FILE, read at each request, so that a
 * check can change it between two listings:
 *   { config: { <folder, '' for none>: { config, origins } }, threads: { <id>: [turn] }, list: [row] }
 *
 *   config/read            config.toml's settings for the request's folder, with the origin of each, as Codex gives them
 *   thread/start,          as Codex does, config.toml's model_context_window holds for a thread whose request gives
 *   thread/resume          none: it goes into the request's config, for modes.js to load the thread with (unless `stale`
 *                          is set in the file, as for a thread loaded before config.toml was changed)
 *   thread/turns/list      the turns `threads` holds for the thread, oldest first
 *   thread/items/list      their items with the turn of each, newest first, a page of `limit` at a time
 *   thread/list            `list`, Codex's rows, for a listing of the conversations a person started; none archived
 *   turn/start             "questions" runs a turn whose reply holds Codex's asynchronous questions and then its answer;
 *                          "questions steered" the same with a message of the user's after the questions; a notice
 *                          of the engine's (src/engines/codex/conversation.js NOTICE_HEAD) a turn that echoes it as
 *                          Codex does, as the turn's user message, and replies
 */
const fs = require('fs');

const NOTICE = 'Agent Tower notice, not a message from the user:';

const file = process.env.FAKE_PAGEHELP_FILE || '';
const read = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return {}; } };

/* Codex's item for questions the model asked with request_user_input_async, as Codex 0.177 gives it. */
const ASKED = Object.freeze([{ title: 'Which database?', options: ['Postgres', 'SQLite'] }, { title: 'Name the table.', options: null }]);
const asksItem = (id) => ({ type: 'agentMessage', id, text: 'Which database?\n- Postgres\n- SQLite\n\nName the table.', phase: 'final_answer', delivery: 'async', questions: ASKED });
const userItem = (id, text) => ({ type: 'userMessage', id, content: [{ type: 'text', text, text_elements: [] }] });

function handle(method, params, fake) {
  const d = read();
  if (method === 'config/read' && d.config) {
    const c = d.config[String(params.cwd || '')] || d.config[''] || { config: {}, origins: {} };
    fake.reply({ config: c.config || {}, origins: c.origins || {}, layers: null });
    return true;
  }
  if ((method === 'thread/start' || method === 'thread/resume') && d.config && !d.stale) {
    const c = d.config[String(params.cwd || '')] || d.config[''];
    const own = c && c.config && Number(c.config.model_context_window);
    if (own && !(params.config && params.config.model_context_window)) params.config = { ...(params.config || {}), model_context_window: own };
    return false;
  }
  const turns = d.threads && d.threads[params.threadId];
  if (method === 'thread/turns/list' && turns) {
    fake.reply({ data: turns.map((t) => ({ status: 'completed', startedAt: 1797000000, completedAt: 1797000001, error: null, ...t })), nextCursor: null });
    return true;
  }
  if (method === 'thread/items/list' && d.threads) {
    if (!turns) { fake.reply({ data: [], nextCursor: null, backwardsCursor: null }); return true; }
    const all = [].concat(...turns.map((t) => (t.items || []).map((item) => ({ item, turnId: t.id })))).reverse();
    const from = Number(params.cursor) || 0;
    const limit = Number(params.limit) || 50;
    const page = all.slice(from, from + limit);
    fake.reply({ data: page, nextCursor: from + limit < all.length ? String(from + limit) : null, backwardsCursor: null });
    return true;
  }
  if (method === 'thread/list' && Array.isArray(d.list) && !params.ancestorThreadId) {
    const kinds = Array.isArray(params.sourceKinds) ? params.sourceKinds : null;
    const rows = params.archived || (kinds && !kinds.includes('appServer')) ? [] : d.list;
    fake.reply({ data: rows.map((r) => ({ ...fake.thread(r.id, r.cwd || '/w'), ...r })), nextCursor: null });
    return true;
  }
  if (method === 'turn/start') {
    const text = ((params.input || []).find((c) => c.type === 'text') || {}).text || '';
    const notice = text.startsWith(NOTICE);
    if (text !== 'questions' && text !== 'questions steered' && !notice) return false;
    const turnId = `turn-${fake.uuid()}`;
    fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    setImmediate(() => {
      const n = (m, p) => fake.send({ method: m, params: { threadId: params.threadId, turnId, ...p } });
      n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
      n('item/completed', { item: userItem(`u-${turnId}`, text), completedAtMs: Date.now() });
      if (notice) {
        n('item/completed', { item: { type: 'agentMessage', id: `m-${turnId}`, text: 'Noted.', phase: 'final_answer' }, completedAtMs: Date.now() });
        n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
        return;
      }
      n('item/started', { item: asksItem(`ask-${turnId}`), startedAtMs: Date.now() });
      n('item/completed', { item: asksItem(`ask-${turnId}`), completedAtMs: Date.now() });
      if (text === 'questions steered') n('item/completed', { item: userItem(`s-${turnId}`, 'Postgres'), completedAtMs: Date.now() });
      n('item/completed', { item: { type: 'agentMessage', id: `m-${turnId}`, text: 'I asked which database to use.', phase: 'final_answer' }, completedAtMs: Date.now() });
      n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
    });
    return true;
  }
  return false;
}

module.exports = { handle, ASKED, asksItem, userItem };
