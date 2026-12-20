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
 * (chat/src/timer-line.js, chat/src/ui/view-model.js NOTICE_HEAD) know them whatever the engine. A scheduled task's
 * message, whose first line chat/src/timer-line.js gives as well, is no more the user's than a wake-up's.
 */
const { WAKEUP_PREFIX, isTimerMessage } = require('../timer-line');

/* How a notice of Agent Tower's begins. */
const NOTICE_HEAD = 'Agent Tower notice, not a message from the user:';

const textOf = (t) => (typeof t === 'string' ? t : '');
const isWakeup = (text) => textOf(text).replace(/\r\n/g, '\n').startsWith(WAKEUP_PREFIX);
const isTowerNotice = (text) => textOf(text).replace(/^\s+/, '').startsWith(NOTICE_HEAD);
/* Whether `text` is one of the two, or a scheduled task's message. */
const isTowerTurn = (text) => isTimerMessage(text) || isTowerNotice(text);

module.exports = { WAKEUP_PREFIX, NOTICE_HEAD, isWakeup, isTowerNotice, isTowerTurn };
