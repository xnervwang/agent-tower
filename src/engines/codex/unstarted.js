// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation whose first turn has not started, and the answer of an app-server asked about a thread it has
 * not loaded. Codex's own page sends a new tab nothing about its thread: it never lists background terminals, reads a
 * goal only after it resumes a conversation, and lists MCP servers with no thread. So the parts of the engine that read
 * these for a conversation leave out one that has not started (no message sent yet, or one started with no folder,
 * which has no thread at all: no-folder.js); once its first turn starts they read them as for any other.
 *
 * A thread the app-server has not loaded, such as a sub-agent opened without loading it (subagent-open.js), is
 * answered "thread not found". Nothing runs for it in that app-server, so that answer is taken as nothing there, and
 * not logged.
 *
 *   unstarted(conv)   whether the conversation has had no turn: its hasThread() says false
 *   notLoaded(error)  whether a request failed because the app-server has not loaded the thread
 */

const NOT_LOADED = /\bthread not found\b/i;

const unstarted = (conv) => !!conv && typeof conv.hasThread === 'function' && conv.hasThread() === false;
const notLoaded = (e) => NOT_LOADED.test(String((e && e.message) || e || ''));

module.exports = { unstarted, notLoaded, NOT_LOADED };
