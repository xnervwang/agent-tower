// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The ask for a token mode on a chat page, Claude Code's, Codex's or OpenCode's alike, over its message box
 * (chat/media/token-ask.js), as Agent Tower's core has it (src/token-choice.js pageAsk, handed here as core.tokenAsk):
 * put up on every chat page of the window by the first message any of them sends, since the mode is the user's and not
 * the conversation's, and answered on any of them. Nothing of it is asked as the window opens, and no message waits for
 * it.
 *
 *   page(ask, { post, webview, raises })
 *              posts ASK_MESSAGE { ask } to the page each time ask.now() changes (ask.onDidChange), at once when it
 *              asks anything, and again once the page says it has loaded ('ready' from webview); `ask` is
 *              { title, detail, busy } or null. A 'send' from the page has ask.raise() put it up, while raises() is
 *              true. The page's ANSWER_MESSAGE { pick } goes to ask.answer(pick), pick one of 'choose', 'more' and
 *              'later'. Returns the function that stops listening.
 */
const ASK_MESSAGE = 'tokenAsk';
const ANSWER_MESSAGE = 'tokenAskAnswer';
/* The message types the page posts once it has loaded and when it sends a message (chat/media/chat.js). */
const PAGE_READY = 'ready';
const SEND = 'send';
const PICKS = Object.freeze(['choose', 'more', 'later']);
const MAX_WORDS = 600;

/* The ask in the form the page gets it: its words cut to a length a page can show, or null. */
function shape(a) {
  if (!a || typeof a !== 'object') return null;
  const words = (v) => (typeof v === 'string' ? v.slice(0, MAX_WORDS) : '');
  const title = words(a.title);
  return title ? { title, detail: words(a.detail), busy: a.busy === true } : null;
}

function page(ask, { post, webview, raises = () => true } = {}) {
  const usable = !!ask && typeof ask === 'object';
  const now = () => { try { return shape(usable && typeof ask.now === 'function' ? ask.now() : null); } catch (_) { return null; } };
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
  try { if (usable && typeof ask.onDidChange === 'function') subs.push(ask.onDidChange(() => say(false))); } catch (_) { /* no ask to follow */ }
  try {
    if (webview && typeof webview.onDidReceiveMessage === 'function') {
      subs.push(webview.onDidReceiveMessage((m) => {
        if (!m || !usable) return;
        if (m.type === PAGE_READY) { say(true); return; }
        if (m.type === SEND) {
          let on = false;
          try { on = raises() === true; } catch (_) { on = false; }
          if (on && typeof ask.raise === 'function') { try { ask.raise(); } catch (_) { /* the core says what failed */ } }
          return;
        }
        if (m.type !== ANSWER_MESSAGE || !PICKS.includes(m.pick) || typeof ask.answer !== 'function') return;
        Promise.resolve().then(() => ask.answer(m.pick)).catch(() => { /* the core says what failed */ });
      }));
    }
  } catch (_) { /* the page has gone */ }
  return () => { for (const s of subs) if (s && typeof s.dispose === 'function') { try { s.dispose(); } catch (_) { /* gone */ } } };
}

module.exports = { page, shape, ASK_MESSAGE, ANSWER_MESSAGE, PICKS };
