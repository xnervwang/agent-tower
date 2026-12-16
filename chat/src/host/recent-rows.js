// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rows of an empty page's Recent sessions (chat/index.js recentConversations), from the folder's conversations,
 * newest first. As the Claude Code panel's new look lists only the sessions that have a summary, which a Claude Code
 * conversation has from its first message, a conversation with no title that has had no message of the user is left
 * out: OpenCode keeps one as soon as it is made, and so lists a conversation opened and never sent anything. One with no
 * title kept for a message it had is named as its tab and the session list name it, "New conversation" ("(untitled)"
 * for a Codex one, as Codex Plus names it). The page's own conversation is left out as well.
 *
 *   recentRows(list, { except, max, sent })
 *     list    [{ id, title, untitled?, engine?, sent?, ... }]: `untitled` marks a row whose title is a stand-in, `engine`
 *             its agent's id, `sent` that the user has written in it
 *     except  the id of the page's own conversation
 *     max     how many rows at most
 *     sent    (row) => whether the user has written in it, for what the listing did not say (a conversation open here)
 */
const UNTITLED = Object.freeze({ codex: '(untitled)' });
const NO_TITLE = 'New conversation';

function recentRows(list, { except = '', max = Infinity, sent = () => false } = {}) {
  const out = [];
  for (const r of Array.isArray(list) ? list : []) {
    if (out.length >= max) break;
    if (!r || !r.id || r.id === except) continue;
    if (!r.untitled) { out.push(r); continue; }
    let wrote = r.sent === true;
    if (!wrote) { try { wrote = sent(r) === true; } catch (_) { wrote = false; } }
    if (!wrote) continue;
    out.push({ ...r, title: UNTITLED[r.engine] || NO_TITLE });
  }
  return out;
}

module.exports = { recentRows };
