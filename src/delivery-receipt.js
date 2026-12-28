// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether a conversation took a message handed to it on someone else's behalf (a supervisor's word, another
 * conversation's message), told from what the conversation does next, so that whoever hands it on answers 'submitted'
 * only once the message is in the conversation or waits in it for a turn that will take it, and 'notReceived' with the
 * reason when it is not. send() resolves only when the turn that takes the message is over, which can be minutes
 * away; what comes before that is read here.
 *
 * receive(conv, send, { engine, text, waitMs, graceMs, onDecided }) subscribes to conv's events, then calls send(), which
 * hands `text` to conv (conv.send(text, extra)) and returns what conv.send returns. It gives { result, done, end, cancel }:
 *
 *   result   Promise of { taken: true, how } or { taken: false, reason }, decided as below, and at most waitMs late:
 *            with no sign either way by then the conversation still has the message, a turn of its own to take it in
 *            later or a program still starting, and it counts as taken with `how` 'waiting'
 *   done     Promise of the same once it is known, without waitMs: for the one that holds the conversation, which does not
 *            let it go before
 *   end      what send() returned, a Promise of the turn's end or null
 *   cancel(reason, { unsure })  the one that holds the conversation lets it go (below)
 *
 * onDecided(r), when given, gets what `done` resolves with at the moment it is known: within the conversation's event
 * that decides it, when one does, before the conversation gives the events after that one, which `done` would come after.
 *
 * Taken (`how`):
 *   held      a userMessage of the text marked `held`, from Claude Code or OpenCode: Claude Code's engine gives it as
 *             it writes the message to the program while a turn runs, and hands it to the next program when that one
 *             exits before taking it; OpenCode's as it queues a message behind the running turn. One of Claude Code's
 *             also marked `waiting` cannot be written to the program yet, and does not count
 *   written   a userMessage of the text not marked `held`, from Claude Code without takenSignal: its engine gives it as it
 *             writes a message that begins a turn to the program, writes it again to the next process when that one exits
 *             before taking it, and leaves it to the program when the host hands over
 *   taken     from a conversation whose takenSignal is true, a userMessageTaken of the messageId of the userMessage of
 *             the text, not held: its engine gives the userMessage of a message that begins a turn as it writes it, and
 *             userMessageTaken as the program takes it, from whichever process takes it; its userMessage given again
 *             is not that
 *   left      from such a conversation, send() ended with nothing after that userMessage and before userMessageTaken,
 *             with nothing letting the conversation go: the host hands over, leaving the program to run the message
 *   steered   from a Codex or Antigravity conversation that was working when it was sent, a userMessageTaken of the
 *             clientId of the userMessage of the text, where the conversation's steerSignal is true: Codex's engine
 *             gives it once Codex answered the turn/steer of the message, which it queues or starts a turn for where
 *             Codex will not take it into the running turn, and Antigravity's once agy answered the message's prompt;
 *             from one without steerSignal, that userMessage alone. Antigravity's engine shows one it keeps for the
 *             next turn, after the running turn was stopped, with no clientId, and it is `taken` as above
 *   started   a userMessage of the text, then a turnStart, from a Codex conversation: Codex began the turn, also for a
 *             message it would not take into the running turn
 *   kept      send() ended with a turnEnd of an error that says the program has the message all the same (`kept`):
 *             Codex reported it or wrote it down before its app-server exited unanswered, and it is not sent again
 *   answered  a userMessage of the text, then an event of the agent's in that turn (text, a tool call, ...): it got the
 *             prompt
 *   quiet     a userMessage of the text and nothing against it for graceMs, from a conversation that gives no
 *             takenSignal, other than Codex's: its engine shows the message as it hands it on, and the turn of a program
 *             that has gone by then fails soon
 *   queued    a `queue` event that lists the text: the program keeps it for its next turn; or a message to an OpenCode
 *             conversation whose turn runs, with nothing against it for graceMs, where the conversation gives no held
 *             userMessage for it
 *   ran       send() ended with a turnEnd that is not an error or a stop
 *   sent      send() ended with nothing at all, not even null: a conversation that gives no receipt, taken as sent
 *   handed    a Codex conversation let go of after it showed the message (cancel)
 * Not taken: send() ended with null or a turnEnd of reason 'error' or 'aborted', neither `kept` nor `unsure`, before
 * it was taken (for Claude Code,
 * also in the same pass as the userMessage of the text when the turn's error says the program did not start: the
 * engine shows the message itself then; and for one `written`, any turnEnd of an error or a stop in that pass; for
 * one from a conversation with takenSignal, such a turnEnd before userMessageTaken, the programs having exited
 * without taking it); a userMessageWithdrawn of that message's messageId (one a conversation with takenSignal wrote
 * and withdraws as `unsent`, which no program took, ends its turn after, and that end gives the reason; with none by
 * closeMs, the withdrawal does); a Claude Code
 * conversation let go of before it gave the userMessage, and an OpenCode one let go of with nothing else known (cancel). Neither (`unsure`, the answer 'uncertain'): another conversation let go of
 * with nothing known by closeMs after, or a window's view of a conversation the conversation host runs (`unsure`),
 * unless its send() then ends in an error: one that ends with nothing then ended so as the window closed its connection,
 * which says nothing of whether the host had the message; and send() ended with a turnEnd that says whether the program
 * has the message is not known (`unsure`), as a Codex one whose app-server exited unanswered and whose record cannot be
 * read.
 *
 * The text is compared without its white space, as Claude Code's engine matches a replayed message. A synthetic
 * userMessage (a line a plugin added) is not the message. Its timers keep the process up until it answers: none runs
 * longer than waitMs or closeMs.
 */
