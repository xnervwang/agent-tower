// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of the Undo on the card of a Codex turn's edits (chat/media/codex-undo.js draws it), as Codex's own
 * panel has it: the button takes back the files that turn changed, without asking, and then offers Reapply.
 *
 * Both go the way every engine rewinds: backend.rewindStage(id, turnId, { mode: 'code', scope: 'turn' }), with
 * `reapply: true` for Reapply, and then rewindCommit(id), which under 'code' takes nothing from the conversation.
 * Whether a card's button can be pressed is backend.rewindCheck with the same options.
 *
 * The page says 'codexReady' once it has loaded (answered with 'codexUndoOn'), asks with 'codexUndoCheck'
 * { turnId, action } and 'codexUndo' { turnId, action }, `action` 'undo' or 'reapply', and hears 'codexUndoState'
 * { turnId, action, ok, why } and 'codexUndoDone' { turnId, action, ok, files? | title, detail, lists, toast }. A
 * refusal in Codex's panel's words (EngineError 'rewindFailed') comes as its dialog: `title`, `detail` (the text under
 * it) and `lists` [{ heading, paths: [{ path, label }] }], the files git applied cleanly, skipped and found in conflict;
 * any other failure as `toast`, the panel's "Failed to revert changes".
 *
 * createCodexUndo({ id, backend, post, log }) returns { onMessage(msg) }, true for a message it took; withUndo(composer,
 * undo) is the Codex composer (src/host/codex-composer.js) with that put in front of its onMessage.
 */
const path = require('path');

const MAX_PATHS = 200;
const MAX_TEXT = 4000;
const TOASTS = Object.freeze({ undo: 'Failed to revert changes', reapply: 'Failed to reapply changes' });
const HEADINGS = Object.freeze([['appliedPaths', 'Applied cleanly'], ['skippedPaths', 'Skipped'], ['conflictedPaths', 'Conflicts']]);

const str = (v, max = MAX_TEXT) => (typeof v === 'string' ? v.slice(0, max) : '');
const actionOf = (msg) => (msg && msg.action === 'reapply' ? 'reapply' : 'undo');
const turnOf = (msg) => {
  const t = msg && typeof msg.turnId === 'string' ? msg.turnId : '';
  return t && t.length <= 200 && !/[\0\n]/.test(t) ? t : '';
};

/* The dialog Codex's panel shows for a refused patch action, from the engine's refusal: its title, the text under it
   and the files in each group, each with the absolute path that opening it takes. */
function dialogOf(err) {
  const r = err && err.result && typeof err.result === 'object' ? err.result : null;
  const root = str(err && err.root);
  const lists = [];
  if (r) {
    for (const [k, heading] of HEADINGS) {
      const list = (Array.isArray(r[k]) ? r[k] : []).filter((p) => typeof p === 'string' && p && !/[\0\n]/.test(p)).slice(0, MAX_PATHS);
      if (list.length) lists.push({ heading: `${heading} (${list.length})`, paths: list.map((p) => ({ label: p, path: root && !path.isAbsolute(p) ? path.join(root, p) : p })) });
    }
  }
  /* With the files listed, the text under the title is the panel's line before them; without, all of it. */
  const detail = str(err && err.detail);
  return { title: str(err && err.message, 300), detail: lists.length ? detail.split('\n\n')[0] : detail, lists };
}

function createCodexUndo({ id, backend, post, log = () => {} } = {}) {
  const say = (msg) => { try { post(msg); } catch (_) { /* the page has gone */ } };
  const can = !!backend && typeof backend.rewindStage === 'function' && typeof backend.rewindCommit === 'function' && typeof backend.rewindCheck === 'function';
  const running = new Set();
  const opts = (action) => ({ mode: 'code', scope: 'turn', ...(action === 'reapply' ? { reapply: true } : {}) });

  async function check(turnId, action) {
    let r;
    try { r = await backend.rewindCheck(id, turnId, opts(action)); } catch (e) { r = { ok: false, why: str(e && e.message, 300) }; }
    say({ type: 'codexUndoState', turnId, action, ok: !!(r && r.ok === true), why: str(r && r.why, 300) });
  }

  async function run(turnId, action) {
    if (running.has(turnId)) return;
    running.add(turnId);
    try {
      const staged = await backend.rewindStage(id, turnId, opts(action));
      await backend.rewindCommit(id);
      const files = (staged && Array.isArray(staged.files) ? staged.files : []).slice(0, MAX_PATHS).map((f) => ({ file: str(f && f.file, 1000), status: str(f && f.status, 20) }));
      log(`${action === 'reapply' ? 'reapplied' : 'undid'} the files of turn ${turnId} in ${id}: ${files.length} files`);
      say({ type: 'codexUndoDone', turnId, action, ok: true, files });
    } catch (e) {
      log(`${action} of turn ${turnId} in ${id} failed: ${(e && e.message) || e}`);
      if (e && e.code === 'rewindFailed') say({ type: 'codexUndoDone', turnId, action, ok: false, ...dialogOf(e) });
      else say({ type: 'codexUndoDone', turnId, action, ok: false, toast: TOASTS[action] });
    } finally {
      running.delete(turnId);
    }
  }

  return {
    onMessage(msg) {
      const type = msg && msg.type;
      if (type === 'codexReady') { say({ type: 'codexUndoOn', on: can }); return false; }
      if (type !== 'codexUndoCheck' && type !== 'codexUndo') return false;
      const turnId = turnOf(msg);
      if (!can || !turnId) return true;
      if (type === 'codexUndoCheck') check(turnId, actionOf(msg));
      else run(turnId, actionOf(msg));
      return true;
    },
  };
}

/* The Codex composer with `undo` first in line for the page's messages. */
function withUndo(composer, undo) {
  if (!composer || !undo) return composer;
  const wrapped = Object.create(composer);
  wrapped.onMessage = (msg) => { if (!undo.onMessage(msg)) composer.onMessage(msg); };
  return wrapped;
}

module.exports = { createCodexUndo, withUndo, dialogOf };
