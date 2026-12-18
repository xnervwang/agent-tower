// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Undo on the card of a Codex turn's edits, as Codex's own panel has it (chat/src/host/codex-undo.js does it):
 * once the turn has ended, the card's head has Undo before View changes. Pressing it takes back the files that turn
 * changed at once, with no question, says "Changes reverted" in a toast at the top of the page and turns into Reapply,
 * which can be pressed at once, applies them again and says "Changes reapplied". The button is greyed while the host
 * has not said it can be pressed (rewindCheck: the folder is not in a git repository, a file lies outside it, the
 * changes are too large; the engine answers the same whether or not a turn runs, as Codex's card waits on none) and
 * while one press is under way, with a spinner in place of its icon. A refusal is shown as the panel's dialog: its
 * title, the line under it, the files in each group (its heading in the group's colour, each file opening it, its link
 * mark on hover) and Close, the focus kept in it until it closes and Esc closing it wherever the focus is, as the
 * panel's dialog; any other failure as the panel's red toast "Failed to revert changes", whose time is held
 * while the pointer is on it. Toasts stay TOAST_MS.
 *
 * Logic and drawing for chat/media/codex-composer.js, which makes it with its own deps (api, el, icon) and
 * passes the card entries of chat.js's createChanges on; the tests require the logic. Loaded as window.CodexUndo before
 * codex-composer.js.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? () => require('./codex-chrome.js') : () => root.CodexChrome);
  if (node) module.exports = api;
  else root.CodexUndo = api;
}(typeof self !== 'undefined' ? self : this, (chromeOf) => {
  /* The keys and the focus of the refusal's dialog while it is open (codex-chrome.js holdDialog, which the page loads
     after this file). Returns the function that lets them go. */
  const holdDialog = (...a) => { const CH = chromeOf(); return CH && typeof CH.holdDialog === 'function' ? CH.holdDialog(...a) : () => {}; };
  /* Codex's panel's words. */
  const WORDS = Object.freeze({
    undo: 'Undo', reapply: 'Reapply', close: 'Close',
    done: Object.freeze({ undo: 'Changes reverted', reapply: 'Changes reapplied' }),
  });
  /* How long a toast stays, as Codex's panel keeps one: the green one for that time, the red one for that time of the
     pointer off it. */
  const TOAST_MS = 5000;
  /* The groups of a refusal's files, as the host names them, each drawn in its colour. */
  const KINDS = Object.freeze(['applied', 'skipped', 'conflicts']);
  /* Why a button is greyed, for its tooltip. */
  const WHY = Object.freeze({
    notGitRepo: 'Undo requires a Git repository', outsideRepo: 'Some of the files this turn changed are outside the Git repository',
    tooLarge: 'These changes are too large to undo', running: 'Wait for the turn to end', unknownChange: 'Codex reported a change that cannot be undone',
  });

  /* What a card's button shows: `on` whether the host does this at all, `ended` whether the turn is over, `s` the
     card's state ({ action, check, pending }). */
  function buttonOf(on, ended, s) {
    if (!on || !ended || !s) return { shown: false };
    const action = s.action === 'reapply' ? 'reapply' : 'undo';
    const ok = !!(s.check && s.check.action === action && s.check.ok);
    const why = s.check && s.check.action === action && !s.check.ok ? (WHY[s.check.why] || s.check.why || '') : '';
    return { shown: true, action, label: WORDS[action], icon: s.pending ? 'loading' : action === 'undo' ? 'discard' : 'sync',
      spin: !!s.pending, disabled: !ok || !!s.pending, title: s.pending ? '' : why };
  }

  /* The dialog of a refusal, as the host sends it: { title, detail, lists }, null for one without a title. */
  function dialogOf(m) {
    const title = m && typeof m.title === 'string' ? m.title.trim() : '';
    if (!title) return null;
    const lists = (m && Array.isArray(m.lists) ? m.lists : []).filter((l) => l && typeof l.heading === 'string' && Array.isArray(l.paths))
      .map((l) => ({ kind: KINDS.includes(l.kind) ? l.kind : '', heading: l.heading, paths: l.paths.filter((p) => p && typeof p.path === 'string' && p.path).slice(0, 200) }));
    return { title, detail: typeof m.detail === 'string' ? m.detail : '', lists };
  }

  function create(deps) {
    const { api, el, icon } = deps;
    const timer = deps.setTimeout || ((fn, ms) => setTimeout(fn, ms));
    const untimer = deps.clearTimeout || ((h) => clearTimeout(h));
    const now = deps.now || (() => Date.now());
    /* A toast at the top of the page, as Codex's panel shows one: a green tick for what was done, a red mark for what
       failed, and its close button; one at a time. The red one's time is held while the pointer is on it and goes on
       from there once it leaves, as Codex's panel keeps an error's; the green one goes after its time all the same. */
    let shown = null;
    function note(text, failed) {
      if (shown) shown.remove();
      const t = el('div', `cx-undo-toast${failed ? ' failed' : ''}`);
      t.setAttribute('role', 'status');
      const mark = el('span', 'cx-undo-toast-mark');
      mark.append(icon(failed ? 'error' : 'pass'));
      const x = el('button', 'cx-icon-btn');
      x.type = 'button';
      x.title = 'Close';
      x.setAttribute('aria-label', 'Close');
      x.append(icon('close'));
      x.addEventListener('click', () => { t.remove(); if (shown === t) shown = null; });
      t.append(mark, el('span', 'cx-undo-toast-text', text), x);
      document.body.append(t);
      shown = t;
      const gone = () => { t.remove(); if (shown === t) shown = null; };
      let left = TOAST_MS;
      let from = now();
      let handle = timer(gone, left);
      if (!failed) return;
      t.addEventListener('mouseenter', () => { if (shown !== t || handle === null) return; untimer(handle); handle = null; left = Math.max(0, left - (now() - from)); });
      t.addEventListener('mouseleave', () => { if (shown !== t || handle !== null) return; from = now(); handle = timer(gone, left); });
    }
    let on = false;
    /* By turn: { action, check, pending, asked }. */
    const states = new Map();
    const cards = new Set();
    const ended = new Set();
    const stateOf = (turn) => { if (!states.has(turn)) states.set(turn, { action: 'undo', check: null, pending: false, asked: '' }); return states.get(turn); };

    function ask(turn) {
      const s = stateOf(turn);
      if (s.asked === s.action) return;
      s.asked = s.action;
      api.postMessage({ type: 'codexUndoCheck', turnId: turn, action: s.action });
    }
    function paint(entry) {
      const b = entry.undoBtn;
      if (!b) return;
      const turn = entry.undoTurn;
      b.dataset.turn = turn || '';
      b.dataset.on = on ? '1' : '0';
      b.dataset.ended = turn && ended.has(turn) ? '1' : '0';
      const shown = buttonOf(on, !!turn && ended.has(turn), turn ? stateOf(turn) : null);
      b.hidden = !shown.shown;
      if (!shown.shown) return;
      if (b.dataset.action !== shown.action || b.dataset.spin !== String(shown.spin)) {
        const i = icon(shown.icon);
        if (shown.spin) i.classList.add('codicon-modifier-spin');
        b.replaceChildren(document.createTextNode(shown.label), i);
        b.dataset.action = shown.action;
        b.dataset.spin = String(shown.spin);
      }
      b.disabled = shown.disabled;
      b.title = shown.title;
      if (!shown.disabled || shown.spin) return;
      if (turn) ask(turn);
    }
    /* A card is painted whether or not it is in the page yet: chat.js may make it and end its turn before it puts it
       there. */
    const paintTurn = (turn) => { for (const e of cards) if (e.undoTurn === turn) paint(e); };
    const paintAll = () => { for (const e of cards) paint(e); };

    let dialog = null;
    let release = null;
    function closeDialog() {
      if (release) release();
      release = null;
      if (dialog) dialog.remove();
      dialog = null;
    }
    function openDialog(d) {
      closeDialog();
      const cover = el('div', 'cx-cover');
      const box = el('div', 'cx-dialog cx-undo-dialog');
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', d.title);
      const head = el('div', 'cx-dialog-head');
      const mark = el('span', 'cx-undo-mark');
      mark.append(icon('error'));
      const x = el('button', 'cx-icon-btn');
      x.type = 'button';
      x.title = 'Close dialog';
      x.setAttribute('aria-label', 'Close dialog');
      x.append(icon('close'));
      x.addEventListener('click', closeDialog);
      head.append(mark, x);
      box.append(head, el('div', 'cx-dialog-title cx-undo-title', d.title));
      if (d.detail) box.append(el('div', 'cx-undo-detail', d.detail));
      if (d.lists.length) {
        const groups = el('div', 'cx-undo-groups');
        for (const l of d.lists) {
          const g = el('div', 'cx-undo-group');
          g.append(el('div', `cx-undo-heading${l.kind ? ` cx-undo-${l.kind}` : ''}`, l.heading));
          const ul = el('ul', 'cx-undo-paths');
          for (const p of l.paths) {
            const li = el('li');
            /* The file's name, then the link mark the pointer or the keys' focus on it shows, as Codex's rows. */
            const open = el('button', 'cx-undo-path');
            open.append(el('span', 'cx-undo-path-name', p.label || p.path), icon('link-external'));
            open.type = 'button';
            open.title = p.path;
            open.addEventListener('click', () => api.postMessage({ type: 'openFile', path: p.path, line: 0, col: 0 }));
            li.append(open);
            ul.append(li);
          }
          g.append(ul);
          groups.append(g);
        }
        box.append(groups);
      }
      const foot = el('div', 'cx-dialog-foot');
      const close = el('button', 'cx-undo-close', WORDS.close);
      close.type = 'button';
      close.addEventListener('click', closeDialog);
      foot.append(close);
      box.append(foot);
      cover.append(box);
      cover.addEventListener('click', (e) => { if (e.target === cover) closeDialog(); });
      document.body.append(cover);
      dialog = cover;
      close.focus();
      release = holdDialog(document, box, { dismiss: closeDialog });
    }

    return {
      /* A card of a turn's edits that chat.js has made: its Undo goes before View changes. */
      mount(entry) {
        if (!entry || !entry.viewBtn || entry.undoBtn) return;
        const b = el('button', 'changes-undo');
        b.type = 'button';
        b.hidden = true;
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          const turn = entry.undoTurn;
          if (!turn || b.disabled) return;
          const s = stateOf(turn);
          if (s.pending) return;
          s.pending = true;
          paintTurn(turn);
          api.postMessage({ type: 'codexUndo', turnId: turn, action: s.action });
        });
        entry.viewBtn.before(b);
        entry.undoBtn = b;
        cards.add(entry);
      },
      /* The card shows `item`; `isEnded` whether its turn is over, when the caller knows it. */
      fill(entry, item, isEnded) {
        if (!entry || !entry.undoBtn) return;
        entry.undoTurn = item && typeof item.turn === 'string' ? item.turn : '';
        if (entry.undoTurn && isEnded) ended.add(entry.undoTurn);
        paint(entry);
      },
      ended(turn) { if (typeof turn === 'string' && turn) { ended.add(turn); paintTurn(turn); } },
      /* The turns that have ended, as chat.js keeps them: the cards of those it had not heard of are painted. */
      turns(all) { for (const t of all || []) if (typeof t === 'string' && t && !ended.has(t)) { ended.add(t); paintTurn(t); } },
      onMessage(m) {
        if (!m) return false;
        if (m.type === 'codexUndoOn') { on = m.on === true; paintAll(); return true; }
        const turn = typeof m.turnId === 'string' ? m.turnId : '';
        if (m.type === 'codexUndoState') {
          if (!turn) return true;
          stateOf(turn).check = { action: m.action === 'reapply' ? 'reapply' : 'undo', ok: m.ok === true, why: typeof m.why === 'string' ? m.why : '' };
          paintTurn(turn);
          return true;
        }
        if (m.type === 'codexUndoDone') {
          if (!turn) return true;
          const s = stateOf(turn);
          s.pending = false;
          const action = m.action === 'reapply' ? 'reapply' : 'undo';
          if (m.ok === true) {
            /* The other way can be pressed at once, as on Codex's card, which waits on no check for it. */
            s.action = action === 'undo' ? 'reapply' : 'undo';
            s.check = { action: s.action, ok: true, why: '' };
            s.asked = s.action;
            note(WORDS.done[action]);
          } else {
            const d = dialogOf(m);
            if (d) openDialog(d); else note(typeof m.toast === 'string' && m.toast ? m.toast : action === 'undo' ? 'Failed to revert changes' : 'Failed to reapply changes', true);
            s.check = null;
            s.asked = '';
          }
          paintTurn(turn);
          return true;
        }
        return false;
      },
    };
  }

  return { WORDS, WHY, TOAST_MS, KINDS, buttonOf, dialogOf, create };
}));
