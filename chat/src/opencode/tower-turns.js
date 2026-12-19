// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the two messages Agent Tower sends an OpenCode conversation on its own begin (src/host/idle-turns.js): the one a
 * wake-up the model set sends (src/host/wakeups.js) and the notice that a command the conversation left detached is no
 * longer running (src/host/detached-ends.js). Neither is the user's, so neither moves the conversation's lastUserAt
 * (index.js, user-times.js), and the mapper marks the notice synthetic (mapper.js), which the chat page draws folded as
 * Agent Tower's (chat/src/ui/view-model.js agentTowerNotice).
 *
 * Both are the words the Claude Code and Codex engines use for theirs, so that the chat page and the turn's owner
 * (chat/src/ui/view-model.js WAKEUP_LINE and NOTICE_HEAD, chat/src/host/turn-owner.js WAKEUP_HEAD) know them whatever
 * the engine.
 */

/* The first line of every message a wake-up sends. */
const WAKEUP_PREFIX = '[Wake-up set in this conversation: sent by its timer, not by the user, and not an answer to anything '
  + 'waiting for one.]\n';
/* How a notice of Agent Tower's begins. */
const NOTICE_HEAD = 'Agent Tower notice, not a message from the user:';

const textOf = (t) => (typeof t === 'string' ? t : '');
const isWakeup = (text) => textOf(text).replace(/\r\n/g, '\n').startsWith(WAKEUP_PREFIX);
const isTowerNotice = (text) => textOf(text).replace(/^\s+/, '').startsWith(NOTICE_HEAD);
/* Whether `text` is one of the two. */
const isTowerTurn = (text) => isWakeup(text) || isTowerNotice(text);

module.exports = { WAKEUP_PREFIX, NOTICE_HEAD, isWakeup, isTowerNotice, isTowerTurn };
