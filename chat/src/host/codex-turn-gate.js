// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A message the window sends to a Codex conversation starts a turn, which is the first point where the work plan
 * hooks would run (codex-work-plan.js beforeTurn). This file holds the message until that turn has what it needs.
 * Opening and starting a Codex conversation do not wait for the work plan, and nothing asks about its hooks then.
 * When the message comes, the window's first pass may still be running; after an update that pass installs the new
 * plugin and lists its hooks (codex-work-plan.js checking()). The message waits for the pass, so that its turn runs
 * the installed plugin. The window's Codex pages then ask, over their message boxes, to trust the hooks that need it
 * (codex-trust-ask.js), and the message is sent without waiting for the answer; Codex runs that turn without the
 * hooks it does not trust. A trust changes which hooks a
 * turn runs, and a trust given once a conversation is open takes effect from its next turn, after Codex has read
 * config.toml again (codex-config-reload.js): the next message waits for that reading, for at most RELOAD_MS.
 *
 * Only send() and sendNotice() wait. The window calls them by itself, as Implement with Codex sends its first message
 * right after the conversation starts, and a message from the page's own box goes through send() too. The other calls
 * that start a turn (editing a message, Retry, a review) come from clicks on the page, after its first message.
 *
 * While such a message waits for the pass, the page shows a Codex conversation's message only once Codex has it, after
 * its first. The page says the message waits for the plugin setup, over its message box (chat/media/codex-composer.js),
 * for as long as the pass runs, and not while only the reading of config.toml is pending.
 *
 *   gateTurns(conv, before, wait)
 *                              wraps conv.send and conv.sendNotice, where present, so that each awaits before() first,
 *                              going on whether it resolves or rejects; returns conv. `wait`, optional, is a trust wait
 *                              (below) told while each call waits
 *   createTrustReload(reload, { ms })
 *                              { run, settled }: run() starts reload() and keeps its promise; settled() resolves once
 *                              the latest one has settled, or after ms
 *   createTrustWait()          what the pages say while messages wait:
 *     from(plan)               follows plan.checking() and plan.onDidChangeChecking (codex-work-plan.js) for whether
 *                              a pass has yet to list the hooks; returns a disposable
 *     hold(conv)               a message to conv waits from now; returns the function that ends that wait
 *     state(conv)              what the page of conv is told: { checking }, true while a message to conv waits and a
 *                              pass has yet to list the hooks
 *     page(conv, { post, webview })
 *                              posts WAIT_MESSAGE { checking } to a page of conv each time state(conv) changes, at once
 *                              when it says anything, and again once the page says it has loaded ('codexReady' from
 *                              webview); returns the function that stops. The end of checking() is posted a turn of the
 *                              event loop later, so that a pass that ends by asking to trust the hooks has the page
 *                              go from its line straight to that ask
 */
const GATED = Object.freeze(['send', 'sendNotice']);
const RELOAD_MS = 10 * 1000;
/* Sent to a Codex page while its message waits for the window's first pass: { checking }, false once it need not
   say anything. */
const WAIT_MESSAGE = 'codexTrustWait';
/* The page's word that it has loaded (chat/media/codex-composer.js). */
const PAGE_READY = 'codexReady';

function gateTurns(conv, before, wait = null) {
  for (const name of GATED) {
    if (!conv || typeof conv[name] !== 'function') continue;
    const call = conv[name].bind(conv);
    conv[name] = async (...args) => {
      const done = wait && typeof wait.hold === 'function' ? wait.hold(conv) : null;
      try { await before(); } catch (_) { /* a failed wait does not keep the message back */ } finally { if (done) done(); }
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

function createTrustWait() {
  let plan = null;
  /* How many messages to each conversation wait. */
  const held = new WeakMap();
  const pages = new Set();
  const checking = () => { try { return !!plan && typeof plan.checking === 'function' && plan.checking() === true; } catch (_) { return false; } };
  const state = (conv) => ({ checking: (held.get(conv) || 0) > 0 && checking() });
  const paint = () => { for (const p of [...pages]) p.paint(); };
  const paintSoon = () => { setImmediate(paint); };
  const on = (source, name, fn) => { try { return source && typeof source[name] === 'function' ? source[name](fn) : null; } catch (_) { return null; } };
  return {
    from(source) {
      plan = source || null;
      const subs = [on(source, 'onDidChangeChecking', (v) => (v === true ? paint() : paintSoon()))];
      paint();
      return { dispose() { for (const sub of subs) if (sub && typeof sub.dispose === 'function') sub.dispose(); if (plan === source) { plan = null; paint(); } } };
    },
    hold(conv) {
      held.set(conv, (held.get(conv) || 0) + 1);
      paint();
      let ended = false;
      return () => {
        if (ended) return;
        ended = true;
        const n = (held.get(conv) || 1) - 1;
        if (n > 0) held.set(conv, n); else held.delete(conv);
        paint();
      };
    },
    state,
    page(conv, { post, webview } = {}) {
      const keyOf = (st) => (st.checking ? 'checking' : '');
      let said = '';
      const say = (st) => { said = keyOf(st); try { post({ type: WAIT_MESSAGE, ...st }); } catch (_) { /* the page has gone */ } };
      const p = { paint: () => { const st = state(conv); if (keyOf(st) !== said) say(st); } };
      pages.add(p);
      p.paint();
      let heard = null;
      try {
        heard = webview && typeof webview.onDidReceiveMessage === 'function'
          ? webview.onDidReceiveMessage((m) => { if (m && m.type === PAGE_READY && pages.has(p)) say(state(conv)); }) : null;
      } catch (_) { heard = null; }
      return () => { pages.delete(p); if (heard && typeof heard.dispose === 'function') heard.dispose(); };
    },
  };
}

module.exports = { gateTurns, createTrustReload, createTrustWait, GATED, RELOAD_MS, WAIT_MESSAGE };
