// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for the window step of a temporary Codex conversation closed while a turn runs
 * (test/vscode/chat/lib/temp-close.js), loaded through FAKE_CODEX_EXTRA:
 *   "tempclose slow <ms>"   a turn that says it starts, runs <ms> milliseconds (12000 when not given) and ends with a
 *                           reply; turn/interrupt ends it at once with the status interrupted
 */
const running = new Map();

function handle(method, params, fake) {
  if (method === 'turn/interrupt' && running.has(params.turnId)) {
    clearTimeout(running.get(params.turnId));
    running.delete(params.turnId);
    fake.reply({});
    fake.send({ method: 'turn/completed', params: { threadId: params.threadId, turn: { id: params.turnId, items: [], status: 'interrupted', error: null } } });
    return true;
  }
  if (method !== 'turn/start') return false;
  const text = ((params.input || []).find((c) => c && c.type === 'text') || {}).text || '';
  const m = /^tempclose slow(?: (\d+))?$/.exec(text.trim());
  if (!m) return false;
  const ms = Number(m[1]) || 12000;
  const threadId = params.threadId;
  const turnId = `turn-tempclose-${fake.uuid()}`;
  fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  const n = (method, p) => fake.send({ method, params: { threadId, turnId, ...p } });
  setImmediate(() => {
    n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    n('item/started', { item: { type: 'agentMessage', id: 'm0', text: '' }, startedAtMs: Date.now() });
    n('item/completed', { item: { type: 'agentMessage', id: 'm0', text: 'Starting a slow turn.' }, completedAtMs: Date.now() });
    running.set(turnId, setTimeout(() => {
      running.delete(turnId);
      n('item/completed', { item: { type: 'agentMessage', id: 'm1', text: 'Slow turn done.' }, completedAtMs: Date.now() });
      n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
    }, ms));
  });
  return true;
}

module.exports = { handle };
