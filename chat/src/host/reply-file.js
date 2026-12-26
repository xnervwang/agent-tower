// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The "latest reply" file beside a conversation's plan, <plans>/<session id>.reply.json, rewritten when a turn ends: what
 * a supervisor's peek (shared/plugin/hooks/peeking.py) reads to tell what an OpenCode conversation said, as it reads
 * Claude Code's transcript. Its limits are that script's:
 *
 *   { format: 1, at, lastUserAt, said: [{ text, at }], reply, turn, turnAt, saying?: [{ text, at }] }
 *
 * `said` is the user's latest messages, oldest first; `reply` is the text the conversation wrote after its latest
 * message (no reasoning, no tool output), its parts joined by a blank line and cut to its last MAX_REPLY_CHARS; `turn`
 * is the same for its latest turn alone, which a supervisor's notice quotes, and `turnAt` when that turn began. A turn
 * that a synthetic message, a notice or a background task's word started keeps adding to `reply` but starts `turn`
 * afresh. A part
 * ends at a tool call, reasoning, a new turn or text added for the model within the turn (a hook's prompt that keeps it
 * going), so two messages the model wrote either side of one are not run together. Text a
 * plugin added for the model (a synthetic userMessage) is not the user's, nor is a message another conversation sent
 * through Agent Tower or Claude Code's SendMessage (view-model.js senderOf), Claude Code's word that a background task
 * ended, a message a wake-up or a scheduled task sent (chat/src/timer-line.js), or a supervisor's notice or hand-off
 * (src/notices.js), which starts a new reply but stays out of `said` and `lastUserAt`.
 * Every field but `saying` is as of the latest turn that ended. `saying` is the user's messages (a supervisor's for the
 * user among them) taken up since then, oldest first, which a supervisor's peek --said lists with `said`: the file is
 * rewritten when one comes as well, so that a message that started the turn running now is there before it ends. It is
 * left out when there is none, and so it is once that turn has ended, when they are in `said`.
 * For a conversation opened from history the state is first built from its stored events, and written at once when
 * one of its turns has ended. Deleting the conversation deletes the file (src/workplan removePlan).
 */
const fs = require('fs');
const path = require('path');
const { notTyped } = require('../notices');
const { senderOf, taskNoticeOf } = require('../ui/view-model');
const { isTimerMessage } = require('../timer-line');

const FORMAT = 1;
const SUFFIX = '.reply.json';
const MAX_SAID = 5;
const MAX_SAID_CHARS = 2000;
const MAX_REPLY_CHARS = 6000;
/* Kept while it builds up, so a long turn is not held whole in memory. */
const KEEP_CHARS = MAX_REPLY_CHARS * 2;

const cutSaid = (t) => (t.length <= MAX_SAID_CHARS ? t : `${t.slice(0, MAX_SAID_CHARS)}...`);
const cutReply = (t) => (t.length <= MAX_REPLY_CHARS ? t : `...${t.slice(-MAX_REPLY_CHARS)}`);

/* Builds the file's body event by event. take(ev) says whether the file is to be written now: true at the end of a
   turn, 'said' when a message of the user's is taken up, else false. body() is the state so far, as of the latest event;
   file() is what the file holds, the latest turn that ended and `saying`, which is body() once a turn has ended. */
