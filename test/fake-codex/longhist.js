// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Long Codex conversations for test/parts/96zx-longhist-engine.js, made from their thread ids so that any app-server
 * started for a check serves the same ones. thread/turns/list pages them as Codex 0.177 does: newest first unless
 * sortDirection is 'asc', `limit` turns a page, and a cursor that is JSON naming a place in the rollout (rolloutOrdinal);
 * the turns before a cursor's place come after it, and a place past the newest turn gives the newest again
 * (turns-page.js).
 *
 *   LONG     23 turns "Message 1" to "Message 23", with a review's own turn (rootTurnId the 19th) kept just before the
 *            19th, as Codex keeps it before the turn that asked for it
 *   SHORT    3 turns
 *   PLAIN    12 turns, whose cursors name no place ("page-<n>")
 *
 * Each turn has the user's message and a reply ("Reply <n>"); the review's turn has its prompt and "Inner reply".
 */
/* The model provider the stand-in reports for a conversation (thread-provider.js). */
const PROVIDER = require('./thread-provider');
const { turnsPage } = require('./turns-page');

const LONG = '01a2c0de-0000-7000-8000-000000000023';
const SHORT = '01a2c0de-0000-7000-8000-000000000003';
const PLAIN = '01a2c0de-0001-7000-8000-000000000012';

const T0 = 1797000000;
/* The turns of `id`, oldest first, each with its place in the rollout. */
function turnsOf(id) {
  const n = id === LONG ? 23 : id === SHORT ? 3 : id === PLAIN ? 12 : 0;
  const out = [];
  let place = 10;
  const turn = (tid, root, items, at) => ({ id: tid, rootTurnId: root, status: 'completed', error: null, startedAt: at, completedAt: at + 5, durationMs: 5000, items, place: place += 10 });
  for (let i = 1; i <= n; i++) {
    const tid = `${id.slice(-4)}-turn-${i}`;
    if (id === LONG && i === 19) {
      out.push(turn(`${id.slice(-4)}-review`, tid, [
        { type: 'userMessage', id: 'u-review', content: [{ type: 'text', text: 'Review the changes', text_elements: [] }] },
        { type: 'agentMessage', id: 'a-review', text: 'Inner reply' },
      ], T0 + i * 60 - 30));
    }
    out.push(turn(tid, tid, [
      { type: 'userMessage', id: `u-${i}`, content: [{ type: 'text', text: `Message ${i}`, text_elements: [] }] },
      { type: 'agentMessage', id: `a-${i}`, text: `Reply ${i}` },
    ], T0 + i * 60));
  }
  return out;
}

const known = (id) => id === LONG || id === SHORT || id === PLAIN;
/* PLAIN's cursors, which name no place in the rollout. */
const plainCursors = { cursorOf: (place) => `page-${place}`, placeOf: (cursor) => Number(String(cursor).slice(5)) };
const shown = ({ place, ...t }, full) => ({ ...t, items: full ? t.items : [], itemsView: full ? 'full' : 'notLoaded' });

function threadOf(id, turns) {
  return { id, sessionId: id, preview: 'Message 1', name: 'A long one', cwd: '/w', createdAt: T0, updatedAt: T0 + 2000, recencyAt: T0 + 2000,
    status: { type: 'idle' }, model: 'gpt-test', modelProvider: PROVIDER, source: 'vscode', path: null, historyMode: 'paginated', turns };
}

function handle(method, params, fake) {
  const id = params && params.threadId;
  if (!known(id)) return false;
  const all = turnsOf(id);
  switch (method) {
    case 'thread/resume':
      fake.reply({ thread: threadOf(id, params.excludeTurns ? [] : all.map((t) => shown(t, true))), model: 'gpt-test', modelProvider: PROVIDER, reasoningEffort: 'medium',
        approvalPolicy: 'on-request', sandbox: { type: 'readOnly', networkAccess: false } });
      return true;
    case 'thread/read':
      fake.reply({ thread: threadOf(id, params.includeTurns ? all.map((t) => shown(t, true)) : []) });
      return true;
    case 'thread/turns/list':
      fake.reply(turnsPage(all.map(({ place, ...turn }) => ({ turn, at: place })), params, id === PLAIN ? plainCursors : { threadId: id }));
      return true;
    default:
      return false;
  }
}

module.exports = { handle, LONG, SHORT, PLAIN, turnsOf };
