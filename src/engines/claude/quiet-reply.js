// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Quiet replies in Claude Code's conversations. A turn whose words after its last tool call are only a dash or
 * [[quiet]], or empty, answered with nothing to read: the chat page hides such a reply (chat/src/ui/view-model.js
 * isQuietReply, whose pattern this uses), so the conversation's last reply is the one before that turn, and the session
 * list does not mark the conversation unread for it. The judgement of a turn's end is createReplyTail();
 * lastShownReplyAt() makes it of a transcript, for sessions.js summarize, and conversation.js makes it of a
 * conversation's events as they come.
 */
const { isQuietReply } = require('../../../chat/src/ui/view-model');

/* The longest text, without the whitespace around it, a turn's end keeps to judge; a longer one is not quiet. */
const QUIET_MAX = 64;

/* The quiet reply in words, whose start a text that is still coming may be. */
const QUIET_WORDS = '[[quiet]]';

/*
 * What a turn says after its last tool call, told in order: text(t) for words of a reply, where pieces that follow one
 * another make one text, as the page joins them; thinking() for a thinking block, which ends a text; call() for a tool
 * call or its result, after which what came before is not the turn's last word; other() for anything else a reply
 * shows. quiet() says whether there is text and all of it is quiet, with nothing but thinking besides; mayBeQuiet()
 * whether it is, or would be once the text still coming ends as the start it has of [[quiet]].
 */
function createReplyTail() {
  let texts = 0, loud = false, open = false, cur = '', long = false;
  const openQuiet = () => !long && isQuietReply(cur);
  const openStart = () => { if (long) return false; const t = cur.replace(/^\s+/, ''); return !!t && QUIET_WORDS.startsWith(t); };
  const close = () => {
    if (open && !openQuiet()) loud = true;
    open = false; cur = ''; long = false;
  };
  return {
    text(t) {
      if (!open) { open = true; texts += 1; }
      if (long) return;
      cur += String(t == null ? '' : t);
      if (cur.length > QUIET_MAX) { cur = cur.trim(); long = cur.length > QUIET_MAX; }
    },
    thinking: close,
    other() { close(); loud = true; },
    call() { texts = 0; loud = false; open = false; cur = ''; long = false; },
    quiet: () => texts > 0 && !loud && (!open || openQuiet()),
    mayBeQuiet: () => texts > 0 && !loud && (!open || openQuiet() || openStart()),
  };
}

const parse = (l) => { try { return JSON.parse(l); } catch (_) { return null; } };
const timeOf = (rec) => { const t = Date.parse(rec && rec.timestamp); return t > 0 ? t : 0; };
const blocksOf = (rec) => {
  const c = rec && rec.message && rec.message.content;
  return typeof c === 'string' ? [{ type: 'text', text: c }] : Array.isArray(c) ? c : [];
};
/* A user record that opens a turn: anything but a tool's result. */
const opensTurn = (rec) => blocksOf(rec).some((b) => b && b.type !== 'tool_result');
/* Claude Code writes the message that starts a turn for another session or a timer as a record for the model only
   (isMeta) that says where it came from; the other such records, a skill's text or a note about an image, say nothing
   of the kind and are part of the turn they are in. */
const startsTurnFor = (rec) => !!((rec.origin && typeof rec.origin.kind === 'string') || typeof rec.turnOrigin === 'string');
/* A reply in the middle of a turn: the model asked for tools, and the turn goes on with their results. */
const asksForTools = (rec) => !!(rec && rec.message && rec.message.stop_reason === 'tool_use');

/* Gives block `b` of a reply to `tail`. A tool call with no result after it is not a quiet end. */
function tell(tail, b) {
  if (b.type === 'text') tail.text(b.text);
  else if (b.type === 'thinking' || b.type === 'redacted_thinking') tail.thinking();
  else tail.other();
}

/*
 * lastShownReplyAt() a line at a time, from the newest: take(line) gets each line and returns true once the answer is
 * known; result() gives it. A turn's reply is its last record that does not ask for tools, so that a turn still at
 * work has none; a turn with none, or one that ends quietly, is passed over for the turn before it.
 */
function shownReplyScan() {
  let latest = 0, open = true, said = [], done = false;
  const shown = () => {
    if (!(latest > 0)) return false;
    const tail = createReplyTail();
    for (let i = said.length - 1; i >= 0; i--) tell(tail, said[i]);
    return !tail.quiet();
  };
  const take = (l) => {
    if (done) return true;
    if (!l || l[0] !== '{') return false;
    if (!l.includes('"type":"assistant"') && !l.includes('"type":"user"')) return false;
    if (l.includes('"isSidechain":true')) return false;
    const rec = parse(l);
    if (!rec || rec.isSidechain === true || (rec.type !== 'assistant' && rec.type !== 'user')) return false;
    if (rec.isMeta && !(rec.type === 'user' && startsTurnFor(rec))) return false;
    if (rec.type === 'assistant') {
      if (!latest && !asksForTools(rec)) latest = timeOf(rec);
      /* Kept newest first: shown() reads them back in order. */
      if (open) { const bs = blocksOf(rec); for (let i = bs.length - 1; i >= 0; i--) if (bs[i]) said.push(bs[i]); }
      return false;
    }
    open = false;
    if (!opensTurn(rec)) return false;
    if (shown()) { done = true; return true; }
    latest = 0; open = true; said = [];
    return false;
  };
  return { take, result: () => (shown() ? latest : 0) };
}

/** The time in milliseconds of the last reply the page shows in the main conversation of transcript lines `lines`, or 0. */
function lastShownReplyAt(lines) {
  const scan = shownReplyScan();
  for (let i = lines.length - 1; i >= 0; i--) if (scan.take(lines[i])) break;
  return scan.result();
}

module.exports = { createReplyTail, lastShownReplyAt, shownReplyScan, asksForTools, QUIET_MAX };