const WAIT_MS = 8000;
const GRACE_MS = 2500;
const CLOSE_MS = 3000;
/* An agent's events in a turn, which only come once it has the prompt. */
const AGENT = new Set(['text', 'reasoning', 'toolCall', 'toolResult', 'permission', 'question', 'usage', 'retry', 'compaction', 'subagent', 'foreground', 'runningInTurn']);
/* The errors with which Claude Code's engine ends a turn whose program never got the message: one that could not start,
   one not installed, one another process has. */
const NOT_STARTED = new Set(['notStarted', 'notInstalled', 'permission']);

const flat = (s) => String(s || '').replace(/\s+/g, '');

/* Why a message was not taken, from the end send() gave. */
function reasonOf(end) {
  if (!end) return 'the conversation let the message go before it started on it';
  const said = end.error && typeof end.error.message === 'string' ? end.error.message.trim() : '';
  if (end.reason === 'aborted') return 'the conversation was stopped before it started on the message';
  return `the conversation could not start on it${said ? `: ${said.slice(0, 200)}` : ''}`;
}

/* Why it is not known whether the program has a message, from an end that says so (`unsure`). */
function unsureOf(end) {
  const said = end && end.error && typeof end.error.message === 'string' ? end.error.message.trim() : '';
  return `it is not known whether the conversation took the message${said ? `: ${said.slice(0, 200)}` : ''}`;
}

