// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The message a chat page sends again once Install under a turn's error that its agent's program is not installed
 * (the view model's notice `install`, chat/src/ui/view-model.js installOf) has found the program: that program never
 * started, so the message never reached the model, and sending it again does not spend twice.
 *
 * resendOf(state, noticeId, last) is `last`, what this page sent last ({ msg, ide, text }: the page's own send message,
 * the IDE context that went with it and its words), when it is the message whose turn ended with the notice `noticeId`
 * and nothing has been sent in the conversation since; null otherwise. Nothing has been sent since when no user
 * message, from this page or from anywhere else, comes after the notice in the log, none is on its way (`sending`,
 * `queued`) and no turn runs. It is that message when the turn's own user message, where the log has one, has its words;
 * a message the agent gave back unsent has none there, and is the page's last send then.
 *
 * A page sends one message again per notice at most: ChatPanel keeps the notices it sent again for (resentFor) and the
 * ones whose install is still going (installing), so that a second click asks nothing new.
 */
const same = (a, b) => String(a == null ? '' : a).trim() === String(b == null ? '' : b).trim();

function resendOf(state, noticeId, last) {
  if (!state || !Array.isArray(state.items) || !noticeId || !last || !last.msg) return null;
  if (state.turn || (Array.isArray(state.sending) && state.sending.length) || (Array.isArray(state.queued) && state.queued.length)) return null;
  const items = state.items;
  const at = items.findIndex((it) => it && it.id === noticeId && it.kind === 'notice');
  if (at < 0 || !items[at].install) return null;
  if (items.slice(at + 1).some((it) => it && it.kind === 'user')) return null;
  const turn = items[at].turn;
  const own = turn ? items.filter((it) => it && it.kind === 'user' && it.turn === turn) : [];
  if (own.length && !own.some((it) => same(it.text, last.text))) return null;
  return last;
}

module.exports = { resendOf };
