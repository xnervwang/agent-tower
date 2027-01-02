// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation that plays scripted AgentEvents, with the methods src/ui/chat-panel.js calls: on, send, abort,
 * setModel, dispose. Each send() plays the next script turn; a send during a turn waits in a queue, as the agent does.
 *
 * A turn is an array of steps:
 *   an AgentEvent            emitted as is; `at` is filled in where the event has one and the step has none
 *   { wait: ms }             pauses
 *   a 'permission' event     pauses until respond(requestId, decision), then emits permissionSettled
 *   a 'question' event       pauses until respondQuestion(requestId, answer), then emits questionSettled, with the
 *                            answer's content when it was accepted
 *   a function               called with the answers to this conversation's requests, by request id (a
 *                            permission's decision, a question's answer, null when the turn was stopped); the step or
 *                            array of steps it returns, or resolves to when it returns a Promise, plays in its place
 * The steps come opts.stepMs apart, the first that long after the turn's start; a first step with `withStart: true` is
 * emitted together with the turn's start, as an engine sends the first thing a turn brings with the
 * turn's start (a turn OpenCode begins on its own), so that both reach the page in one update.
 * turnStart, userMessage and turnEnd ('endTurn') are added around each turn unless the turn emits them itself. The
 * turnStart added gets the fields opts.turnStart() returns at that moment, the userMessage an id from opts.messageId().
 * When the script runs out, a send plays `fallback` (by default one short text reply); script(steps) puts a turn of
 * its own first. start(steps) plays a turn the agent begins by itself, with no user message, once nothing else plays.
 *
 * With opts.holds, a message sent during a turn is held as OpenCode's engine holds one (src/opencode/index.js): a
 * userMessage with `held` and an id of its own (`ownId`) at once, with the attachments its turn's userMessage names,
 * and a `queue` event naming the held ones; its turn gives the userMessage again under that id. takeBack(id) withdraws
 * one ('takenBack'), sendNow(id) stops the turn that plays so that every message held then goes next, all in one turn,
 * each given again under its id in the order sent and the turn playing the first one's steps, as the engine sends them
 * in one prompt, sendOne(id) so that that one alone goes next and the others after it in order; abort() drops them
 * ('discarded') and dispose() lets them go ('unsent').
 */

const TIMED = new Set(['turnStart', 'userMessage', 'toolCall', 'toolResult', 'turnEnd']);

/* Splits a reply into text deltas, as a stream would deliver it. */
function streamText(text, size = 12, type = 'text') {
  const out = [];
  for (let i = 0; i < text.length; i += size) out.push({ type, delta: text.slice(i, i + size) });
  return out;
}

/* A turn that touches every kind of item the page draws. */
function demoTurns() {
  return [
    [
      ...streamText('The user wants the failing test fixed. Read the test first.', 16, 'reasoning'),
      ...streamText("I'll look at the test first.", 8),
      { type: 'toolCall', id: 'tool-1', name: 'read_file', input: { path: 'test/sum.test.js' } },
      { wait: 5 },
      { type: 'toolResult', id: 'tool-1', content: "1\tconst sum = require('../sum');\n2\tassert.equal(sum(2, 2), 4);", isError: false },
      { type: 'usage', input: 4200, output: 120, contextUsed: 4320, costUsd: 0.0123 },
      { type: 'toolCall', id: 'tool-2', name: 'edit_file', input: { path: 'sum.js', old_string: 'a - b', new_string: 'a + b' } },
      {
        type: 'permission', requestId: 'perm-1', toolId: 'tool-2',
        request: {
          kind: 'edit', tool: 'edit_file', summary: 'Edit sum.js', path: 'sum.js',
          diff: { path: 'sum.js', before: 'module.exports = (a, b) => a - b;\n', after: 'module.exports = (a, b) => a + b;\n' },
        },
      },
      { type: 'toolResult', id: 'tool-2', content: 'Edited sum.js (1 replacement).', isError: false },
      { type: 'retry', attempt: 1, waitMs: 20, error: { kind: 'throttled', message: 'Too many requests' } },
      { wait: 20 },
      ...streamText('Fixed: `sum` subtracted instead of adding.\n\n```js\nmodule.exports = (a, b) => a + b;\n```\n', 10),
      { type: 'usage', input: 4600, output: 80, contextUsed: 4680, costUsd: 0.0131 },
    ],
  ];
}

