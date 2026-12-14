// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether a Claude Code conversation may start its program in its folder, asked as Claude Code's own panel asks before
 * it starts a session: the conversation's folderTrust() (src/engines/claude/trust.js) says whether Claude Code trusts
 * the folder, and when it does not, VS Code's modal warning asks with the engine's words (Trust folder, Don't trust).
 * Trust folder calls the conversation's trustFolder(), which records it where Claude Code keeps it. Don't trust, or
 * closing the box, is kept for the window: a conversation in that folder starts nothing, and is not asked again until
 * review() asks once more (the page's Review trust) or the window is reloaded. One box at a time for each folder, as
 * conversations in the same folder wait for the same answer. Claude Code keeps no answer for the home folder, so its
 * panel asks about it in each new window: here too only this window's answer counts for it, whatever the engine kept
 * from another window's (its `accepted`). What a conversation's commands meet later in a folder Claude Code keeps no
 * answer for is src/host/claude-trust.js's.
 *
 *   gate(conv)      resolves to 'trusted' or 'declined'; 'trusted' for a conversation without folderTrust() (another
 *                   agent's, or an engine that does not tell), and when what Claude Code keeps cannot be read
 *   review(conv)    asks again, even after Don't trust; resolves as gate() does
 *   known(conv)     without asking: 'trusted' as gate() would resolve without a box, 'declined' for this window's
 *                   Don't trust, else 'ask'
 *   onTrusted(fn)   fn() whenever a folder becomes trusted in this window; returns a disposable
 */

/* The answer to the box: the label of the button picked, or undefined when it was closed. */
function answerOf(picked, dialog) {
  return picked !== undefined && picked === dialog.trust ? 'trusted' : 'declined';
}

function createTrustGate({ vscode, log = () => {} } = {}) {
  /* The window's answers by the key Claude Code keeps trust under (the repository's root, else the folder). */
  const answers = new Map();
  const asking = new Map();
  const listeners = new Set();
  const say = (line) => { try { log(line); } catch (_) { /* not logged */ } };

  async function read(conv) {
    if (!conv || typeof conv.folderTrust !== 'function') return null;
    try {
      const t = await conv.folderTrust();
      return t && typeof t === 'object' ? t : null;
    } catch (e) {
      say(`whether Claude Code trusts the folder could not be read: ${(e && e.message) || e}`);
      return null;
    }
  }
  const keyOf = (t) => String(t.key || t.root || t.directory || '');
  /* The box's text when the engine gives none: the folder, and the repository it is part of (Claude Code keeps the
     answer for the repository's root, `key`). */
  const detailOf = (t) => {
    const root = String(t.root || (t.key && t.key !== t.directory ? t.key : '') || '');
    const where = String(t.directory || t.key || '');
    return root && root !== where ? `${where}\n\nThis folder is part of the repository at ${root}. Trusting it trusts the whole repository.` : where;
  };

  function ask(conv, t) {
    const key = keyOf(t);
    if (asking.has(key)) return asking.get(key);
    const d = t.dialog && typeof t.dialog === 'object' ? t.dialog : {};
    const dialog = { title: String(d.title || 'Trust this folder in Claude Code?'), detail: String(d.detail || detailOf(t)),
      trust: String(d.trust || 'Trust folder'), dontTrust: String(d.dontTrust || 'Don’t trust') };
    const p = Promise.resolve()
      .then(() => vscode.window.showWarningMessage(dialog.title, { modal: true, detail: dialog.detail }, dialog.dontTrust, dialog.trust))
      .then(async (picked) => {
        const answer = answerOf(picked, dialog);
        if (answer === 'trusted' && typeof conv.trustFolder === 'function') {
          /* Not written (the home folder, which Claude Code does not keep an answer for, or a file it could not write):
             trusted for this window all the same, as Claude Code's panel keeps it. */
          try { await conv.trustFolder(); } catch (e) { say(`Claude Code's record that ${t.directory || key} is trusted was not written: ${(e && e.message) || e}`); }
        }
        answers.set(key, answer);
        if (answer === 'trusted') for (const fn of [...listeners]) { try { fn(); } catch (_) { /* the listener's */ } }
        return answer;
      })
      .catch((e) => { say(`the folder trust box failed: ${(e && e.message) || e}`); return 'declined'; })
      .finally(() => { asking.delete(key); });
    asking.set(key, p);
    return p;
  }

  async function gate(conv) {
    const t = await read(conv);
    if (!t) return 'trusted';
    if (t.trusted === true && t.home !== true) return 'trusted';
    const had = answers.get(keyOf(t));
    if (had) return had;
    return ask(conv, t);
  }

  async function review(conv) {
    const t = await read(conv);
    if (!t) return 'trusted';
    if (t.trusted === true && t.home !== true) return 'trusted';
    if (answers.get(keyOf(t)) === 'declined') answers.delete(keyOf(t));
    return answers.get(keyOf(t)) || ask(conv, t);
  }

  async function known(conv) {
    const t = await read(conv);
    if (!t) return 'trusted';
    if (t.trusted === true && t.home !== true) return 'trusted';
    return answers.get(keyOf(t)) || 'ask';
  }

  function onTrusted(fn) {
    listeners.add(fn);
    return { dispose: () => listeners.delete(fn) };
  }

  return { gate, review, known, onTrusted };
}

module.exports = { createTrustGate };
