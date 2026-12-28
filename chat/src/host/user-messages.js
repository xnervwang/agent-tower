// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The user's messages of one conversation these chat pages run, oldest first as [{ text, at }], for its source's
 * userMessages() (docs/protocol.md), which the Answer view lists the answers sent to a question from. They are what the
 * conversation's engine reads from its own record (backend userMessages(), which Claude Code's, Codex's and OpenCode's
 * engines have: src/engines/contract.js), or, for an engine without it (Antigravity's), the messages of the
 * conversation's history while it is open in this window. null when neither can be read.
 *
 *   userMessagesOf(id, { backend, manager })   `manager` as src/host/session-manager.js, its get(id) giving the open
 *                                               conversation's entry with the session object as `conversation`
 */

/* The pages of a history read at most, and the events read through for messages. */
const MAX_PAGES = 50;
const MAX_EVENTS = 100000;

const listOf = (got) => (Array.isArray(got) ? got.filter((m) => m && typeof m.text === 'string').map((m) => ({ text: m.text, at: Number(m.at) || 0 })) : null);

/* The messages of an open conversation's history, page by page from the latest back (src/host/turn-pages.js). */
async function fromHistory(conv) {
  if (!conv || typeof conv.history !== 'function') return null;
  const pages = [];
  let events = await conv.history();
  let read = 0;
  for (let n = 0; Array.isArray(events) && n < MAX_PAGES && read < MAX_EVENTS; n++) {
    read += events.length;
    pages.unshift(events.filter((ev) => ev && ev.type === 'userMessage' && ev.synthetic !== true && typeof ev.text === 'string'));
    const head = events[0];
    if (!head || head.type !== 'earlierHistory' || !(head.before > 0)) break;
    events = await conv.history({ before: head.before });
  }
  return listOf(pages.flat());
}

async function userMessagesOf(id, { backend, manager } = {}) {
  try {
    const got = listOf(backend && typeof backend.userMessages === 'function' ? await backend.userMessages(id) : null);
    if (got) return got;
  } catch (_) { /* the engine cannot read them; its open conversation's history may */ }
  try {
    const e = manager && typeof manager.get === 'function' ? manager.get(id) : null;
    return await fromHistory(e && e.conversation);
  } catch (_) {
    return null;
  }
}

module.exports = { userMessagesOf };
