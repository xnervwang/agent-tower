// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation opens and starts without waiting for the question about trusting the work plan hooks
 * (codex-work-plan.js beforeConversation). After the window has installed the plugin that question is a dialog, and a
 * conversation waiting on it shows a blank page while the session list gives up on it after a minute. What the trust
 * changes is which hooks a turn runs, and a trust given once a conversation is open reaches it from its next turn,
 * after Codex has read config.toml again (codex-config-reload.js). So the messages the window sends wait instead: for
 * the question to be answered, then for that reading, for at most RELOAD_MS.
 *
 * Only send() and sendNotice() wait. The window calls them by itself, as Implement with Codex sends its first message
 * right after the conversation starts. The other calls that start a turn (editing a message, Retry, a review) come
 * from clicks on the page, and the dialog keeps the page from being clicked until it is answered.
 *
 *   gateTurns(conv, before)    wraps conv.send and conv.sendNotice, where present, so that each awaits before() first,
 *                              going on whether it resolves or rejects; returns conv
 *   createTrustReload(reload, { ms })
 *                              { run, settled }: run() starts reload() and keeps its promise; settled() resolves once
 *                              the latest one has settled, or after ms
 */
const GATED = Object.freeze(['send', 'sendNotice']);
const RELOAD_MS = 10 * 1000;

function gateTurns(conv, before) {
  for (const name of GATED) {
    if (!conv || typeof conv[name] !== 'function') continue;
    const call = conv[name].bind(conv);
    conv[name] = async (...args) => {
      try { await before(); } catch (_) { /* a failed wait does not keep the message back */ }
      return call(...args);
    };
  }
  return conv;
}

function createTrustReload(reload, { ms = RELOAD_MS } = {}) {
  let latest = Promise.resolve();
  return {
    run() {
      latest = Promise.resolve().then(() => reload()).catch(() => null);
      return latest;
    },
    settled() {
      let timer = null;
      return Promise.race([latest, new Promise((r) => { timer = setTimeout(r, ms); })]).finally(() => clearTimeout(timer));
    },
  };
}

module.exports = { gateTurns, createTrustReload, GATED, RELOAD_MS };
