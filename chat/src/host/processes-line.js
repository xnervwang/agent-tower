// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line at the top of a chat page whose conversation is open in more than one process at once, as when a
 * `claude --resume` in a terminal goes on with a conversation a tab has open: what is sent to the conversation can
 * reach any of them. The count is the one the conversation's row in this window's session list has, which its red
 * "N processes" shows (Agent Tower's core: processesOf, src/host.js), read again each time the list changes
 * (sessionHistory.onDidChange), so that the line goes once one process has the conversation again.
 *
 * page(core, { sourceId, sessionId, post, webview }) tells the page { type: 'processes', count } (chat/media/chat.js
 * applyProcesses): the count while it is two or more, 0 once it is back to one after it was more, and what it is now
 * each time the page loads ('ready'); nothing else while one process has it. Returns the function that stops it, which the page's
 * disposal calls. A core without processesOf says nothing; one without sessionHistory.onDidChange says it once.
 */

const MESSAGE = 'processes';
const PAGE_READY = 'ready';

function page(core, { sourceId, sessionId, post, webview } = {}) {
  if (!core || typeof core.processesOf !== 'function' || typeof sourceId !== 'string' || !sourceId || typeof sessionId !== 'string' || !sessionId) return () => {};
  const now = () => {
    try { const n = core.processesOf(sourceId, sessionId); return Number.isInteger(n) && n > 1 ? n : 0; } catch (_) { return 0; }
  };
  let said = 0;
  const say = (force) => {
    const n = now();
    if (!force && n === said) return;
    said = n;
    try { post({ type: MESSAGE, count: n }); } catch (_) { /* the page has gone */ }
  };
  if (now() > 1) say(true);
  const subs = [];
  try {
    if (core.sessionHistory && typeof core.sessionHistory.onDidChange === 'function') subs.push(core.sessionHistory.onDidChange(() => say(false)));
  } catch (_) { /* told once only */ }
  try {
    if (webview && typeof webview.onDidReceiveMessage === 'function') {
      subs.push(webview.onDidReceiveMessage((m) => { if (m && m.type === PAGE_READY) say(true); }));
    }
  } catch (_) { /* the page has gone */ }
  return () => { for (const s of subs.splice(0)) if (s && typeof s.dispose === 'function') { try { s.dispose(); } catch (_) { /* gone */ } } };
}

module.exports = { page, MESSAGE };