function createReplyState() {
  const st = { said: [], reply: '', turn: '', turnAt: 0, lastUserAt: 0, at: 0, joinNext: false };
  /* The body's fields as of the latest turn that ended, and the user's messages taken up since. */
  let ended = { said: [], reply: '', turn: '', turnAt: 0, lastUserAt: 0 };
  let saying = [];
  /* A new turn: what it writes is its own reply. */
  const begin = (at) => { if (st.at >= st.turnAt) { st.turn = ''; st.turnAt = Number(at) || Date.now(); } };
  return {
    state: st,
    take(ev) {
      if (!ev || typeof ev !== 'object') return false;
      if (ev.type === 'userMessage') {
        /* A message held behind the running turn is said once a turn takes it up. */
        if (ev.held === true) return false;
        /* Text added for the model within a turn (a hook's prompt) does not start one. */
        if (ev.synthetic === true) { begin(ev.at); st.joinNext = true; return false; }
        const at = Number(ev.at) || 0;
        const text = String(ev.text || '');
        const said = !notTyped(text) && !senderOf(text) && !taskNoticeOf(text) && !isTimerMessage(text);
        if (said) {
          st.said.push({ text: cutSaid(text), at });
          while (st.said.length > MAX_SAID) st.said.shift();
          st.lastUserAt = at;
          saying.push({ text: cutSaid(text), at });
          while (saying.length > MAX_SAID) saying.shift();
        }
        st.reply = '';
        st.turn = '';
        st.turnAt = at || Date.now();
        st.joinNext = false;
        return said ? 'said' : false;
      }
      if (ev.type === 'text' && typeof ev.delta === 'string' && ev.delta) {
        if (st.joinNext && st.reply) st.reply += '\n\n';
        if (st.joinNext && st.turn) st.turn += '\n\n';
        st.joinNext = false;
        st.reply += ev.delta;
        st.turn += ev.delta;
        if (st.reply.length > KEEP_CHARS) st.reply = st.reply.slice(-KEEP_CHARS);
        if (st.turn.length > KEEP_CHARS) st.turn = st.turn.slice(-KEEP_CHARS);
        return false;
      }
      if (ev.type === 'turnStart') begin(ev.at);
      if (ev.type === 'toolCall' || ev.type === 'toolResult' || ev.type === 'reasoning' || ev.type === 'turnStart') { st.joinNext = true; return false; }
      if (ev.type === 'turnEnd') {
        st.at = Number(ev.at) || Date.now();
        st.joinNext = true;
        ended = { said: st.said.slice(), reply: cutReply(st.reply), turn: cutReply(st.turn), turnAt: st.turnAt, lastUserAt: st.lastUserAt };
        saying = [];
        return true;
      }
      return false;
    },
    body() {
      return { format: FORMAT, at: st.at, lastUserAt: st.lastUserAt, said: st.said.slice(), reply: cutReply(st.reply), turn: cutReply(st.turn), turnAt: st.turnAt };
    },
    file() {
      return Object.assign({ format: FORMAT, at: st.at, lastUserAt: ended.lastUserAt, said: ended.said.slice(), reply: ended.reply, turn: ended.turn, turnAt: ended.turnAt },
        saying.length ? { saying: saying.slice() } : {});
    },
  };
}

/*
 * deps:
 *   dir(id)    the plans folder of conversation `id`
 *   log(line)  optional
 */
function createReplyFiles(deps) {
  const log = (line) => { try { if (deps.log) deps.log(line); } catch (_) { /* not logged */ } };
  const fileOf = (id) => path.join(deps.dir(id), `${id}${SUFFIX}`);

  function write(id, body) {
    const file = fileOf(id);
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(body), { mode: 0o600 });
      fs.renameSync(tmp, file);
      return true;
    } catch (e) {
      log(`writing the latest reply of ${id} failed: ${(e && e.message) || e}`);
      return false;
    }
  }

  return {
    fileOf,
    /* Writes `body` (createReplyState().file()) as the file of conversation `id` now; whether it was written. */
    write,
    /* Replays `history`, writing the file when a turn of it ended, then rewrites the file at the end of each turn of
       `conversation` and when a message of the user's is taken up; call the returned function to stop. */
    track(id, conversation, history) {
      const r = createReplyState();
      let ended = false;
      for (const ev of Array.isArray(history) ? history : []) if (r.take(ev) === true) ended = true;
      if (ended) write(id, r.file());
      const off = conversation.on((ev) => { if (r.take(ev)) write(id, r.file()); });
      return () => { try { if (typeof off === 'function') off(); else if (off && off.dispose) off.dispose(); } catch (_) { /* gone */ } };
    },
  };
}

module.exports = { createReplyFiles, createReplyState, SUFFIX, MAX_SAID, MAX_SAID_CHARS, MAX_REPLY_CHARS, FORMAT };
