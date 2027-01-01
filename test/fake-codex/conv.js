// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for test/parts/96u-codex-conv.js, loaded through FAKE_CODEX_EXTRA: what a
 * conversation's turns, forks and follow-up messages do in Codex 0.177. What it keeps of each thread is in the JSON file
 * FAKE_CONV_STATE, so that another stand-in process opening the thread sees it, as another app-server reads Codex's
 * records.
 *
 *   thread/start, thread/resume, thread/read   a thread with its model and effort (the request's, else the config
 *                                 default gpt-test and medium, as config.toml gives them), its source when it is a
 *                                 fork (forkedFromId), and createdAt
 *   thread/fork                   a new thread with the turns up to lastTurnId or before beforeTurnId, each keeping its
 *                                 id, with the request's model and config.model_reasoning_effort, else config.toml's
 *   thread/turns/list             the turns kept, a page at a time as Codex 0.177 gives them (turns-page.js): newest
 *                                 first unless sortDirection is asc, `limit` of them, and a cursor for the ones
 *                                 before; their items only with itemsView full
 *   thread/revert                 drops beforeTurnId and every later turn
 *   turn/start                    "hold", or a text that begins "hold ", runs until fake/release (it then completes) or
 *                                 turn/interrupt, a queued one too; "reroute" is
 *                                 one in which Codex sends model/rerouted; any other text a turn that answers
 *                                 "Done: <text>". Each turn keeps its user message (id u-<turn id>, clientId the
 *                                 request's clientUserMessageId) and the model it ran with
 *   turn/steer                    the message goes into the running turn as a user message item
 *   thread/queue/add, list, update, delete, reorder, start   Codex's queue of messages for the next turns: a message
 *                                 added while the thread is idle starts a turn at once; one added while a turn runs
 *                                 waits, and each turn that completes starts the next one queued, each a turn of its
 *                                 own; an interrupted turn leaves the queue waiting until the next turn/start or
 *                                 thread/queue/start; thread/queue/start while a turn runs is refused. Each change
 *                                 sends thread/queue/changed
 *   review/start                  inline only (detached is refused as Codex 0.177 refuses it): a turn with an
 *                                 enteredReviewMode and an exitedReviewMode item
 *   fake/started                  answered at once; see FAKE_CONV_STARTED_AFTER
 *
 * With FAKE_CONV_STARTED_AFTER naming a method, the first turn this process starts holds back its turn/started and
 * what follows it until a request of that method comes, and sends them just before answering that request: the
 * client then has read turn/start's answer, and sent that request, before it reads that the turn has begun.
 */
const fs = require('fs');
/* The model provider the stand-in reports for a conversation (thread-provider.js). */
const PROVIDER = require('./thread-provider');
const { turnsPage, byIndex } = require('./turns-page');

const stateFile = process.env.FAKE_CONV_STATE || '';
const read = () => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch (_) { return {}; } };
/* Written whole through a file beside it: a reader, a test or another stand-in, finds the old content or the new. */
const write = (s) => { if (stateFile) { const tmp = `${stateFile}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(s)); fs.renameSync(tmp, stateFile); } };
const of = (s, id) => (s[id] = s[id] || { turns: [], queue: [], model: 'gpt-test', effort: 'medium', createdAt: 1797000000 });
/* The turn running in this process, by thread: { id, hold }. And whether a thread's queue waits after an interrupt. */
const running = new Map();
const paused = new Set();
let seq = 0;
/* FAKE_CONV_STARTED_AFTER: the method whose request lets the first turn's start out, and what that turn holds back. */
let startAfter = process.env.FAKE_CONV_STARTED_AFTER || '';
const heldStart = [];
/* Thread ids of this process's own, so that a thread one stand-in started is not numbered again by the next. */
const threadId = () => `01a2${(process.pid % 0x10000).toString(16).padStart(4, '0')}-0000-7000-8000-${String(++seq).padStart(12, '0')}`;
const now = () => Math.floor(Date.now() / 1000);
const textOf = (input) => ((input || []).find((c) => c && c.type === 'text') || {}).text || '';
/* Whether a turn of `text` runs until fake/release. */
const holds = (text) => /^hold(\s|$)/.test(String(text || ''));
const userItem = (id, input, clientId) => ({ type: 'userMessage', id, content: input, ...(clientId ? { clientId } : { clientId: null }) });

function threadOf(fake, id, kept) {
  return { ...fake.thread(id, kept.cwd || '/w'), model: kept.model, reasoningEffort: kept.effort, forkedFromId: kept.forkedFromId || null,
    name: kept.name || null, preview: kept.preview || 'Fix the parser', createdAt: kept.createdAt, turns: [] };
}

function sendQueueChanged(fake, threadId) { fake.send({ method: 'thread/queue/changed', params: { threadId } }); }

/* Starts turn `turnId` of `threadId` with `input`: its started notifications, then, unless it holds, its end. */
function runTurn(fake, threadId, turnId, input, clientId, { model, hold = false, reroute = false } = {}) {
  const s = read();
  const kept = of(s, threadId);
  const user = userItem(`u-${turnId}`, input, clientId);
  kept.turns.push({ id: turnId, items: [user], startedAt: now(), model: model || kept.model });
  if (!kept.preview || kept.preview === 'Fix the parser') kept.preview = textOf(input) || kept.preview;
  write(s);
  running.set(threadId, { id: turnId, hold });
  const n = (m, p) => fake.send({ method: m, params: { threadId, turnId, ...p } });
  const go = () => {
    n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    n('item/started', { item: user, startedAtMs: Date.now() });
    n('item/completed', { item: user, completedAtMs: Date.now() });
    if (reroute) n('model/rerouted', { fromModel: model || kept.model, toModel: 'gpt-safer', reason: 'highRiskCyberActivity' });
    if (!hold) setImmediate(() => completeTurn(fake, threadId, 'completed'));
  };
  if (startAfter) { startAfter = ''; heldStart.push(go); } else go();
}

function completeTurn(fake, threadId, status) {
  const r = running.get(threadId);
  if (!r) return;
  running.delete(threadId);
  const s = read();
  const kept = of(s, threadId);
  const turn = kept.turns.find((t) => t.id === r.id);
  const said = turn ? turn.items.filter((i) => i.type === 'userMessage').map((i) => textOf(i.content)).join(' + ') : '';
  const reply = { type: 'agentMessage', id: `a-${r.id}`, text: `Done: ${said}` };
  if (turn && status === 'completed') turn.items.push(reply);
  write(s);
  const n = (m, p) => fake.send({ method: m, params: { threadId, turnId: r.id, ...p } });
  if (status === 'completed') n('item/completed', { item: reply, completedAtMs: Date.now() });
  n('turn/completed', { turn: { id: r.id, items: [], status, error: null } });
  if (status === 'interrupted') { paused.add(threadId); return; }
  setImmediate(() => nextQueued(fake, threadId));
}

/* The next queued message of `threadId` starts its own turn, unless a turn runs or the queue waits. */
function nextQueued(fake, threadId, wanted = '') {
  if (running.has(threadId) || (paused.has(threadId) && !wanted)) return null;
  const s = read();
  const kept = of(s, threadId);
  const at = wanted ? kept.queue.findIndex((q) => q.id === wanted) : 0;
  if (!kept.queue.length || at < 0) return null;
  const [q] = kept.queue.splice(at, 1);
  write(s);
  paused.delete(threadId);
  sendQueueChanged(fake, threadId);
  const turnId = `turn-q${++seq}`;
  runTurn(fake, threadId, turnId, q.input, q.clientUserMessageId, { hold: holds(textOf(q.input)) });
  return turnId;
}

function handle(method, params, fake) {
  const id = String((params && params.threadId) || '');
  if (heldStart.length && method === process.env.FAKE_CONV_STARTED_AFTER) for (const go of heldStart.splice(0)) go();
  switch (method) {
    case 'fake/started': {
      fake.reply({});
      return true;
    }
    case 'fake/release': {
      for (const [threadId, r] of running) if (r.hold) completeTurn(fake, threadId, 'completed');
      fake.reply({});
      return true;
    }
    case 'thread/start': {
      const tid = threadId();
      const s = read();
      const kept = of(s, tid);
      kept.cwd = params.cwd || '';
      kept.model = params.model || 'gpt-test';
      kept.effort = (params.config && params.config.model_reasoning_effort) || 'medium';
      kept.createdAt = now();
      write(s);
      const t = threadOf(fake, tid, kept);
      fake.threads.set(tid, t);
      fake.reply({ thread: t, model: kept.model, modelProvider: PROVIDER, reasoningEffort: kept.effort, ...fake.asking(t.cwd) });
      return true;
    }
    case 'thread/resume': {
      const kept = of(read(), id);
      const t = threadOf(fake, id, kept);
      fake.threads.set(id, t);
      fake.reply({ thread: t, model: kept.model, modelProvider: PROVIDER, reasoningEffort: kept.effort, ...fake.asking(t.cwd) });
      return true;
    }
    case 'thread/read': {
      const s = read();
      if (!s[id]) return false;
      fake.reply({ thread: threadOf(fake, id, s[id]) });
      return true;
    }
    case 'thread/turns/list': {
      const s = read();
      if (!s[id]) return false;
      const turns = s[id].turns.map((t) => ({ id: t.id, status: 'completed', items: t.items, startedAt: t.startedAt, completedAt: t.startedAt, error: null }));
      fake.reply(turnsPage(byIndex(turns), params, { threadId: id }));
      return true;
    }
    case 'thread/fork': {
      const s = read();
      const from = of(s, id);
      const ids = from.turns.map((t) => t.id);
      const cut = params.lastTurnId ? ids.indexOf(params.lastTurnId) + 1 : params.beforeTurnId ? ids.indexOf(params.beforeTurnId) : ids.length;
      const tid = threadId();
      const kept = of(s, tid);
      kept.turns = from.turns.slice(0, Math.max(0, cut));
      kept.forkedFromId = id;
      kept.cwd = params.cwd || from.cwd;
      kept.model = params.model || 'gpt-test';
      kept.effort = (params.config && params.config.model_reasoning_effort) || 'medium';
      kept.createdAt = now() + 1;
      kept.preview = from.preview;
      write(s);
      const t = threadOf(fake, tid, kept);
      fake.threads.set(tid, t);
      fake.reply({ thread: t, model: kept.model, modelProvider: PROVIDER, reasoningEffort: kept.effort, ...fake.asking(t.cwd) });
      return true;
    }
    case 'thread/revert': {
      const s = read();
      const kept = of(s, id);
      const at = kept.turns.map((t) => t.id).indexOf(params.beforeTurnId);
      if (at < 0) { fake.fail(`turn not found: ${params.beforeTurnId}`); return true; }
      kept.turns = kept.turns.slice(0, at);
      write(s);
      fake.reply({ thread: threadOf(fake, id, kept), turnsBackwardsCursor: null, itemsBackwardsCursor: null });
      fake.send({ method: 'thread/reverted', params: { threadId: id } });
      return true;
    }
    case 'thread/name/set': {
      const s = read();
      of(s, id).name = params.name;
      write(s);
      fake.reply({});
      return true;
    }
    case 'turn/start': {
      if (running.has(id)) { fake.fail('thread already has an active or pending turn'); return true; }
      const turnId = `turn-${++seq}`;
      const text = textOf(params.input);
      const s = read();
      if (params.model) of(s, id).model = params.model;
      write(s);
      paused.delete(id);
      fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
      setImmediate(() => runTurn(fake, id, turnId, params.input, params.clientUserMessageId, { model: params.model, hold: holds(text), reroute: text === 'reroute' }));
      return true;
    }
    case 'turn/steer': {
      const r = running.get(id);
      if (!r || r.id !== params.expectedTurnId) { fake.fail('no active turn to steer'); return true; }
      const s = read();
      const turn = of(s, id).turns.find((t) => t.id === r.id);
      const user = userItem(`u-${r.id}-${++seq}`, params.input, params.clientUserMessageId);
      if (turn) turn.items.push(user);
      write(s);
      fake.reply({ turnId: r.id });
      fake.send({ method: 'item/started', params: { threadId: id, turnId: r.id, item: user, startedAtMs: Date.now() } });
      fake.send({ method: 'item/completed', params: { threadId: id, turnId: r.id, item: user, completedAtMs: Date.now() } });
      return true;
    }
    case 'turn/interrupt': {
      fake.reply({});
      completeTurn(fake, id, 'interrupted');
      return true;
    }
    case 'thread/queue/add': {
      const s = read();
      const q = { id: `q-${++seq}`, clientUserMessageId: params.clientUserMessageId, input: params.input, responsesapiClientMetadata: null };
      of(s, id).queue.push(q);
      write(s);
      fake.reply({ queuedSubmission: q });
      sendQueueChanged(fake, id);
      setImmediate(() => nextQueued(fake, id));
      return true;
    }
    case 'thread/queue/list': {
      fake.reply({ data: of(read(), id).queue, nextCursor: null });
      return true;
    }
    case 'thread/queue/update': {
      const s = read();
      const q = of(s, id).queue.find((x) => x.id === params.queuedSubmissionId);
      if (!q) { fake.fail(`queued submission not found: ${params.queuedSubmissionId}`); return true; }
      q.input = params.input;
      write(s);
      fake.reply({ queuedSubmission: q });
      sendQueueChanged(fake, id);
      return true;
    }
    case 'thread/queue/delete': {
      const s = read();
      const kept = of(s, id);
      const before = kept.queue.length;
      kept.queue = kept.queue.filter((x) => x.id !== params.queuedSubmissionId);
      write(s);
      fake.reply({ deleted: kept.queue.length < before });
      if (kept.queue.length < before) sendQueueChanged(fake, id);
      return true;
    }
    case 'thread/queue/reorder': {
      const s = read();
      const kept = of(s, id);
      const byId = new Map(kept.queue.map((q) => [q.id, q]));
      kept.queue = params.queuedSubmissionIds.map((x) => byId.get(x)).filter(Boolean);
      write(s);
      fake.reply({ data: kept.queue });
      sendQueueChanged(fake, id);
      return true;
    }
    case 'thread/queue/start': {
      if (running.has(id)) { fake.fail('thread already has an active or pending turn'); return true; }
      const turnId = nextQueued(fake, id, params.queuedSubmissionId || (of(read(), id).queue[0] || {}).id || '');
      if (!turnId) { fake.fail('no queued submission to start'); return true; }
      fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
      return true;
    }
    case 'review/start': {
      if (params.delivery && params.delivery !== 'inline') { fake.fail(`Invalid request: unknown variant \`${params.delivery}\`, expected \`inline\``); return true; }
      const turnId = `turn-r${++seq}`;
      fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null }, reviewThreadId: id });
      setImmediate(() => {
        const n = (m, p) => fake.send({ method: m, params: { threadId: id, turnId, ...p } });
        n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
        n('item/completed', { item: { type: 'enteredReviewMode', id: `e-${turnId}`, review: 'current changes' }, completedAtMs: Date.now() });
        n('item/completed', { item: { type: 'exitedReviewMode', id: `x-${turnId}`, review: 'Looks fine.' }, completedAtMs: Date.now() });
        n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
      });
      return true;
    }
    default:
      return false;
  }
}

module.exports = { handle };
