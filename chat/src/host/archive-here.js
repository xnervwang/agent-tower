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

/* Codex's panel archives an idle chat at once. It asks first while a turn of the chat runs, to stop it, and while the
   chat has a scheduled task, which archiving removes; a running chat is asked the running question either way, told
   that its task goes too. Agent Tower's counterpart of that task is the conversation's wake-up
   (src/engines/codex/wakeup.js), which has no name, so the words are those for a task without one. Codex points to its
   settings for archived chats; here they are in the conversation list. The question for a Codex conversation that
   `running` says runs and `wakeup` says has a wake-up, { question, detail, button }, or null when nothing is asked. */
function archiveQuestion(engine, running, wakeup = false) {
  if (engine !== 'codex') return null;
  const later = 'You can find it later in your archived chats.';
  if (running) {
    return { question: 'Stop and archive this chat?', button: 'Stop and archive',
      detail: wakeup ? `Archiving will stop ongoing work and remove the scheduled task, preventing future runs. ${later}` : `Archiving will stop any ongoing work. ${later}` };
  }
  return wakeup
    ? { question: 'Archive chat and remove scheduled task?', detail: 'This chat has an active scheduled task. Archiving the chat will also remove it and stop future runs.', button: 'Archive and remove' }
    : null;
}

/* Whether Codex conversation `id` has a wake-up that the Codex engine `codex` can remove: one its wakeups(id) lists,
   paused or not (an expired one is not listed), as Codex counts a paused scheduled task. False when the engine cannot
   list or remove wake-ups or the list cannot be read, as Codex's panel then archives without asking. An engine in the
   conversation host answers with a promise. */
async function hasWakeup(codex, id) {
  const want = String(id || '').toLowerCase();
  if (!want || !codex || typeof codex.wakeups !== 'function' || typeof codex.removeWakeup !== 'function') return false;
  try {
    const list = await codex.wakeups(String(id));
    return Array.isArray(list) && list.some((w) => !!w && String(w.sessionId || '').toLowerCase() === want);
  } catch (_) { return false; }
}

/* Removes the wake-up of Codex conversation `id` through the Codex engine `codex`. Resolves { error }: '' once there is
   none (also when there was none to remove), else why it could not be removed. Never rejects. */
async function removeWakeup(codex, id) {
  if (!codex || typeof codex.removeWakeup !== 'function') return { error: 'this Codex cannot remove wake-ups' };
  try { await codex.removeWakeup(String(id || '')); } catch (e) { return { error: String((e && e.message) || e).slice(0, 300) }; }
  return { error: '' };
}

module.exports = { canArchive, archiveHere, archiveWords, archiveQuestion, hasWakeup, removeWakeup };
