// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Agent Tower says to the user, and to whoever sends a message, about a temporary conversation once its tab or
 * sidebar has closed (src/session-list.js, docs/temporary-conversations.md). `name` is the conversation's title as the
 * list shows it, or { agent } (its agent's name) for one with none, which the words name by its agent
 * (src/untitled-name.js) rather than by its id; `minutes` a whole number of minutes, `work` how many background
 * commands and sub-agents deleting it stops (the row's backgroundCount).
 */
const { untitledName } = require('./untitled-name');

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const untitled = (name) => !!name && typeof name === 'object';
/* The conversation as a sentence names it: its title in quotes, or its agent's words for one with none. */
const named = (name) => (untitled(name) ? untitledName(name.agent) : `"${name}"`);
/* `s` to begin a sentence with. */
const first = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/* The notification of the window that closed it, with Keep, Delete Now and Open. */
const closedNotice = (name, minutes, work) => `${untitled(name) ? first(untitledName(name.agent, 'temporary')) : `Temporary conversation "${name}"`} was closed. `
  + `It will be deleted in ${plural(minutes, 'minute', 'minutes')}.`
  + (work > 0 ? ` Deleting it will also stop ${plural(work, 'running background command or sub-agent', 'running background commands or sub-agents')}.` : '');
/* The line above the Conversations list for a conversation counting down, with the same three buttons. */
const countdownLine = (name, minutes) => `${first(named(name))} will be deleted in ${plural(minutes, 'minute', 'minutes')}.`;
/* The same line once its agent's program could not delete it: nothing is tried again by itself, and Delete Now tries. */
const notDeletedLine = (name) => `${first(named(name))} couldn’t be deleted.`;
/* What a button of an earlier notification or of a countdown line says when it is pressed after it stopped applying. */
const goneAlready = (name) => `${first(named(name))} has already been deleted.`;
const keptAlready = (name) => `${first(named(name))} is no longer temporary.`;
const openAgain = (name) => `${first(named(name))} is open again and was not deleted. Close it to restart the countdown.`;
/* Why a closed temporary conversation takes no message, as the sender is told it ("not received: <reason>"). */
const REFUSED = 'the temporary conversation is closed and waiting to be deleted';

module.exports = { named, closedNotice, countdownLine, notDeletedLine, goneAlready, keptAlready, openAgain, REFUSED };
