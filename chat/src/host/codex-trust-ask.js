// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The ask to trust the work plan hooks on a Codex page, over its message box (chat/media/codex-composer.js
 * showTrustAsk). It is put up on every Codex page of the window, since the trust
 * is Codex's and not the conversation's, and it can be answered on any of them. It never shows as a dialog or a
 * notification, and no message waits for it.
 *
 *   page(plan, { post, webview })
 *              posts ASK_MESSAGE { ask } to the page each time plan.trustAsk() changes, and again once the page
 *              says it has loaded ('codexReady' from webview); `ask` is
 *              { title, detail, busy } or null. The page's ANSWER_MESSAGE { pick } goes to plan.answerTrustAsk(pick),
 *              pick one of 'trust', 'show', 'later'. Returns the function that stops all this
 */
const ASK_MESSAGE = 'codexTrustAsk';
const ANSWER_MESSAGE = 'codexTrustAnswer';
const PAGE_READY = 'codexReady';
const MAX_WORDS = 600;

function shape(a) {
  if (!a || typeof a !== 'object') return null;
  const words = (v) => (typeof v === 'string' ? v.slice(0, MAX_WORDS) : '');
  const title = words(a.title);
  return title ? { title, detail: words(a.detail), busy: a.busy === true } : null;
}

function page(plan, { post, webview } = {}) {
  const now = () => { try { return shape(plan && typeof plan.trustAsk === 'function' ? plan.trustAsk() : null); } catch (_) { return null; } };
  let said = 'null';
  const say = (force) => {
    const a = now();
    const key = JSON.stringify(a);
    if (!force && key === said) return;
    said = key;
    try { post({ type: ASK_MESSAGE, ask: a }); } catch (_) { /* the page has gone */ }
  };
  if (now()) say(true);
  const subs = [];
  try { if (plan && typeof plan.onDidChangeTrustAsk === 'function') subs.push(plan.onDidChangeTrustAsk(() => say(false))); } catch (_) { /* no ask to follow */ }
  try {
    if (webview && typeof webview.onDidReceiveMessage === 'function') {
      subs.push(webview.onDidReceiveMessage((m) => {
        if (!m) return;
        if (m.type === PAGE_READY) { say(true); return; }
        if (m.type !== ANSWER_MESSAGE || typeof m.pick !== 'string' || !plan || typeof plan.answerTrustAsk !== 'function') return;
        Promise.resolve().then(() => plan.answerTrustAsk(m.pick)).catch(() => { /* the work plan says what failed */ });
      }));
    }
  } catch (_) { /* the page has gone */ }
  return () => { for (const s of subs) if (s && typeof s.dispose === 'function') { try { s.dispose(); } catch (_) { /* gone */ } } };
}

module.exports = { page, shape, ASK_MESSAGE, ANSWER_MESSAGE };
