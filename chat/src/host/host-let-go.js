// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation the Agent Tower background process (the conversation host, src/agent-host/host.js) still has open,
 * opened in a window that runs its conversations itself (agentTower.chat.runInBackground off), as a tab restored after
 * the setting was turned off and the window reloaded. Only one program may run a conversation, and the engines in this
 * window take the host's for another window's, so the window asks the host to let go of it first (its letGo request).
 * One that does nothing is closed there at once, its program stopping, and opens here. One that runs a turn, waits for
 * an answer or runs work in the background is closed there once that is over, which stops nothing it does: until then
 * opening it fails with an `elsewhere` error whose `background` is what it does there and whose words say so, and the
 * tab shows its history as the host has it (peek), read again whenever the host's account of it changes, and opens it
 * once the host has let go of it. A permission prompt or a question the conversation puts there meanwhile shows in
 * that history, and the tab answers it through the host (answer()), under the key the host's peek gives, without
 * attaching to the conversation: the host lets go of it once its turn has ended, as of one that does nothing. While
 * the turn runs, the tab's Stop, a message sent from its box and Run in background on a call go to the host the same
 * way (act()): the host stops the turn, takes the message for the conversation, which runs it after the turn there,
 * or moves the call. One a window that uses the host shows, or one the host does not have, opens as it would
 * otherwise, its engine deciding.
 *
 * A conversation the host has just let go of can still be held by its program for a moment, as Claude Code's exits or
 * Codex keeps its lock: opening it is tried again while its engine says it is open elsewhere, for at most waitMs, and
 * after that it fails as `leaving` (the engine tells when it is free, as Codex's does, and the tab is tried again every
 * leaveRetryMs besides). The host has let go of it once it answered so, or once its state file no longer has it after
 * it said it would; however long the conversation ran there first, that is when this starts. While the engine says it
 * is open in the background process itself, it is that process's program letting go of it, and it goes on so until it
 * opens; a refusal that names somewhere else is the engine's own once leaveMs have passed since the host let go.
 *
 * createHostLetGo(deps)
 *   deps.rows()                  optional: the host's rows (src/agent-host/alive.js list()); this machine's host by default
 *   deps.ask(method, params)     optional: src/agent-host/remote.js askHost on this machine's folder by default: the
 *                                host's answer, or null when none runs; never starts a host
 *   deps.log(line), sleep(ms), now(), waitMs, stepMs, everyMs, leaveMs, leaveRetryMs   optional
 * Returns:
 *   open(id, openHere, engine)   Promise of openHere()'s once nothing of the host's is in the way, as above
 *   history(id)                  Promise of the conversation's events as the host has them, or null
 *   answer(id, method, params)   Promise of the host's answer to a prompt of the conversation: `method` respondPermission
 *                                ({ requestId, decision, message?, input?, destination?, readToEnd? }) or respondQuestion
 *                                ({ requestId, answer }), as src/agent-host/host.js takes them; true once the host took
 *                                it, false when the prompt is no longer open there; rejects when no host answers, or one
 *                                that gives no key in its peek
 *   act(id, method, params)      Promise of the host's answer to `method` for the conversation's turn there: abort ({}),
 *                                true; send ({ text, extra?, op? }), { end, taken? } once the turn that takes the message
 *                                ends there; runInBackground ({ toolId }), 'moved', 'notFound' and the like. Rejects as
 *                                answer() does, with code 'noHost' when no host answers and 'noKey' for one whose peek
 *                                gives no key, and with the host's own error (code 'notOpen' once it let go of it)
 *   takes(id)                    whether the host's latest peek of the conversation gave a key, so that act() and
 *                                answer() can reach it
 *   watch(id, { gone, changed }) gone() once the host no longer has the conversation open, after it had it (or every
 *                                leaveRetryMs for one that is `leaving`), changed({ state, words }) when the host's
 *                                account of it changes, `words` what the tab says for that state ('' for one it lets
 *                                go of now); returns { dispose }
 */

/* How long opening a conversation the host has let go of is tried again while its engine says it is open elsewhere. */
const WAIT_MS = 15000;
const STEP_MS = 500;
/* How often a tab waiting for the host reads the host's account of the conversation. */
const EVERY_MS = 2000;
/* How long after the host let go of a conversation its engine's refusal is taken for its program letting go: Codex keeps
   its lock about a minute (src/engines/codex/holders.js LET_GO_MS). */
