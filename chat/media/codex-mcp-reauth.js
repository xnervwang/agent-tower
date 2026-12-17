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
 * The prompts and every note of the page share one place at the top of the page (placeOf), as Codex's page shows all
 * of its toasts in one: chat.js gives it the page's notes (notify), each drawn by its level.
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
  /* How long a note stays, as Codex's page keeps each of its toasts: the pointer on the toasts holds them, all but a
     green one, which goes after this time all the same. */
  const NOTE_MS = 5000;
  /* As many toasts as Codex's page shows at once; the older ones wait, hidden, under them. */
  const VISIBLE = 3;
  /* The name of the toasts' place, which Alt+T puts the focus in, as Codex's page names its. */
  const REGION = 'Notifications alt+T';
  const LEVELS = Object.freeze(['info', 'success', 'warning', 'danger']);
  /* A note given no level takes the level Codex's page gives such words: red for what could not be done or is not
     allowed now, green for what was copied or saved, neutral for any other. */
  const RED = /^(?:could(?:n['’]t| not)|can(?:['’]t|not)|unable|failed)\b|\bis disabled\b/i;
  const GREEN = /^(?:copied|saved)\b|\bcopied!?$/i;
  const levelOf = (text, level) => {
    if (LEVELS.includes(level)) return level;
    const t = String(text || '').trim();
    return RED.test(t) ? 'danger' : GREEN.test(t) ? 'success' : 'info';
  };
  /* The notes Codex's page shows with no close button (its toast's hasCloseButton false), by their words; every other
     note has its x. */
  const BARE = Object.freeze(['Link copied!']);
  const closable = (text) => !BARE.includes(String(text || '').trim());

  /* The prompts a page shows: the servers waiting, less those its x closed. */
  const shownOf = (servers, closed) => (Array.isArray(servers) ? servers : []).filter((s) => typeof s === 'string' && s && !closed.has(s));

  /* The toasts' place of the page of deps.document: one for the page, made by the first part that asks for it. */
  const places = new WeakMap();
  function placeOf(deps) {
    const doc = deps.document || (typeof document !== 'undefined' ? document : null);
    if (places.has(doc)) return places.get(doc);
    const { el, icon } = deps;
    const later = deps.setTimeout || ((fn, ms) => setTimeout(fn, ms));
    const now = deps.now || (() => Date.now());
    let stack = null;
    /* The newest first; those after the first VISIBLE hidden until the ones over them go. */
    const layout = () => { if (stack) [...stack.children].forEach((t, i) => { t.hidden = i >= VISIBLE; }); };
    const ensure = () => {
      if (stack && stack.isConnected) return stack;
      stack = el('section', 'cx-toasts');
      stack.setAttribute('role', 'region');
      stack.setAttribute('aria-label', REGION);
      stack.setAttribute('aria-live', 'polite');
      stack.tabIndex = -1;
      follow(stack);
      doc.body.append(stack);
      return stack;
    };
    const add = (t) => { ensure().prepend(t); layout(); };
    const drop = (t) => { if (t.isConnected) t.remove(); layout(); };
    /* Alt+T puts the focus in the toasts, on the first of their buttons, as Codex's page's toasts take it. */
    if (doc && typeof doc.addEventListener === 'function') {
      doc.addEventListener('keydown', (e) => {
        if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
        if (e.code !== 'KeyT' && String(e.key).toLowerCase() !== 't') return;
        if (!stack || !stack.isConnected || !stack.children.length) return;
        e.preventDefault();
        (stack.querySelector('button') || stack).focus();
      });
    }
    const closeBtn = (onClick) => {
      const x = el('button', 'cx-icon-btn cx-toast-x');
      x.type = 'button';
      x.title = WORDS.close;
      x.setAttribute('aria-label', WORDS.close);
      x.append(icon('close'));
      x.addEventListener('click', onClick);
      return x;
    };
    /* A note's time runs only while the pointer is off the toasts, as Codex's toasts wait while one is pointed at, and
       goes on from where it stopped; a green one goes after NOTE_MS all the same. */
    let pointed = false;
    const notes = new Set();
    const run = (n) => {
      n.paused = false;
      n.start = now();
      const turn = ++n.turn;
      later(() => {
        if (n.turn !== turn) return;
        drop(n.t);
        notes.delete(n);
      }, n.left);
    };
    function follow(s) {
      if (typeof s.addEventListener !== 'function') return;
      s.addEventListener('mouseenter', () => {
        pointed = true;
        for (const n of notes) if (!n.paused && !n.held) { n.turn++; n.paused = true; n.left = Math.max(0, n.left - (now() - n.start)); }
      });
      s.addEventListener('mouseleave', () => { pointed = false; for (const n of [...notes]) if (n.paused) run(n); });
    }
    /* A note in the toasts' place, at its level: red with an alert's role, green with a tick, orange, or neutral. */
    function note(text, level) {
      const lv = levelOf(text, level);
      const t = el('div', `cx-toast ${lv}`);
      t.setAttribute('role', lv === 'danger' ? 'alert' : 'status');
      const mark = el('span', 'cx-toast-mark');
      mark.append(icon(lv === 'success' ? 'pass' : 'info'));
      const n = { t, left: NOTE_MS, turn: 0, paused: true, start: 0, held: lv === 'success' };
      t.append(mark, el('span', 'cx-toast-text', text));
      if (closable(text)) t.append(closeBtn(() => { drop(t); notes.delete(n); }));
      add(t);
      notes.add(n);
      if (!pointed || n.held) run(n);
    }
    const place = { add, drop, note, closeBtn };
    places.set(doc, place);
    return place;
  }

  /* A note of the page (chat.js showNote) in the toasts' place; `level` one of LEVELS, or else taken from its words. */
  function notify(deps, text, level) {
    if (typeof text !== 'string' || !text) return;
    placeOf(deps).note(text.slice(0, 400), level);
  }

  function create(deps) {
    const { api, el, icon } = deps;
    const doc = deps.document || (typeof document !== 'undefined' ? document : null);
    const place = placeOf(deps);
    const { closeBtn } = place;
    let servers = [];
    const closed = new Set();
    const busy = new Set();
    const prompts = new Map();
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
      for (const [name, p] of [...prompts]) if (!want.includes(name)) { place.drop(p.el); prompts.delete(name); }
      for (const name of want) {
        if (!prompts.has(name)) { const p = prompt(name); prompts.set(name, p); place.add(p.el); }
        paintGo(prompts.get(name), name);
      }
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
        } else if (m.type === 'codexMcpReauthNote' && typeof m.text === 'string' && m.text) place.note(m.text.slice(0, 400), 'danger');
        return true;
      },
      shown: () => shownOf(servers, closed),
      /* Another part of the page's note, red unless it is 'success' (codex-composer.js). */
      toast: (text, level) => { if (typeof text === 'string' && text) place.note(text.slice(0, 400), level === 'success' ? 'success' : 'danger'); },
    };
  }

  return { create, notify, placeOf, levelOf, closable, BARE, shownOf, WORDS, NOTE_MS, VISIBLE, REGION };
}));
