// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Archive for the conversation of a chat tab, as the Codex page's own menu has it: the same mark the conversation list's
 * Archive button sets, through Agent Tower's archive() (docs/protocol.md, What the core tells sources). An archived
 * conversation can still run and be opened, so archiving does not wait for a turn to end and leaves the tab open; the
 * conversation list shows it under Archived. Agent Tower does not write the agent's own archive.
 */

/* Whether Agent Tower's interface `core` has archive(). */
function canArchive(core) {
  try { return !!core && Array.isArray(core.features) && core.features.includes('archive') && typeof core.archive === 'function'; } catch (_) { return false; }
}

/*
 * Archives conversation `sessionId` of source `sourceId`. Resolves { outcome, reason }: 'archived'; 'notListed' when no
 * open window's conversation list shows it; 'refused' with why (Restricted Mode, no conversation list, no archive()),
 * or 'failed' with the error's message. Never rejects.
 */
async function archiveHere(core, sourceId, sessionId) {
  const id = String(sessionId || '');
  if (!id) return { outcome: 'refused', reason: 'there is no conversation in front to archive' };
  if (!canArchive(core)) return { outcome: 'refused', reason: 'this Agent Tower cannot archive conversations' };
  let got;
  try { got = await core.archive({ sourceId: String(sourceId || ''), sessionIds: [id] }); } catch (e) {
    return { outcome: 'failed', reason: String((e && e.message) || e).slice(0, 300) };
  }
  const r = Array.isArray(got) ? got.find((x) => x && x.sessionId === id) : null;
  if (!r) return { outcome: 'failed', reason: 'Agent Tower gave no answer for this conversation' };
  const outcome = r.outcome === 'archived' || r.outcome === 'notListed' ? r.outcome : 'refused';
  return { outcome, reason: String(r.reason || '').slice(0, 300) };
}

/* What the user is told after archiveHere() answered `r` for the conversation titled `title`: { error, text }. */
function archiveWords(r, title) {
  const name = String(title || '').trim();
  const it = name ? `"${name.length > 80 ? `${name.slice(0, 79)}…` : name}"` : 'the conversation';
  if (r && r.outcome === 'archived') return { error: false, text: `Archived ${it}. It stays open here, and the conversation list shows it under Archived.` };
  const why = r && r.reason ? r.reason : 'Agent Tower did not say why';
  return { error: !!(r && r.outcome === 'failed'), text: `Not archived: ${why}.` };
}

/* Codex's panel asks before it archives a chat, and asks to stop it first while a turn of it runs: that question for a
   Codex conversation, { question, detail, button }, or null for another agent's, which is archived at once. */
function archiveQuestion(engine, running) {
  if (engine !== 'codex') return null;
  return running
    ? { question: 'Stop and archive this chat?', detail: 'Archiving will stop any ongoing work. You can find it later in your archived chats.', button: 'Stop and archive' }
    : { question: 'Archive chat?', detail: 'You can find it later in your archived chats.', button: 'Archive' };
}

module.exports = { canArchive, archiveHere, archiveWords, archiveQuestion };
