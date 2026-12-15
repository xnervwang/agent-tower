// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's page: the prompt for each MCP server whose sign-in expired, as Codex's own page shows it, a
 * warning at the top of the page that stays until it is answered: "Reconnect MCP server “<name>”", under it
 * "Authentication expired. Reconnect to keep using this MCP server", its x in the top right corner, and Reconnect,
 * which signs in to the server again in the browser (chat/src/host/codex-mcp-reauth.js) and shows it is busy while that
 * starts. A server the x closed is not prompted for again on this page while Codex still lists it as waiting. Codex's
 * page's red notes (the sign-in could not start, or did not finish) show above the prompts for a while.
 *
 * codex-composer.js makes it (create(deps), deps { api, el, icon }) and hands it each 'codexMcpReauth*' message.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CodexMcpReauth = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const WORDS = Object.freeze({
    title: (name) => `Reconnect MCP server “${name}”`,
    body: 'Authentication expired. Reconnect to keep using this MCP server',
    reconnect: 'Reconnect', close: 'Close',
  });
  /* How long a red note stays, as Codex's page keeps one. */
  const NOTE_MS = 5000;

  /* The prompts a page shows: the servers waiting, less those its x closed. */
  const shownOf = (servers, closed) => (Array.isArray(servers) ? servers : []).filter((s) => typeof s === 'string' && s && !closed.has(s));

  function create(deps) {
    const { api, el, icon } = deps;
    const later = deps.setTimeout || ((fn, ms) => setTimeout(fn, ms));
    const doc = deps.document || (typeof document !== 'undefined' ? document : null);
    let servers = [];
    const closed = new Set();
    const busy = new Set();
    let stack = null;
    const prompts = new Map();
    const ensure = () => {
      if (stack && stack.isConnected) return stack;
      stack = el('div', 'cx-toasts');
      stack.setAttribute('aria-live', 'polite');
      follow(stack);
      doc.body.append(stack);
      return stack;
    };
    const closeBtn = (onClick) => {
      const x = el('button', 'cx-icon-btn cx-toast-x');
      x.type = 'button';
      x.title = WORDS.close;
      x.setAttribute('aria-label', WORDS.close);
      x.append(icon('close'));
      x.addEventListener('click', onClick);
      return x;
    };
    function prompt(name) {
      const t = el('div', 'cx-toast warning');
      t.setAttribute('role', 'status');
      t.dataset.server = name;
      const mark = el('span', 'cx-toast-mark');
      mark.append(icon('info'));
      const words = el('div', 'cx-toast-words');
      words.append(el('div', 'cx-toast-title', WORDS.title(name)), el('div', 'cx-toast-body', WORDS.body));
      const go = el('button', 'cx-toast-action');
      go.type = 'button';
      go.addEventListener('click', () => { if (!busy.has(name)) api.postMessage({ type: 'codexMcpReconnect', server: name }); });
      const foot = el('div', 'cx-toast-foot');
      foot.append(go);
      t.append(mark, words, closeBtn(() => { closed.add(name); paint(); }), foot);
      return { el: t, go };
    }
    function paintGo(p, name) {
      const b = busy.has(name);
      p.go.disabled = b;
      const spin = b ? icon('loading') : null;
      if (spin) spin.classList.add('codicon-modifier-spin');
      p.go.replaceChildren(...(spin ? [spin] : []), doc.createTextNode(WORDS.reconnect));
    }
    function paint() {
      const want = shownOf(servers, closed);
      for (const [name, p] of [...prompts]) if (!want.includes(name)) { p.el.remove(); prompts.delete(name); }
      for (const name of want) {
        if (!prompts.has(name)) { const p = prompt(name); prompts.set(name, p); ensure().prepend(p.el); }
        paintGo(prompts.get(name), name);
      }
    }
    /* A note's time runs only while the pointer is off the toasts, as Codex's toasts wait while one is pointed at, and
       goes on from where it stopped. */
    const now = deps.now || (() => Date.now());
    let pointed = false;
    const notes = new Set();
    const run = (n) => {
      n.paused = false;
      n.start = now();
      const turn = ++n.turn;
      later(() => {
        if (n.turn !== turn) return;
        if (n.t.isConnected) n.t.remove();
        notes.delete(n);
      }, n.left);
    };
    function follow(s) {
      if (typeof s.addEventListener !== 'function') return;
      s.addEventListener('mouseenter', () => {
        pointed = true;
        for (const n of notes) if (!n.paused) { n.turn++; n.paused = true; n.left = Math.max(0, n.left - (now() - n.start)); }
      });
      s.addEventListener('mouseleave', () => { pointed = false; for (const n of [...notes]) if (n.paused) run(n); });
    }
    /* A note in the toasts' place: red ('danger', as one about a reconnection that failed), or green ('success'). */
    function note(text, level = 'danger') {
      const ok = level === 'success';
      const t = el('div', `cx-toast ${ok ? 'success' : 'danger'}`);
      t.setAttribute('role', ok ? 'status' : 'alert');
      const mark = el('span', 'cx-toast-mark');
      mark.append(icon(ok ? 'pass' : 'info'));
      const n = { t, left: NOTE_MS, turn: 0, paused: true, start: 0 };
      t.append(mark, el('span', 'cx-toast-text', text), closeBtn(() => { t.remove(); notes.delete(n); }));
      ensure().prepend(t);
      notes.add(n);
      if (!pointed) run(n);
    }
    return {
      onMessage(m) {
        if (!m || typeof m.type !== 'string' || !/^codexMcpReauth/.test(m.type)) return false;
        if (m.type === 'codexMcpReauth') {
          servers = (Array.isArray(m.servers) ? m.servers : []).filter((s) => typeof s === 'string' && s).slice(0, 20);
          /* A server Codex no longer lists may be prompted for again once it is listed anew. */
          for (const s of [...closed]) if (!servers.includes(s)) closed.delete(s);
          for (const s of [...busy]) if (!servers.includes(s)) busy.delete(s);
          paint();
        } else if (m.type === 'codexMcpReauthBusy') {
          const name = typeof m.server === 'string' ? m.server : '';
          if (m.busy === true) busy.add(name); else busy.delete(name);
          paint();
        } else if (m.type === 'codexMcpReauthNote' && typeof m.text === 'string' && m.text) note(m.text.slice(0, 400));
        return true;
      },
      shown: () => shownOf(servers, closed),
      /* Another part of the page's note, shown as this part shows its own (codex-composer.js). */
      toast: (text, level) => { if (typeof text === 'string' && text) note(text.slice(0, 400), level); },
    };
  }

  return { create, shownOf, WORDS, NOTE_MS };
}));