function receive(conv, send, { engine = '', text = '', waitMs = WAIT_MS, graceMs = GRACE_MS, closeMs = CLOSE_MS, log, onDecided } = {}) {
  const want = flat(text);
  const kind = String(engine || (conv && conv.engine) || '');
  const steering = (kind === 'codex' || kind === 'antigravity') && !!conv && conv.status === 'working';
  /* The engine gives a userMessageTaken of the clientId of a message it steered into the running turn once the program
     took it there; without this, the message's userMessage says so. */
  const steerSignal = steering && conv.steerSignal === true;
  let clientId = '';
  /* An OpenCode conversation keeps a message sent while its turn runs in a queue of its own; its engine shows it held at
     once, and the grace answers for one that shows nothing of it until the turn that takes it begins. */
  const queuing = kind === 'opencode' && !!conv && conv.status === 'working';
  /* The engine gives a userMessageTaken of a message that begins a turn as its program takes it. */
  const signals = !!conv && conv.takenSignal === true;
  /* Set, with `signals`, once that message was written and given the first time. */
  let written = false;
  let decided = null;
  let ours = false;
  let messageId = '';
  let ended;
  /* Whether send() has ended. */
  let over = false;
  let soon = null;
  let grace = null;
  let waitTimer = null;
  let closeTimer = null;
  /* Set once the message written was withdrawn as `unsent`: send()'s end, which follows, says why. */
  let unsent = false;
  let unsentTimer = null;
  let off = () => {};
  let onDone, onResult;
  const done = new Promise((r) => { onDone = r; });
  const result = new Promise((r) => { onResult = r; });

  const stop = () => {
    for (const t of [grace, waitTimer, closeTimer, unsentTimer]) if (t) clearTimeout(t);
    if (soon) clearImmediate(soon);
    try { off(); } catch (_) { /* gone */ }
  };
  const decide = (r) => {
    if (decided) return;
    decided = r;
    stop();
    if (typeof onDecided === 'function') {
      try { onDecided(r); } catch (e) { if (log) { try { log(`after deciding: ${(e && e.message) || e}`); } catch (_) { /* not logged */ } } }
    }
    onResult(r);
    onDone(r);
  };
  const taken = (how) => decide({ taken: true, how });
  const notTaken = (reason) => decide({ taken: false, reason });
  /* Taken unless send() turns out, in this same pass, to have ended without the program ever getting it: with an
     error that says the program did not start, or, `strict`, with any error or stop. */
  const takenSoon = (how, strict = false) => {
    if (decided || soon) return;
    soon = setImmediate(() => {
      soon = null;
      if (decided) return;
      const failed = !!ended && ended.type === 'turnEnd' && (ended.reason === 'error' || ended.reason === 'aborted');
      if (failed && (strict || (ended.reason === 'error' && ended.error && NOT_STARTED.has(ended.error.kind)))) { notTaken(reasonOf(ended)); return; }
      taken(how);
    });
  };
  const listsIt = (items) => Array.isArray(items) && items.some((q) => q && flat(q.text) === want);
  /* Whether the conversation lists the message among those it never wrote to a program (unsent()). */
  const unwritten = () => {
    if (!conv || typeof conv.unsent !== 'function') return false;
    try { return listsIt(conv.unsent()); } catch (_) { return false; }
  };

  function onEvent(ev) {
    if (decided || !ev || typeof ev !== 'object') return;
    if (ev.type === 'userMessageWithdrawn') {
      if (!messageId || ev.messageId !== messageId) return;
      if (written && ev.reason === 'unsent') {
        if (over) { notTaken(reasonOf(ended)); return; }
        unsent = true;
        if (!unsentTimer) unsentTimer = setTimeout(() => { unsentTimer = null; notTaken('the conversation was let go before it started on the message'); }, closeMs);
        return;
      }
      notTaken('the conversation was let go before it started on the message');
      return;
    }
    if (ev.type === 'userMessageTaken') {
      if (written && messageId && ev.messageId === messageId) taken('taken');
      else if (steerSignal && ours && clientId && ev.clientId === clientId) taken('steered');
      return;
    }
    /* Held and not yet written to the program (Claude Code's `waiting`). */
    if (ev.type === 'userMessage' && ev.waiting === true) return;
    if (ev.type === 'userMessage' && ev.synthetic !== true && flat(ev.text) === want) {
      if (ours && ev.held !== true) return;
      ours = true;
      if (typeof ev.messageId === 'string' && ev.messageId) messageId = ev.messageId;
      if (typeof ev.clientId === 'string' && ev.clientId) clientId = ev.clientId;
      if (ev.held === true) { takenSoon('held'); return; }
      /* Shown with no clientId by a conversation that also gives takenSignal: it was kept for the next turn rather than
         steered into this one (Antigravity's, sent after the running turn was stopped), and begins that turn. */
      if (steerSignal && !clientId && signals) { written = true; return; }
      /* Shown, and on its way into the turn: taken once the program says so, queues it, or starts a turn for it. */
      if (steerSignal) return;
      if (steering) { takenSoon('steered'); return; }
      /* Written: the program's once the engine says it took it. */
      if (signals) { written = true; return; }
      /* Claude Code's engine keeps a message that begins a turn for the program from the moment it writes it. */
      if (kind === 'claude') { takenSoon('written', true); return; }
      if (kind !== 'codex' && !grace) {
        grace = setTimeout(() => { grace = null; if (!decided && !over) taken('quiet'); }, graceMs);
      }
      return;
    }
    if (ev.type === 'queue') {
      if (listsIt(ev.items)) { taken('queued'); return; }
      if (Array.isArray(ev.messageIds) && ev.messageIds.length && conv && typeof conv.queued === 'function') {
        let q;
        try { q = conv.queued(); } catch (_) { q = null; }
        Promise.resolve(q).then((items) => { if (!decided && listsIt(items)) taken('queued'); }, () => {});
      }
      return;
    }
    if (!ours || written) return;
    if (kind === 'codex' && ev.type === 'turnStart' && ev.unsolicited !== true) { takenSoon('started'); return; }
    /* The running turn's own events say nothing of a message on its way into it. */
    if (steerSignal) return;
    if (AGENT.has(ev.type)) takenSoon('answered');
  }

  try {
    const sub = conv && typeof conv.on === 'function' ? conv.on(onEvent) : null;
    off = typeof sub === 'function' ? sub : sub && typeof sub.dispose === 'function' ? () => sub.dispose() : () => {};
  } catch (_) { off = () => {}; }

  let end;
  try { end = Promise.resolve(send()); } catch (e) { end = Promise.reject(e); }
  /* An engine's send() ends with a turnEnd or null; one that ends with nothing at all gives no receipt (`undefined`). */
  end = end.then((ev) => (ev === undefined ? undefined : ev || null), (e) => {
    if (log) { try { log(`sending failed: ${(e && e.message) || e}`); } catch (_) { /* not logged */ } }
    return { type: 'turnEnd', turnId: '', reason: 'error', error: { kind: 'failed', message: String((e && e.message) || e) } };
  });
  /* Set by cancel(): why the conversation was let go, and whether it goes on where this one does not see it. */
  let letGo = null;
  let elsewhere = false;
  end.then((ev) => {
    ended = ev;
    over = true;
    if (decided || soon) return;
    if (ev === undefined) { taken('sent'); return; }
    if (unsent) { notTaken(letGo !== null ? letGo : reasonOf(ev)); return; }
    if (ev && ev.type === 'turnEnd' && ev.reason !== 'error' && ev.reason !== 'aborted') taken('ran');
    else if (ev && ev.type === 'turnEnd' && ev.kept === true) taken('kept');
    else if (ev && ev.type === 'turnEnd' && ev.unsure === true) decide({ taken: false, unsure: true, reason: letGo !== null ? letGo : unsureOf(ev) });
    else if (ev === null && letGo !== null && elsewhere) decide({ taken: false, unsure: true, reason: letGo });
    else if (ev === null && written && letGo === null) taken('left');
    else notTaken(letGo !== null ? letGo : reasonOf(ev));
  });

  if (!decided && queuing) {
    grace = setTimeout(() => { grace = null; if (!decided && !over && !ours) taken('queued'); }, graceMs);
  }
  if (!decided) {
    waitTimer = setTimeout(() => {
      waitTimer = null;
      if (decided) return;
      /* Reported as taken; `done` waits on. */
      onResult({ taken: true, how: 'waiting' });
    }, waitMs);
  }

  return {
    result,
    done,
    end,
    get decided() { return decided; },
    /*
     * The one that holds the conversation lets it go (`reason` says why). A Codex conversation that showed the message
     * has handed it to its app-server, which goes on whatever becomes of the conversation: taken, unless the programs
     * stop with it (`stopping`, the conversation host closing). With `now` (its object is let go of for the next host,
     * and send() will not end here), what is known now decides. Otherwise the end of
     * send() decides, for at most closeMs; past that, an OpenCode conversation (whose stop drops what it had not given
     * OpenCode) did not take it, and one of another agent may still take it as its program finishes what it runs, or
     * with `unsure` goes on elsewhere: unsure. Let go of for the next host, one its conversation lists as never written
     * to a program (unsent()), which goes to whoever sends it again, is not taken.
     */
    cancel(reason, { unsure = false, stopping = false, now = false } = {}) {
      if (decided || closeTimer) return;
      letGo = String(reason || 'the conversation was let go before it started on the message');
      elsewhere = unsure;
      try { off(); } catch (_) { /* gone */ }
      off = () => {};
      if (soon) return;
      if (kind === 'codex' && ours && !unsure && !stopping) { taken('handed'); return; }
      /* Claude Code's engine had not written it to the program, and withdraws it as the conversation goes. */
      if (kind === 'claude' && !ours && !unsure) { notTaken(letGo); return; }
      if (now && !unsure && unwritten()) { notTaken(letGo); return; }
      /* What the conversation showed so far no longer counts on its own, and the answer waits for this. */
      for (const t of [grace, waitTimer]) if (t) clearTimeout(t);
      grace = null;
      waitTimer = null;
      const judge = () => {
        closeTimer = null;
        if (decided) return;
        if (kind === 'opencode' && !unsure) notTaken(letGo);
        else decide({ taken: false, unsure: true, reason: letGo });
      };
      if (now) { judge(); return; }
      closeTimer = setTimeout(judge, closeMs);
    },
  };
}

/* The answer a deliver() gives for a receipt's result; a send that gives no receipt answers as soon as it is sent. */
function outcomeOf(r) {
  if (!r || typeof r !== 'object' || typeof r.taken !== 'boolean' || r.taken) return { outcome: 'submitted' };
  if (r && r.unsure) return { outcome: 'uncertain', reason: r.reason || 'it is not known whether the conversation took the message' };
  return { outcome: 'notReceived', reason: (r && r.reason) || 'the conversation did not take the message' };
}

/* Whether two texts are the same message, as receive() compares them. */
const sameText = (a, b) => flat(a) === flat(b);

module.exports = { receive, outcomeOf, reasonOf, sameText, WAIT_MS, GRACE_MS, CLOSE_MS };
