// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of the banner a Codex conversation's page shows over its message box while Codex's Windows sandbox is
 * not set up, as Codex's own page shows it (chat/media/codex-composer.js draws it): "Finish Windows setup to continue"
 * with Continue, then how the setup goes and how it ended. Only on Windows; elsewhere the engine says there is nothing
 * to show.
 *
 * The engine says what the page shows and what it keeps back (src/engines/codex/windows-sandbox.js: windowsSandbox,
 * onDidChangeWindowsSandbox) for the page's conversation, and runs the setup (windowsSandboxSetup), Try again
 * (windowsSandboxRetry) and the banner's × (windowsSandboxDismiss). What is kept back depends on the conversation's
 * mode too, so it is read again each time the conversation's options change.
 *
 * The page hears 'codexWinSandbox' { sandbox } (the engine's view, or null where there is no banner and nothing kept
 * back) each time it changes; it asks with 'codexWinSandboxSetup', 'codexWinSandboxRetry' and 'codexWinSandboxDismiss'.
 *
 * createCodexWinSandbox({ conversation, engine, post, log }) returns { ready(), onMessage(msg), dispose() }: ready() once
 * the page has loaded, onMessage() true for a message it took.
 */
const MESSAGES = Object.freeze({ codexWinSandboxSetup: 'windowsSandboxSetup', codexWinSandboxRetry: 'windowsSandboxRetry', codexWinSandboxDismiss: 'windowsSandboxDismiss' });
const KEYS = ['channel', 'show', 'requirement', 'readinessError', 'requirementsError', 'updateUnavailable', 'pending', 'phase', 'errorCode', 'retry', 'backup', 'success', 'block'];
const messageOf = (e) => String((e && e.message) || e || 'unknown error');

/* The engine's view as the page takes it, or null when it shows nothing and keeps nothing back. */
function forPage(v) {
  if (!v || typeof v !== 'object' || (!v.show && !v.block)) return null;
  const out = {};
  for (const k of KEYS) {
    const x = v[k];
    if (typeof x === 'boolean') out[k] = x;
    else if (typeof x === 'string') out[k] = x.slice(0, 300);
    else if (x === null) out[k] = null;
  }
  return out;
}

function createCodexWinSandbox({ conversation, engine, post, log = () => {} } = {}) {
  const sid = () => String((conversation && conversation.id) || '');
  const codex = () => { try { const e = engine(); return e && typeof e === 'object' ? e : null; } catch (_) { return null; } };
  const say = (msg) => { try { post(msg); } catch (_) { /* the page has gone */ } };
  let shown;
  let off = null;
  let offConv = null;
  let disposed = false;
  let seq = 0;

  function show(v) {
    if (disposed) return;
    const page = forPage(v);
    const key = JSON.stringify(page);
    if (key === shown) return;
    shown = key;
    say({ type: 'codexWinSandbox', sandbox: page });
  }
  /* `fresh`: the readiness is read again when it is not ready, as a page of Codex's reads it when it opens. */
  async function read(fresh = false) {
    const e = codex();
    if (disposed || !e || typeof e.windowsSandbox !== 'function') return;
    const mine = ++seq;
    let v = null;
    try { v = await e.windowsSandbox({ sessionId: sid(), ...(fresh ? { fresh: true } : {}) }); } catch (err) { log(`Windows sandbox of ${sid()}: ${messageOf(err)}`); return; }
    if (mine === seq) show(v);
  }
  function follow() {
    const e = codex();
    if (!off && e && typeof e.onDidChangeWindowsSandbox === 'function') {
      try { off = e.onDidChangeWindowsSandbox(() => read()); } catch (_) { off = null; }
    }
    if (!offConv && conversation && typeof conversation.on === 'function') {
      try {
        const o = conversation.on((ev) => { if (ev && ev.type === 'options') read(); });
        offConv = typeof o === 'function' ? o : o && typeof o.dispose === 'function' ? () => o.dispose() : null;
      } catch (_) { offConv = null; }
    }
  }
  async function act(method) {
    const e = codex();
    if (!e || typeof e[method] !== 'function') return;
    let v = null;
    try { v = await e[method]({ sessionId: sid() }); } catch (err) { log(`Windows sandbox ${method} of ${sid()}: ${messageOf(err)}`); }
    if (v) { seq++; show(v); }
  }

  return {
    ready() { follow(); shown = undefined; read(true); },
    onMessage(msg) {
      if (!msg || !Object.prototype.hasOwnProperty.call(MESSAGES, msg.type)) return false;
      act(MESSAGES[msg.type]);
      return true;
    },
    dispose() {
      disposed = true;
      if (off) { try { off.dispose(); } catch (_) { /* gone */ } off = null; }
      if (offConv) { try { offConv(); } catch (_) { /* gone */ } offConv = null; }
    },
  };
}

module.exports = { createCodexWinSandbox, forPage };
