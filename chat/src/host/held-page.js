// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The page of a chat tab whose conversation another program has open (src/host/chat-editor.js heldPage): the
 * conversation's history, which its engine reads without opening it (readHistory, as Codex's engine has; its events
 * are those of history()), under a banner saying where it is open, in a chat page whose message box sends nothing
 * (src/ui/chat-panel.js readOnly). The conversation is not opened, so nothing here holds it or sends it anything, but
 * for the answers to its prompts where `answer` is given (below).
 */
const { historyFor } = require('./history');

const REFUSED = 'This conversation is open elsewhere, so this tab shows its history only.';

/*
 * deps:
 *   backend          src/host/backend.js: engine(engineId), engineOf(sessionId)
 *   makePanel(opts)  a ChatPanel (src/ui/chat-panel.js) for `opts`, its constructor's, with the window's own options
 *                    added (the extension's folder, images, links and the like)
 *   folderOf(id)     optional: the conversation's folder, or ''
 *   log(line)        optional
 *
 * Returns heldPage(panel, { sessionId, engine, banner, retry, history, surface, read, answer }) for the chat editor:
 * { banner(next), refresh(), dispose() }, or null when the conversation's engine has no readHistory and no `read` is
 * given. With `history` false the page has no history to read, as for a conversation that did not open
 * (src/host/resume-failed.js), and refresh() reads none; `surface` (resume-failed.js surfaceOf) is what such a page
 * offers beyond that. `read()`, when given, reads the history in place of the engine: a Promise of its events, or of
 * null when there are none to read (the Agent Tower background process's account of a conversation, host-let-go.js).
 * `answer(method, params)`, when given, answers a permission prompt or a question that history shows open, where the
 * conversation runs (host-let-go.js answer()): the page's Allow, Deny and the like go there as respondPermission
 * { requestId, decision, ... }, a question's answer as respondQuestion { requestId, answer }; a Promise of true once
 * taken, false when the prompt is no longer open. The history is read again once it answers, for the page to show
 * what came of it. Without `answer` the page's answers are refused.
 */
function createHeldPage(deps) {
  const log = (line) => { try { if (deps.log) deps.log(line); } catch (_) { /* not logged */ } };
  const refused = () => Promise.reject(new Error(REFUSED));
  return (panel, held) => {
    const id = held.sessionId;
    let engine = held.engine || '';
    try { if (!engine) engine = String(deps.backend.engineOf(id) || ''); } catch (_) { engine = ''; }
    let eng = null;
    try { eng = engine ? deps.backend.engine(engine) : null; } catch (_) { eng = null; }
    const own = typeof held.read === 'function' ? held.read : null;
    if (!own && (!eng || typeof eng.readHistory !== 'function')) return null;
    let cwd = '';
    try { cwd = (deps.folderOf && deps.folderOf(id)) || ''; } catch (_) { cwd = ''; }
    const surface = held.surface && typeof held.surface === 'object' ? held.surface : {};
    const answer = typeof held.answer === 'function' ? held.answer : null;
    /* An answer goes where the conversation runs, and the history is read again then, for what came of it. */
    let read = () => {};
    const answered = (method, params) => Promise.resolve().then(() => answer(method, params)).then((ok) => { read(); return ok === true; });
    const respond = answer ? (requestId, decision, more) => {
      const o = more && typeof more === 'object' ? more : {};
      return answered('respondPermission', { requestId, decision, ...['message', 'input', 'destination'].reduce((a, k) => (o[k] !== undefined ? { ...a, [k]: o[k] } : a), {}),
        ...(o.readToEnd === true ? { readToEnd: true } : {}), ...(o.byEscape === true ? { byEscape: true } : {}) });
    } : refused;
    const respondQuestion = answer ? { respondQuestion: (requestId, a) => answered('respondQuestion', { requestId, answer: a }) } : {};
    const conversation = { id, engine, cwd, ...(surface.conversation || {}), on: () => () => {}, send: refused, abort: () => {}, setModel: refused, ...respondQuestion };
    const chat = deps.makePanel({
      panel,
      conversation,
      listModels: () => Promise.resolve([]),
      respond,
      readOnly: held.banner,
      retry: held.retry,
      ...(surface.asOpen === true ? { asOpen: true } : {}),
    });
    /* Only the latest read is drawn, so an older one that answers late does not replace it. */
    let reads = 0;
    read = () => {
      if (held.history === false) return;
      const n = ++reads;
      return Promise.resolve().then(() => (own ? own() : eng.readHistory(id))).then((events) => {
        if (n === reads && !chat.disposed && !(own && !events)) chat.replaceHistory(historyFor(events).events);
      }, (e) => log(`reading the history of ${id}, which is open elsewhere: ${(e && e.message) || e}`));
    };
    read();
    return { banner: (b) => chat.setReadOnly(b), refresh: read, dispose: () => chat.dispose() };
  };
}

module.exports = { createHeldPage, REFUSED };