const LEAVE_MS = 90000;
const LEAVE_RETRY_MS = 20000;

const WHERE = 'the Agent Tower background process';
/* What the tab says while the host has the conversation, by what it does there: why the host still has it, in words
   rather than by the setting's key, and that the tab opens the conversation on its own once the host lets go of it
   (watch()). The same words show where the tab has no history page, with no message box, so they do not speak of it. */
const SINCE = 'where it started before background running was turned off';
const WORDS = Object.freeze({
  working: `This conversation is still running a turn in ${WHERE}, ${SINCE}. This tab opens the conversation when the turn ends.`,
  background: `This conversation still has work running in ${WHERE}, ${SINCE}. This tab opens the conversation when that work ends.`,
  waiting: `This conversation is waiting for your answer in ${WHERE}, ${SINCE}. Answer it below; this tab opens the conversation when the turn ends.`,
  leaving: `The Agent Tower background process is letting go of this conversation. This tab opens it here shortly.`,
});

/* Why a prompt of a conversation the host has could not be answered from the tab. */
const NO_HOST = 'The Agent Tower background process did not answer, so this could not be answered from here.';
const NO_KEY = 'The Agent Tower background process running this conversation is an older one, which takes no answers from this tab. To answer it, turn agentTower.chat.runInBackground on again and reload the window.';
/* The methods of the host answer() takes, and what of `params` goes with each. */
const ANSWERS = Object.freeze({ respondPermission: ['requestId', 'decision', 'message', 'input', 'destination', 'readToEnd', 'byEscape'], respondQuestion: ['requestId', 'answer'] });
/* The methods of the host act() takes for a turn that runs there, and what of `params` goes with each: Stop, a message
   from the tab's box, and Run in background on a call. */
const ACTS = Object.freeze({ abort: [], send: ['text', 'extra', 'op'], runInBackground: ['toolId'] });

/* The error opening conversation `id` fails with while the host has it, doing `state`. */
function backgroundError(state, engine) {
  const s = Object.prototype.hasOwnProperty.call(WORDS, state) ? state : 'working';
  return Object.assign(new Error(WORDS[s]), { code: 'elsewhere', where: WHERE, retryable: true, background: s, ...(engine ? { engine } : {}) });
}

