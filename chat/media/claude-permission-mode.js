// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line at the top of a Claude Code page's message box that says the conversation is in auto mode, as Claude Code's
 * panel shows it in a conversation with no message yet: "Auto mode is now the default" while the conversation is in
 * auto mode because nothing names another mode (the engine's autoMode().fromDefaultFallback), else "Auto mode is on",
 * then " · " and the mode's line in the mode menu. Learn more puts the longer description in its place, with a link to
 * the permission modes documentation, and Show less puts the line back. Closing it keeps it closed on this computer:
 * the default's line and the other line each once closed, and closing the default's closes the other too, as in the
 * panel. The page keeps that in its own storage, as the panel does, and tells the extension (told()), which keeps it
 * for this user in a file of its own and says so with every message (`closed`), as the page's storage may not last
 * (chat/src/host/claude-mode-line-kept.js). It does not show once the program says the user saw that auto mode is the
 * default (noticeSeen), nor in a page too small for it.
 *
 * Messages in: claudeAuto { auto, mode, closed? } (chat/src/host/claude-extras.js), which chat.js passes on with
 * onAuto(). The page loads it as window.ClaudePermissionMode; chat.js creates it for a Claude Code page only, and calls
 * refresh() when the mode changes or the conversation is drawn.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudePermissionMode = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const WORDS = Object.freeze({
    fromDefault: 'Auto mode is now the default',
    on: 'Auto mode is on',
    line: 'Runs what it judges lower-risk, blocks the rest, rarely asks',
    more: 'Auto mode lets Claude handle permission prompts automatically. Claude checks each tool call for risky actions and prompt injection before executing, runs the ones it assesses as lower-risk, and blocks the rest.',
    learnMore: 'Learn more',
    showLess: 'Show less',
    docs: 'Permission modes',
    close: 'Close',
  });
  const DOCS = 'https://code.claude.com/docs/en/permission-modes';
  /* Where a closed line is kept, by which line it was. */
  const KEYS = Object.freeze({ fromDefault: 'agentTower.claude.autoDefaultNoticeClosed', on: 'agentTower.claude.autoModeNoticeClosed' });
  /* A page this small has no room for the line, as the panel's. */
  const SMALL = '(max-width: 249px), (max-height: 399px)';

  /*
   * The line for the engine's autoMode() `auto` in permission mode `mode`, or null when none shows: { kind, title }, kind
   * 'fromDefault' or 'on'. `empty` says the conversation is drawn and has no row yet but requests waiting for their
   * answer, which the panel keeps out of its messages, `closed(kind)` whether that line was closed here, `small` that
   * the page is too small.
   */
  function lineOf({ auto, mode, empty, closed = () => false, small = false } = {}) {
    const a = auto && typeof auto === 'object' ? auto : null;
    if (!a || mode !== 'auto' || !empty || small || a.noticeSeen === true) return null;
    const kind = a.fromDefaultFallback === true ? 'fromDefault' : 'on';
    if (closed(kind)) return null;
    return { kind, title: WORDS[kind] };
  }
  /* The words of the line, short or with Learn more's description. */
  const textOf = (line, more) => `${line.title} · ${more ? WORDS.more : WORDS.line}`;

  /*
   * The line on a page. `deps`: { el, icon, form, place(line) (puts the line where the page docks it; without it the
   * line goes at the top of `form`), mode(), empty(), openLink(href), store (localStorage, or null to keep nothing),
   * media(query) (matchMedia, or null), observe(fn) (calls fn when the conversation gains or loses its rows), focus()
   * (back to the message box once it is closed), told(kind) (tells the extension that line `kind` was closed) }.
   */
  function create(deps) {
    const store = deps.store || null;
    const closed = (kind) => { try { return !!store && store.getItem(KEYS[kind]) === 'true'; } catch (_) { return false; } };
    const keep = (kind) => { try { if (store) store.setItem(KEYS[kind], 'true'); } catch (_) { /* not kept */ } };
    let small = null;
    try { small = typeof deps.media === 'function' ? deps.media(SMALL) : null; } catch (_) { small = null; }
    let auto = null;
    let box = null, shown = '', more = false;
    /* The line shown, and the parts of its box kept while it stays: the panel keeps the one button that says Learn more
       or Show less, so that the focus stays on it once it is pressed. */
    let current = null, parts = null;
    const kinds = new Set();

    function paint() {
      let empty = false;
      try { empty = typeof deps.empty === 'function' && deps.empty() === true; } catch (_) { empty = false; }
      /* The figure on the box of a conversation with nothing in it yet comes and goes with the same emptiness
         (claude-perch.js paintBox). */
      const perch = typeof window !== 'undefined' ? window.ClaudePerch : null;
      if (perch && deps.form) perch.paintBox(deps.form, { on: empty, doc: deps.form.ownerDocument });
      const mode = typeof deps.mode === 'function' ? String(deps.mode() || '') : '';
      const line = lineOf({ auto, mode, empty, closed: (k) => kinds.has(k) || closed(k), small: !!(small && small.matches) });
      if (!line) { if (box) { box.remove(); box = null; } shown = ''; more = false; current = null; parts = null; return; }
      if (box && shown === `${line.kind}:${more}`) return;
      shown = `${line.kind}:${more}`;
      current = line;
      const b = box || deps.el('div', 'cl-mode-line');
      b.setAttribute('role', 'group');
      b.setAttribute('aria-label', line.title);
      b.dataset.kind = line.kind;
      if (!box) {
        /* The parts that stay while the line does: the words' place, Learn more with the place of the link after it,
           and the ×. */
        const words = deps.el('span', 'cl-mode-line-words');
        const toggle = deps.el('button', 'cl-mode-line-more');
        toggle.type = 'button';
        toggle.addEventListener('click', () => { more = !more; paint(); });
        /* Learn more after the words, and with the description the link under them. */
        const actions = deps.el('span', 'cl-mode-line-actions');
        actions.append(toggle);
        const text = deps.el('span', 'cl-mode-line-text');
        text.append(words, actions);
        const x = deps.el('button', 'cl-mode-line-close');
        x.type = 'button';
        x.title = WORDS.close;
        x.setAttribute('aria-label', WORDS.close);
        x.append(deps.icon('close'));
        x.addEventListener('click', () => {
          const kind = current ? current.kind : 'on';
          /* Closing the default's line closes the other one too. */
          for (const k of kind === 'fromDefault' ? ['fromDefault', 'on'] : ['on']) { kinds.add(k); keep(k); }
          if (typeof deps.told === 'function') { try { deps.told(kind); } catch (_) { /* kept on the page alone */ } }
          paint();
          if (typeof deps.focus === 'function') deps.focus();
        });
        b.replaceChildren(deps.icon('info'), text, x);
        parts = { words, actions, toggle, link: null };
      }
      /* The words as the panel lays them out: the title, a dot drawn between the two halves (the typed one is there for
         copying, not shown), then the mode's line or the longer description. Their text reads as textOf() gives it. */
      const typed = deps.el('span', 'cl-mode-line-dot-typed', '· ');
      typed.setAttribute('aria-hidden', 'true');
      parts.words.replaceChildren(deps.el('span', 'cl-mode-line-head', line.title), deps.el('span', 'cl-mode-line-dot', ' '), typed,
        deps.el('span', 'cl-mode-line-clause', more ? WORDS.more : WORDS.line));
      /* Learn more and Show less are the same button, its words and aria-expanded changed. */
      parts.toggle.textContent = more ? WORDS.showLess : WORDS.learnMore;
      parts.toggle.setAttribute('aria-expanded', more ? 'true' : 'false');
      if (more && !parts.link) {
        const link = deps.el('a', 'cl-mode-line-link', WORDS.docs);
        link.href = '#';
        link.addEventListener('click', (e) => { e.preventDefault(); if (typeof deps.openLink === 'function') deps.openLink(DOCS); });
        parts.actions.append(link);
        parts.link = link;
      } else if (!more && parts.link) {
        parts.link.remove();
        parts.link = null;
      }
      if (!box) {
        box = b;
        /* Where the page docks it (deps.place), else at the top of the message box. */
        if (typeof deps.place === 'function') deps.place(b);
        else if (deps.form && typeof deps.form.prepend === 'function') deps.form.prepend(b);
      }
    }

    if (small && typeof small.addEventListener === 'function') small.addEventListener('change', () => paint());
    if (typeof deps.observe === 'function') deps.observe(() => paint());
    return {
      onAuto(m) {
        auto = m && m.auto && typeof m.auto === 'object' ? m.auto : null;
        /* The lines the extension says were closed on this computer stay closed here. */
        if (m && Array.isArray(m.closed)) for (const k of m.closed) if (Object.prototype.hasOwnProperty.call(KEYS, k)) kinds.add(k);
        paint();
      },
      refresh: () => paint(),
      line: () => (box ? { kind: box.dataset.kind, more } : null),
    };
  }

  return { lineOf, textOf, create, WORDS, KEYS, DOCS, SMALL };
}));