function createFakeConversation(opts = {}) {
  const turns = (opts.turns || []).slice();
  const fallback = opts.fallback || [...streamText('OK.')];
  const stepMs = opts.stepMs || 0;
  const now = opts.now || Date.now;
  const startFields = typeof opts.turnStart === 'function' ? opts.turnStart : () => ({});
  const messageId = typeof opts.messageId === 'function' ? opts.messageId : null;
  const listeners = new Set();
  const waiting = new Map();
  /* requestId -> the decision or answer it got */
  const answered = {};
  const queue = [];
  let playing = null;
  let turnNo = 0;
  let aborted = false;
  const holds = opts.holds === true;
  let heldNo = 0;
  const queueEvent = () => ({ type: 'queue', messageIds: queue.filter((job) => job.heldId).map((job) => job.heldId) });
  /* Every held message leaves the queue unsent, for `reason`. */
  const withdrawAll = (reason) => {
    const gone = queue.filter((job) => job.heldId);
    if (!gone.length) return;
    for (const job of gone) queue.splice(queue.indexOf(job), 1);
    for (const job of gone) fake.emit({ type: 'userMessageWithdrawn', messageId: job.heldId, reason });
    fake.emit(queueEvent());
  };

  const fake = {
    sent: [],
    aborts: 0,
    models: [],
    decisions: [],
    events: [],
    disposed: false,

    on(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    emit(ev) {
      const out = TIMED.has(ev.type) && ev.at == null ? { ...ev, at: now() } : ev;
      fake.events.push(out);
      for (const l of [...listeners]) l(out);
      return out;
    },

    /* `steps`, when given, is the turn played for this message when its turn comes, in place of the script's next
       one. */
    send(text, extra, steps) {
      fake.sent.push(text);
      return enqueue({ text, extra, ...(Array.isArray(steps) ? { steps } : {}) });
    },

    /* The messages waiting in the queue, as the real conversation's unsent() gives them. */
    unsent() {
      return queue.filter((job) => !job.own).map((job) => ({ text: job.text, extra: job.extra || {} }));
    },

    /* A turn the agent begins by itself, as OpenCode does when a background task ends. */
    start(steps) {
      return enqueue({ steps: Array.isArray(steps) ? steps : [], own: true });
    },

    abort() {
      fake.aborts++;
      if (holds) withdrawAll('discarded');
      stop();
    },

    setModel(model) {
      fake.models.push(model);
    },

    respond(requestId, decision) {
      fake.decisions.push({ requestId, decision });
      const resolve = waiting.get(requestId);
      if (!resolve) return false;
      waiting.delete(requestId);
      resolve(decision);
      return true;
    },

    respondQuestion(requestId, answer) {
      fake.decisions.push({ requestId, answer });
      const resolve = waiting.get(requestId);
      if (!resolve) return false;
      waiting.delete(requestId);
      resolve(answer && typeof answer === 'object' ? answer : { action: 'cancel' });
      return true;
    },

    /* The next send plays `steps` instead of the script's next turn. */
    script(steps) {
      turns.unshift(steps);
    },

    /* Resolves once nothing plays and nothing waits in the queue. */
    idle() {
      return playing ? playing.then(() => fake.idle()) : Promise.resolve();
    },

    get busy() {
      return !!playing;
    },

    dispose() {
      if (holds) withdrawAll('unsent');
      fake.disposed = true;
      fake.abort();
      listeners.clear();
    },
  };
  if (holds) {
    Object.assign(fake, {
      async takeBack(id) {
        const job = queue.find((x) => x.heldId && x.heldId === id);
        if (!job) return false;
        queue.splice(queue.indexOf(job), 1);
        fake.emit({ type: 'userMessageWithdrawn', messageId: id, reason: 'takenBack' });
        fake.emit(queueEvent());
        return true;
      },
      async sendNow(id) {
        if (!queue.some((x) => x.heldId && x.heldId === id)) return false;
        for (const job of queue) if (job.heldId) job.together = true;
        stop();
        return true;
      },
      /* Stops the turn that plays so that held message `id` alone goes next, the others after it in the order sent. */
      async sendOne(id) {
        const job = queue.find((x) => x.heldId && x.heldId === id);
        if (!job) return false;
        queue.splice(queue.indexOf(job), 1);
        job.together = false;
        queue.unshift(job);
        stop();
        return true;
      },
      queueActions: () => ({ takeBack: true, sendNow: true, sendOne: true }),
      queued: () => queue.filter((job) => job.heldId).map((job) => ({ messageId: job.heldId, text: job.text, attachments: carried(job) })),
    });
  }

  /* What went with a message: the attachments its turn's userMessage names, none when its turn names none. */
  function carried(job) {
    const shown = (job.steps || []).find((s) => s && s.type === 'userMessage' && Array.isArray(s.attachments));
    return shown ? shown.attachments : [];
  }

  /* Ends the turn that plays; what waits in the queue plays next. */
  function stop() {
    if (!playing) return;
    aborted = true;
    for (const resolve of waiting.values()) resolve(null);
    waiting.clear();
  }

  const pause = (ms) => new Promise((r) => (ms > 0 ? setTimeout(r, ms) : setImmediate(r)));

  function enqueue(job) {
    if (playing) {
      queue.push(job);
      if (holds && !job.own) {
        job.heldId = `held:${++heldNo}`;
        const att = carried(job);
        fake.emit({ type: 'userMessage', text: job.text, messageId: job.heldId, ownId: true, held: true, ...(att.length ? { attachments: att } : {}) });
        fake.emit(queueEvent());
      }
    } else playing = play(job);
    return Promise.resolve();
  }

  async function play(job) {
    const steps = job.steps || (turns.length ? turns.shift() : fallback);
    const turnId = `turn-${++turnNo}`;
    aborted = false;
    if (!steps.some((s) => s && s.type === 'turnStart')) fake.emit({ type: 'turnStart', turnId, ...startFields(), ...(job.own ? { unsolicited: true } : {}) });
    const id = job.heldId ? { messageId: job.heldId, ownId: true } : messageId ? { messageId: messageId() } : {};
    /* The held messages sendNow() sent with this one, each given after it under its own id. */
    const alongside = [];
    if (job.together) while (queue.length && queue[0].together) alongside.push(queue.shift());
    const takeUp = () => {
      for (const other of alongside.splice(0)) {
        const att = carried(other);
        fake.emit({ type: 'userMessage', text: other.text, messageId: other.heldId, ownId: true, ...(att.length ? { attachments: att } : {}) });
      }
      if (job.heldId) fake.emit(queueEvent());
    };
    if (!job.own && !steps.some((s) => s && s.type === 'userMessage')) { fake.emit({ type: 'userMessage', text: job.text, ...id }); takeUp(); }
    else if (job.heldId && !alongside.length) fake.emit(queueEvent());
    let ended = false;
    const todo = steps.slice();
    if (todo[0] && typeof todo[0] === 'object' && todo[0].withStart === true) {
      const first = { ...todo.shift() };
      delete first.withStart;
      if (first.type === 'turnEnd') ended = true;
      fake.emit({ turnId, ...first });
    }
    while (todo.length && !aborted && !fake.disposed) {
      const step = todo.shift();
      if (!step) continue;
      if (typeof step === 'function') {
        let more = step(answered);
        if (more && typeof more.then === 'function') more = await more;
        if (more) todo.unshift(...(Array.isArray(more) ? more : [more]));
        continue;
      }
      await pause(stepMs);
      if (aborted || fake.disposed) break;
      if (typeof step.wait === 'number') {
        /* In steps of at most 100 ms, so that abort() ends a long wait. */
        for (let left = step.wait; left > 0 && !aborted && !fake.disposed; left -= 100) await pause(Math.min(left, 100));
        continue;
      }
      if (step.type === 'turnEnd') ended = true;
      if (step.type === 'permission') {
        const decided = new Promise((resolve) => waiting.set(step.requestId, resolve));
        fake.emit(step);
        const decision = await decided;
        answered[step.requestId] = decision;
        if (decision) fake.emit({ type: 'permissionSettled', requestId: step.requestId, decision });
        continue;
      }
      if (step.type === 'question') {
        const asked = new Promise((resolve) => waiting.set(step.requestId, resolve));
        fake.emit(step);
        const answer = await asked;
        answered[step.requestId] = answer;
        /* An accepted form's answer goes with it, as OpenCode's engine gives it. */
        const given = answer && answer.action === 'accept' && answer.content && typeof answer.content === 'object' ? { answer: { ...answer.content } } : {};
        if (answer) fake.emit({ type: 'questionSettled', requestId: step.requestId, action: answer.action === 'accept' ? 'accept' : 'cancel', ...given });
        continue;
      }
      /* A turn of its own that gives the message itself gives it under the id it was held by. */
      if (job.heldId && step.type === 'userMessage' && !job.taken) { job.taken = true; fake.emit({ turnId, ...step, messageId: job.heldId, ownId: true }); takeUp(); continue; }
      fake.emit({ turnId, ...step });
    }
    /* A turn stopped before its own message's step still took the ones sent with it. */
    if (alongside.length) takeUp();
    if (aborted) fake.emit({ type: 'turnEnd', turnId, reason: 'aborted' });
    else if (!ended && !fake.disposed) fake.emit({ type: 'turnEnd', turnId, reason: 'endTurn' });
    await pause(0);
    playing = null;
    if (queue.length && !fake.disposed) playing = play(queue.shift());
  }

  return fake;
}

module.exports = { createFakeConversation, streamText, demoTurns };