function createHostLetGo(deps = {}) {
  const log = (line) => { try { if (deps.log) deps.log(line); } catch (_) { /* not logged */ } };
  const sleep = deps.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const now = deps.now || Date.now;
  const waitMs = deps.waitMs > 0 ? deps.waitMs : WAIT_MS;
  const stepMs = deps.stepMs > 0 ? deps.stepMs : STEP_MS;
  const everyMs = deps.everyMs > 0 ? deps.everyMs : EVERY_MS;
  const leaveMs = deps.leaveMs > 0 ? deps.leaveMs : LEAVE_MS;
  const leaveRetryMs = deps.leaveRetryMs > 0 ? deps.leaveRetryMs : LEAVE_RETRY_MS;
  let alive = null;
  const rows = deps.rows || (() => {
    if (!alive) alive = require('../../../src/agent-host/alive').createAlive({ instancesDir: require('../../../src/agent-host/dirs').dirs().instances, everyMs: 250 });
    return alive.list();
  });
  const ask = deps.ask || ((method, params) => require('../../../src/agent-host/remote').askHost(method, { params }));
  const rowOf = (id) => { try { return (rows() || []).find((r) => r && r.sessionId === id) || null; } catch (_) { return null; } };
  /* When the host let go of each conversation, 0 while it has said it would and still has it: from then, an engine's
     refusal that names the background process is the host's program letting go of it, and any other one is for
     leaveMs. */
  const letAt = new Map();
  /* Conversation `id`, which the host said it would let go of, is gone from the host's state file: it let go of it now. */
  const noteGone = (id) => { if (letAt.get(id) === 0) letAt.set(id, now()); };
  /* Whether refusal `e` names the background process (src/engines/index.js session()), as for one its program holds. */
  const ours = (e) => typeof e.where === 'string' && e.where.startsWith(WHERE);

  async function open(id, openHere, engine = '') {
    const row = rowOf(id);
    if (row && row.attached === 0) {
      let a = null;
      try { a = await ask('letGo', { id }); } catch (e) { log(`asking the background process to let go of ${id}: ${(e && e.message) || e}`); }
      const outcome = a && typeof a.outcome === 'string' ? a.outcome : '';
      if (outcome === 'released' || outcome === 'later') {
        letAt.set(id, outcome === 'released' ? now() : 0);
        log(outcome === 'released' ? `the background process let go of ${id}, which opens here` : `the background process lets go of ${id} once it is ${a.state === 'waiting' ? 'answered and ' : ''}done`);
      }
      if (outcome === 'later') throw backgroundError(String(a.state || ''), row.engine || engine);
      if (outcome === 'shown' || outcome === 'notOpen') letAt.delete(id);
    } else if (row) letAt.delete(id);
    else noteGone(id);
    const since = letAt.get(id);
    if (since === undefined) return openHere();
    const began = now();
    for (;;) {
      try {
        const c = await openHere();
        letAt.delete(id);
        return c;
      } catch (e) {
        if (!e || e.code !== 'elsewhere' || e.background) throw e;
        if (!ours(e) && now() - since > leaveMs) { letAt.delete(id); throw e; }
        if (now() - began >= waitMs) throw backgroundError('leaving', e.engine || row && row.engine || engine);
        await sleep(stepMs);
      }
    }
  }

  /* The key the host answers each conversation's prompts by, from its latest peek. */
  const keys = new Map();
  async function history(id) {
    try {
      const r = await ask('peek', { id });
      if (r && typeof r.key === 'string' && r.key) keys.set(id, r.key); else keys.delete(id);
      return r && Array.isArray(r.events) ? r.events : null;
    } catch (e) {
      log(`reading ${id} from the background process: ${(e && e.message) || e}`);
      return null;
    }
  }

  /* The host's answer to `method` for conversation `id`, with the `fields` of `params` under the key of its peek. */
  async function askFor(id, method, fields, params) {
    if (!keys.has(id)) await history(id);
    const key = keys.get(id);
    if (!key) throw Object.assign(new Error(NO_KEY), { code: 'noKey' });
    const out = { key };
    for (const f of fields) if (params[f] !== undefined) out[f] = params[f];
    let r = null;
    try { r = await ask(method, out); } catch (e) { log(`${method} for ${params.requestId || 'the turn'} of ${id} through the background process: ${(e && e.message) || e}`); throw e; }
    if (r === null || r === undefined) throw Object.assign(new Error(NO_HOST), { code: 'noHost' });
    return r;
  }

  async function answer(id, method, params = {}) {
    const fields = ANSWERS[method];
    if (!fields) throw new Error(`no such answer: ${method}`);
    return (await askFor(id, method, fields, params)) === true;
  }

  async function act(id, method, params = {}) {
    const fields = ACTS[method];
    if (!fields) throw new Error(`no such request: ${method}`);
    return askFor(id, method, fields, params);
  }

  const takes = (id) => keys.has(id);

  function watch(id, { gone = () => {}, changed = () => {} } = {}) {
    const stampOf = (r) => (r ? JSON.stringify([r.state, r.attached, r.lastActiveAt, r.lastReplyAt || 0, r.waitingFor || null]) : '');
    const first = rowOf(id);
    let had = !!first;
    let stamp = stampOf(first);
    let last = now();
    let done = false;
    const timer = setInterval(() => {
      if (done) return;
      const r = rowOf(id);
      if (r) {
        had = true;
        const s = stampOf(r);
        if (s !== stamp) {
          stamp = s;
          const words = Object.prototype.hasOwnProperty.call(WORDS, r.state) ? WORDS[r.state] : '';
          try { changed({ state: r.state, words }); } catch (_) { /* the next change tells it again */ }
        }
        return;
      }
      if (had) noteGone(id);
      const leaving = letAt.has(id) && now() - last >= leaveRetryMs;
      if (!had && !leaving) return;
      had = false;
      last = now();
      try { gone(); } catch (_) { /* the tab tries again on its own */ }
    }, everyMs);
    if (typeof timer.unref === 'function') timer.unref();
    return { dispose() { done = true; clearInterval(timer); } };
  }

  return { open, history, answer, act, takes, watch };
}

module.exports = { createHostLetGo, backgroundError, WORDS, WHERE, NO_HOST, NO_KEY };
