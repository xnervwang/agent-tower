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
 * While such a message waits for the question's dialog, the user may be looking at another window or program, and the
 * conversation's page would show nothing of it. Its page says what it waits for instead, over its message box
 * (chat/media/codex-composer.js), for as long as the dialog waits for its answer: not while nothing waits on a dialog,
 * and not while only the reading of config.toml is waited for. A message from the page's own box goes through send()
 * too, and the page shows a Codex conversation's message only once Codex has it, after its first: while it waits it
 * is in nothing but that line. Before the dialog there may be a pass to wait for, the window's first, which after an
 * update installs the new plugin and lists its hooks (codex-work-plan.js checking()); for as long as it runs the page
 * says that it waits for the plugin to be set up, the line going straight to the dialog's question once it asks.
 *
 *   gateTurns(conv, before, wait)
 *                              wraps conv.send and conv.sendNotice, where present, so that each awaits before() first,
 *                              going on whether it resolves or rejects; returns conv. `wait`, optional, is a trust wait
 *                              (below) told while each call waits
 *   createTrustReload(reload, { ms })
 *                              { run, settled }: run() starts reload() and keeps its promise; settled() resolves once
 *                              the latest one has settled, or after ms
 *   createTrustWait()          what the pages say while messages wait:
 *     from(plan)               takes the dialog's question from plan.asking() and plan.onDidChangeAsking, and whether a
 *                              pass is still to list the hooks from plan.checking() and plan.onDidChangeChecking
 *                              (codex-work-plan.js); returns a disposable
 *     hold(conv)               a message to conv waits from now; returns the function that ends that wait
 *     line(conv)               the question while a message to conv waits and the dialog waits for its answer, else ''
 *     state(conv)              what the page of conv is told: { question } as line(conv), and `checking` true while a
 *                              message to conv waits, no dialog asks and a pass is still to list the hooks
 *     page(conv, { post, webview })
 *                              posts WAIT_MESSAGE { question, checking? } to a page of conv each time state(conv)
 *                              changes, at once when it says anything, and again once the page says it has loaded
 *                              ('codexReady' from webview); returns the function that stops. The end of checking() is
 *                              told a turn of the event loop later, so that a pass that ends by asking goes from its
 *                              line straight to the question
 */
const GATED = Object.freeze(['send', 'sendNotice']);
const RELOAD_MS = 10 * 1000;
/* What a Codex page hears while its message waits for the trust dialog: the dialog's question, or '' once it need not
   say anything. */
const WAIT_MESSAGE = 'codexTrustWait';
/* The page's word that it has loaded (chat/media/codex-composer.js). */
const PAGE_READY = 'codexReady';
const MAX_QUESTION = 300;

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
  const question = () => {
    let q = '';
    try { q = plan ? plan.asking() : ''; } catch (_) { q = ''; }
    return typeof q === 'string' ? q.slice(0, MAX_QUESTION) : '';
  };
  const checking = () => { try { return !!plan && typeof plan.checking === 'function' && plan.checking() === true; } catch (_) { return false; } };
  const line = (conv) => ((held.get(conv) || 0) > 0 ? question() : '');
  const state = (conv) => {
    if (!((held.get(conv) || 0) > 0)) return { question: '' };
    const q = question();
    return q || !checking() ? { question: q } : { question: '', checking: true };
  };
  const paint = () => { for (const p of [...pages]) p.paint(); };
  const paintSoon = () => { setImmediate(paint); };
  const on = (source, name, fn) => { try { return source && typeof source[name] === 'function' ? source[name](fn) : null; } catch (_) { return null; } };
  return {
    from(source) {
      plan = source || null;
      const subs = [on(source, 'onDidChangeAsking', paint), on(source, 'onDidChangeChecking', (v) => (v === true ? paint() : paintSoon()))];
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
    line,
    state,
    page(conv, { post, webview } = {}) {
      const keyOf = (st) => (st.checking ? '\u0000checking' : st.question);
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
