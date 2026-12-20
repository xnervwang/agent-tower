// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The page of a chat tab whose conversation another program has open (src/host/chat-editor.js heldPage): the
 * conversation's history, which its engine reads without opening it (readHistory, as Codex's engine has; its events
 * are those of history()), under a banner saying where it is open, in a chat page whose message box sends nothing
 * (src/ui/chat-panel.js readOnly). The conversation is not opened, so nothing here holds it or sends it anything, but
 * for the answers to its prompts where `answer` is given, and what the page does in its turn where `act` is (below).
 */
const crypto = require('crypto');
const { historyFor } = require('./history');
const { sentAttachments } = require('../ui/view-model');

const REFUSED = 'This conversation is open elsewhere, so this tab shows its history only.';
/* The codes of act()'s failures that say the program there did not take a message: it let go of the conversation, or
   no host answers (src/host/host-let-go.js). */
const NOT_TAKEN = new Set(['notOpen', 'noHost']);

/*
 * deps:
 *   backend          src/host/backend.js: engine(engineId), engineOf(sessionId)
 *   makePanel(opts)  a ChatPanel (src/ui/chat-panel.js) for `opts`, its constructor's, with the window's own options
 *                    added (the extension's folder, images, links and the like)
 *   folderOf(id)     optional: the conversation's folder, or ''
 *   log(line)        optional
 *
 * Returns heldPage(panel, { sessionId, engine, banner, retry, history, surface, read, answer, act, takes, later }) for
 * the chat editor: { banner(next), refresh(), dispose() }, or null when the conversation's engine has no readHistory
 * and no `read` is given. With `history` false the page has no history to read, as for a conversation that did not
 * open (src/host/resume-failed.js), and refresh() reads none; `surface` (resume-failed.js surfaceOf) is what such a page
 * offers beyond that. `read()`, when given, reads the history in place of the engine: a Promise of its events, or of
 * null when there are none to read (the Agent Tower background process's account of a conversation, host-let-go.js).
 * `answer(method, params)`, when given, answers a permission prompt or a question that history shows open, where the
 * conversation runs (host-let-go.js answer()): the page's Allow, Deny and the like go there as respondPermission
 * { requestId, decision, ... }, a question's answer as respondQuestion { requestId, answer }; a Promise of true once
 * taken, false when the prompt is no longer open. The history is read again once it answers, for the page to show
 * what came of it. Without `answer` the page's answers are refused.
 *
 * `act(method, params)`, when given, does in the conversation's turn there what the page asks for (host-let-go.js
 * act()): its Stop and Esc as abort {}, a message from its box as send { text, extra, op }, which the conversation runs
 * after the turn, and Run in background on a call as runInBackground { toolId }, whose answer the page shows. The
 * message box is in use while the banner's `live` says a turn runs there and `takes()`, optional, says the program
 * there takes these: a message sent so shows as queued, with what went with it, until the history shows it, and one
 * that program did not take because it let go of the conversation, or no host answered, goes to `later(text, extra)`,
 * to be sent once the conversation opens in the tab. Without `act`, or while `live` is not set, the message box sends
 * nothing.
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
    const act = typeof held.act === 'function' ? held.act : null;
    /* An answer goes where the conversation runs, and the history is read again then, for what came of it. */
    let read = () => {};
    const answered = (method, params) => Promise.resolve().then(() => answer(method, params)).then((ok) => { read(); return ok === true; });
    const respond = answer ? (requestId, decision, more) => {
      const o = more && typeof more === 'object' ? more : {};
      return answered('respondPermission', { requestId, decision, ...['message', 'input', 'destination'].reduce((a, k) => (o[k] !== undefined ? { ...a, [k]: o[k] } : a), {}),
        ...(o.readToEnd === true ? { readToEnd: true } : {}), ...(o.byEscape === true ? { byEscape: true } : {}) });
    } : refused;
    const respondQuestion = answer ? { respondQuestion: (requestId, a) => answered('respondQuestion', { requestId, answer: a }) } : {};

    /* The banner as the page gets it: `live` only while the page can reach the turn there. */
    const takes = () => { try { return typeof held.takes !== 'function' || held.takes() === true; } catch (_) { return false; } };
    const shown = (b) => (b && typeof b === 'object' ? { ...b, live: !!act && b.live === true && takes() } : b);
    let banner = held.banner;
    let live = !!(shown(banner) && shown(banner).live);
    const acted = (method, params) => Promise.resolve().then(() => act(method, params));
    /* The messages sent from the page that the history read since does not show yet, each with how many messages of
       its words the history had when it was sent; `later` once it waits for the tab to open the conversation. */
    let pending = [];
    let lastEvents = [];
    const said = (events, text) => events.filter((e) => e && e.type === 'userMessage' && String(e.text || '') === text).length;
    const count = (v) => (Array.isArray(v) ? v.length : 0);
    const forget = (p) => { pending = pending.filter((q) => q !== p); };
    const send = act ? (text, extra) => {
      const words = String(text || '');
      const ex = Array.isArray(extra) ? { images: extra } : extra && typeof extra === 'object' ? extra : {};
      const p = { text: words, images: count(ex.images), documents: count(ex.documents), attachments: sentAttachments(ex),
        seen: said(lastEvents, words) + pending.filter((q) => q.text === words).length, later: false };
      pending.push(p);
      return acted('send', { text: words, extra: ex, op: crypto.randomBytes(8).toString('hex') }).then((r) => {
        forget(p);
        read();
        /* As src/agent-host/remote.js answers a send: the turn's end, nothing once taken with no end, null when not
           taken. */
        return r && r.end ? r.end : r && r.taken === true ? undefined : null;
      }, (e) => {
        if (e && NOT_TAKEN.has(e.code) && typeof held.later === 'function') {
          p.later = true;
          log(`a message for ${id} waits for its tab to open it here: ${(e && e.message) || e}`);
          try { held.later(words, ex); } catch (err) { log(`keeping a message for ${id}: ${(err && err.message) || err}`); }
          return undefined;
        }
        forget(p);
        read();
        throw e;
      });
    } : refused;
    const turn = act ? {
      abort: () => { acted('abort', {}).then(() => read(), (e) => log(`stopping the turn of ${id} in the background process: ${(e && e.message) || e}`)); },
      runInBackground: (toolId) => acted('runInBackground', { toolId: String(toolId || '') }).then((r) => { read(); return typeof r === 'string' && r ? r : 'failed'; }),
    } : { abort: () => {} };
    const conversation = { id, engine, cwd, ...(surface.conversation || {}), on: () => () => {}, send, setModel: refused, ...turn, ...respondQuestion };
    const chat = deps.makePanel({
      panel,
      conversation,
      listModels: () => Promise.resolve([]),
      respond,
      readOnly: shown(banner),
      retry: held.retry,
      ...(surface.asOpen === true ? { asOpen: true } : {}),
    });
    /* The page's box goes in use once the program there takes messages from the page, and out of use when it stops. */
    const relive = () => {
      const next = shown(banner);
      const now = !!(next && next.live);
      if (now !== live) { live = now; chat.setReadOnly(next); }
    };
    /* A message sent from the page shows queued until the history shows it, which a history drawn anew leaves out. */
    const requeue = (events) => {
      pending = pending.filter((p) => p.later || said(events, p.text) <= p.seen);
      if (typeof chat.dispatch !== 'function') return;
      for (const p of pending) chat.dispatch({ type: 'ui.queued', text: p.text, images: p.images, documents: p.documents, attachments: p.attachments });
    };
    /* Only the latest read is drawn, so an older one that answers late does not replace it. */
    let reads = 0;
    read = () => {
      if (held.history === false) return;
      const n = ++reads;
      return Promise.resolve().then(() => (own ? own() : eng.readHistory(id))).then((events) => {
        if (n !== reads || chat.disposed || (own && !events)) return;
        lastEvents = Array.isArray(events) ? events : [];
        chat.replaceHistory(historyFor(events).events);
        requeue(lastEvents);
        relive();
      }, (e) => log(`reading the history of ${id}, which is open elsewhere: ${(e && e.message) || e}`));
    };
    read();
    return {
      banner: (b) => { banner = b; const next = shown(b); live = !!(next && next.live); chat.setReadOnly(next); },
      refresh: read,
      dispose: () => chat.dispose(),
    };
  };
}

module.exports = { createHeldPage, REFUSED };
