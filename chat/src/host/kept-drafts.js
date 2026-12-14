// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The text left unsent in a Codex conversation's message box when its last page in this window closes, kept for the
 * next page of it, as Codex's own panel keeps it. A page's own saved state goes with its tab, so the page tells its
 * panel the draft each time it saves it (media/chat.js saveDraft, 'draftKept', which src/ui/chat-panel.js keeps as
 * keptDraft), and when the page closes this puts that text with the drafts the window gives the next page of the
 * conversation it opens (index.js `drafts`, which that page's box takes through compose()). While another page of the
 * conversation stays open, that page has the box, and nothing is kept. Claude Code's and OpenCode's pages keep none.
 *
 * keepClosedDraft({ chat, chats, drafts, engine }): chat is the closing ChatPanel, chats the window's pages, drafts the
 * window's Map of conversation id to draft, engine the conversation's engine. Returns whether a draft was kept.
 */
function keepClosedDraft({ chat, chats, drafts, engine }) {
  if (engine !== 'codex' || !chat || !chat.conversation || !drafts) return false;
  const id = String(chat.conversation.id || '');
  if (!id) return false;
  for (const c of chats || []) if (c !== chat && !c.disposed && c.conversation && c.conversation.id === id) return false;
  const text = typeof chat.keptDraft === 'string' ? chat.keptDraft : '';
  if (!text.trim()) { drafts.delete(id); return false; }
  drafts.set(id, text);
  return true;
}

module.exports = { keepClosedDraft };
