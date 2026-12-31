// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Agent Tower says to the user, and to whoever sends a message, about a temporary conversation once its tab or
 * sidebar has closed (src/session-list.js, docs/temporary-conversations.md). `title` is the conversation's title as the
 * list shows it, `minutes` a whole number of minutes, `work` how many background commands and sub-agents deleting it
 * stops (the row's backgroundCount).
 */
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/* The notification of the window that closed it, with Keep, Delete Now and Open. */
const closedNotice = (title, minutes, work) => `Temporary conversation "${title}" was closed. It will be deleted in ${plural(minutes, 'minute', 'minutes')}.`
  + (work > 0 ? ` Deleting it will also stop ${plural(work, 'running background command or sub-agent', 'running background commands or sub-agents')}.` : '');
/* The line above the Conversations list for a conversation counting down, with the same three buttons. */
const countdownLine = (title, minutes) => `"${title}" will be deleted in ${plural(minutes, 'minute', 'minutes')}.`;
/* The same line once its agent's program could not delete it: nothing is tried again by itself, and Delete Now tries. */
const notDeletedLine = (title) => `"${title}" couldn’t be deleted.`;
/* What a button of an earlier notification or of a countdown line says when it is pressed after it stopped applying. */
const goneAlready = (title) => `"${title}" has already been deleted.`;
const keptAlready = (title) => `"${title}" is no longer temporary.`;
const openAgain = (title) => `"${title}" is open again and was not deleted. Close it to restart the countdown.`;
/* Why a closed temporary conversation takes no message, as the sender is told it ("not received: <reason>"). */
const REFUSED = 'the temporary conversation is closed and waiting to be deleted';

module.exports = { closedNotice, countdownLine, notDeletedLine, goneAlready, keptAlready, openAgain, REFUSED };
