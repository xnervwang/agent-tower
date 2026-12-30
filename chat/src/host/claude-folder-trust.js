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
 * conversations in the same folder wait for the same answer.
 *
 * A folder is judged as Claude Code's panel judges it, for a new conversation and one opened again alike: trusted when
 * Claude Code records it trusted (its `claude workspace-trust --json` counts a record of the home folder too), else by
 * this window's answer, else asked about. Claude Code keeps no answer for the home folder, so its panel asks about one
 * without a record in each new window: here too only this window's answer counts for it, not the engine's acceptance
 * of another window's (`accepted`). The engine holds this window's Trust folder only while it runs (a home folder
 * without a record) or while the record lasts, so a trusted answer is told to it again (trustFolder()) whenever it no
 * longer holds the folder trusted, as after the conversation host restarted, and Claude Code's panel passes its answer
 * with each session it starts. What a conversation's commands meet later in a folder Claude Code keeps no answer for
 * is src/host/claude-trust.js's.
 *
 *   gate(conv)      resolves to 'trusted' or 'declined'; 'trusted' for a conversation without folderTrust() (another
 *                   agent's, or an engine that does not tell), and when what Claude Code keeps cannot be read
 *   review(conv)    asks again, even after Don't trust; resolves as gate() does
 *   known(conv)     without asking: 'trusted' as gate() would resolve without a box, 'declined' for this window's
 *                   Don't trust, else 'ask'; like gate() it tells the engine this window's Trust folder again
 *   basisOf(conv)   why the conversation's folder was last found trusted: 'record' (Claude Code records it), 'window'
 *                   (this window's answer), or '' (not found trusted, or nothing to read)
 *   onTrusted(fn)   fn() whenever a folder becomes trusted in this window; returns a disposable
 */

/* The box keeps what fits on the screen of a long folder path (src/long-dialog.js). */
const longDialog = require('../../../src/long-dialog');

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
      .then(() => longDialog.ask(vscode, { message: dialog.title, detail: dialog.detail, buttons: [dialog.dontTrust, dialog.trust] }))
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

  /* Trusted by Claude Code's record, the home folder's included; not a home folder the engine accepted only because a
     page trusted it, in this window or another. */
  const recorded = (t) => t.trusted === true && !(t.home === true && t.accepted === true);
  /* Why each conversation's folder was last found trusted (basisOf). */
  const basis = new WeakMap();
  /* This window's answer for conversation `conv`, whose engine says `t`: a Trust folder the engine no longer holds is
     told to it again before the conversation goes on. */
  async function answered(conv, t, answer) {
    if (answer !== 'trusted') { basis.delete(conv); return answer; }
    if (t.trusted !== true && typeof conv.trustFolder === 'function') {
      try { await conv.trustFolder(); } catch (e) { say(`Claude Code was not told again that ${t.directory || keyOf(t)} is trusted: ${(e && e.message) || e}`); }
    }
    basis.set(conv, 'window');
    return answer;
  }
  /* What Claude Code records, else this window's answer; undefined when neither tells. */
  async function judge(conv) {
    const t = await read(conv);
    if (!t) { basis.delete(conv); return { answer: 'trusted', t: null }; }
    if (recorded(t)) { basis.set(conv, 'record'); return { answer: 'trusted', t }; }
    const had = answers.get(keyOf(t));
    return { answer: had ? await answered(conv, t, had) : undefined, t };
  }

  async function gate(conv) {
    const j = await judge(conv);
    if (j.answer) return j.answer;
    return ask(conv, j.t).then((a) => answered(conv, { ...j.t, trusted: true }, a));
  }

  async function review(conv) {
    const t = await read(conv);
    if (!t) return 'trusted';
    if (recorded(t)) { basis.set(conv, 'record'); return 'trusted'; }
    if (answers.get(keyOf(t)) === 'declined') answers.delete(keyOf(t));
    const had = answers.get(keyOf(t));
    if (had) return answered(conv, t, had);
    return ask(conv, t).then((a) => answered(conv, { ...t, trusted: true }, a));
  }

  async function known(conv) {
    const j = await judge(conv);
    return j.answer || 'ask';
  }

  function onTrusted(fn) {
    listeners.add(fn);
    return { dispose: () => listeners.delete(fn) };
  }

  return { gate, review, known, basisOf: (conv) => (conv && basis.get(conv)) || '', onTrusted };
}

module.exports = { createTrustGate };
