// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The list of your messages to go back to before ("Rewind to before…"), as the Claude Code panel's new look draws it
 * for /rewind and for Esc pressed twice in the empty box: your messages (typedMessages()), newest first, each on up to
 * two lines with how long ago it was sent (agoText()); the latest is the current one, the arrows move the current one,
 * Enter or a click picks it, and picking one goes back to before it.
 *
 * Any page can use it. draw() fills a dialog's content with the list and is what a Claude Code page's own dialog
 * (claude-extras.js) draws; create() is the whole dialog, in the look of a Claude Code page's dialogs (the cl-cover and
 * cl-dialog-box classes of claude-extras.css, the cl-rewind ones for the list), for a page without that part: chat.js
 * makes one for an OpenCode page. The page loads it as window.RewindList, before claude-extras.js, which takes it as
 * it starts, and after claude-signs.js, whose cross the dialog's close button draws.
 *
 * When the page's view begins after the conversation's start (its log offers Show older messages), the list ends with
 * Show older messages too, as the panel's does: it reads your messages before the view's from the host a page at a
 * time, without changing the view, and adds them under the others; picking one of them goes back to before it as
 * picking any other does.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory();
  if (node) module.exports = api;
  else root.RewindList = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const TITLE = 'Rewind to before\u2026';
  const EMPTY = 'No messages to rewind to yet';

  /* The messages the list holds, the last of which a Claude Code page's Edit prompt and retry takes ({ id, text, at,
     wakeup, origin, sender, sending, hidden }, chat.js), as the Claude Code panel picks them: messages typed into the
     conversation that have words, including those a supervisor or Agent Tower passed on, whose records the panel takes
     for typed ones; not a scheduled prompt, what another conversation or a subagent sent (its report and a task's end
     notice among them), a message not sent yet or one taken back. */
  const NOT_TYPED = new Set(['peer', 'subagent-message', 'subagent-report', 'task-notification']);
  function typedMessages(list) {
    return (Array.isArray(list) ? list : []).filter((m) => m && m.wakeup !== true && !NOT_TYPED.has(m.origin) && m.sender !== 'subagent'
      && m.sending !== true && m.hidden !== true && String(m.text || '').trim());
  }

  /* How long ago, as the panel's list says it: just now, 30m ago, 2h ago, 3d ago. */
  function agoText(ms) {
    const m = Math.floor(Math.max(0, Number(ms) || 0) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    return h < 24 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`;
  }

  /* Show older messages as the panel's list words it, before and while it reads, and the line under it once it has
     read: none were there, or the read failed. */
  const OLDER = 'Show older messages';
  const LOADING = 'Loading older messages\u2026';
  const NO_OLDER = 'No older messages to rewind to';
  const OLDER_FAILED = 'Couldn\u2019t load older messages. Try again.';
  /* How many lists have been drawn, which numbers each one, so that a box drawn again takes its keys for the last. */
  let draws = 0;

  /*
   * Fills `content`, the content of dialog box `box`, with the list of `list` (typedMessages(), oldest first), or says
   * there is nothing to go back to. `el(tag, cls, text)` makes its parts; `time` is the host's time, which each
   * message's `at` is told against; `ids` starts each row's id; `pick(id)` takes the message picked. The focus stays
   * on the box, as the panel's new look keeps it there: the latest message is the current one, on the list's hover
   * fill, the arrows pressed on the box move the current one and Enter picks it, and the pointer makes the row under it
   * current. With the focus on a row, which a click gives it, the arrows move the focus from row to row.
   *
   * With `older` ({ read(from) }), your messages before the view's are there to read, and Show older messages follows
   * the list, as the panel has it: pressed, it says Loading older messages… and reads a page at a time (`read`
   * resolves to { prompts, from }, `prompts` the messages of a page as `list` has them, `from` what the next read
   * goes on from, null at the conversation's start; `from` null for the first page) until a page has one of them or
   * none are left, then adds them under the others. The current row moves to the first of them unless it moved while they were
   * read; once none are left the button goes, saying "No older messages to rewind to" when this read found none, and a
   * read that fails says "Couldn't load older messages. Try again." and leaves the button to try again. The arrows
   * pressed on the button move the current row as on the box.
   *
   * Returns the list drawn ({ current() }, the message of the current row, null with none). Drawn again in the same
   * box with it as `previous`, as the panel's list follows the conversation's messages, the list is the one of `list`
   * alone, its read of the older messages begun again, and the current row is the same message (the same words sent
   * at the same time), or the oldest left when that one is no longer listed; the focus that was inside the list goes
   * to the box, and the keys the box takes go to the list drawn last.
   */
  function draw({ el, content, box, list, time, ids, pick, older = null, previous = null }) {
    const doc = content.ownerDocument || document;
    const token = String(++draws);
    box.dataset.rewindDraw = token;
    const kept = previous && typeof previous.current === 'function' ? previous.current() : null;
    const focused = !!previous && content.contains(doc.activeElement);
    const read = older && typeof older.read === 'function' ? older.read : null;
    if (!list.length && !read) {
      content.replaceChildren(el('p', 'cl-dialog-message', EMPTY));
      if (focused) box.focus();
      return { current: () => null };
    }
    const ul = el('div', 'cl-rewind-list');
    ul.setAttribute('role', 'listbox');
    ul.setAttribute('aria-label', 'Messages');
    const rows = [];
    /* The message of each row. */
    const msgs = [];
    const listed = new Set();
    let now = 0;
    const mark = (i) => {
      if (!rows.length) return;
      now = Math.max(0, Math.min(rows.length - 1, i));
      rows.forEach((r, j) => r.classList.toggle('cl-current', j === now));
      ul.setAttribute('aria-activedescendant', rows[now].id);
      if (typeof rows[now].scrollIntoView === 'function') rows[now].scrollIntoView({ block: 'nearest' });
    };
    /* Rows for `these`, newest first, after those listed already. */
    const add = (these) => {
      for (const m of these) {
        if (listed.has(m.id)) continue;
        listed.add(m.id);
        const row = el('button', 'cl-rewind-row');
        row.type = 'button';
        row.addEventListener('click', () => pick(m.id));
        row.setAttribute('role', 'option');
        row.dataset.itemId = m.id;
        row.append(el('span', 'cl-rewind-text', String(m.text || '').trim()), el('span', 'cl-rewind-ago', agoText(time - Number(m.at || 0))));
        const j = rows.length;
        row.id = `${ids}-${j}`;
        row.addEventListener('mousemove', () => { if (now !== j) mark(j); });
        rows.push(row);
        msgs.push(m);
        ul.append(row);
      }
    };
    ul.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const i = rows.indexOf(doc.activeElement);
      const next = rows[Math.max(0, Math.min(rows.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
      if (next) next.focus();
    });
    add(list.slice().reverse());
    const empty = el('p', 'cl-dialog-message', EMPTY);
    const parts = [rows.length ? ul : empty];

    let btn = null;
    if (read) {
      const wrap = el('div', 'cl-rewind-older');
      btn = el('button', 'earlier-btn cl-rewind-older-btn', OLDER);
      btn.type = 'button';
      const note = el('p', 'cl-rewind-note');
      note.setAttribute('role', 'status');
      note.hidden = true;
      wrap.append(btn, note);
      parts.push(wrap);
      /* What the next read goes on from: undefined before the first, null once none are left. */
      let from;
      let busy = false;
      const say = (text) => { note.textContent = text; note.hidden = !text; };
      const open = () => !!doc.body && doc.body.contains(box) && content.contains(wrap);
      btn.addEventListener('click', async () => {
        if (busy) return;
        busy = true;
        btn.textContent = LOADING;
        btn.setAttribute('aria-disabled', 'true');
        say('');
        const was = now;
        const had = rows.length;
        let at = from === undefined ? null : from;
        let got = [];
        let failed = false;
        try {
          do {
            const r = (await read(at)) || {};
            at = r.from || null;
            got = typedMessages(r.prompts).filter((m) => !listed.has(m.id));
            from = at;
          } while (!got.length && at && open());
        } catch (_) { failed = true; }
        busy = false;
        if (!open()) return;
        btn.textContent = OLDER;
        btn.removeAttribute('aria-disabled');
        if (failed) { say(OLDER_FAILED); return; }
        if (got.length) {
          add(got.slice().reverse());
          if (!had) content.replaceChildren(ul, wrap);
          if (now === was) mark(had);
        } else say(NO_OLDER);
        if (from === null) {
          const lost = doc.activeElement === btn;
          btn.remove();
          if (lost) box.focus();
        }
      });
    }

    content.replaceChildren(...parts);
    if (kept) {
      const again = msgs.findIndex((m) => String(m.text || '') === String(kept.text || '') && Number(m.at || 0) === Number(kept.at || 0));
      mark(again >= 0 ? again : rows.length - 1);
    } else mark(0);
    if (focused) box.focus();
    box.addEventListener('keydown', (e) => {
      if (box.dataset.rewindDraw !== token || !rows.length || !box.contains(ul)) return;
      const arrow = e.key === 'ArrowDown' || e.key === 'ArrowUp';
      if (e.target !== box && !(arrow && btn && e.target === btn)) return;
      if (arrow) { e.preventDefault(); mark(now + (e.key === 'ArrowDown' ? 1 : -1)); }
      else if (e.key === 'Enter') { e.preventDefault(); rows[now].click(); }
    });
    return { current: () => (rows.length ? { id: msgs[now].id, text: msgs[now].text, at: msgs[now].at } : null) };
  }

  /* The cross a Claude Code page's dialog draws (claude-signs.js), loaded on every page. */
  const signs = () => (typeof module === 'object' && module.exports ? require('./claude-signs.js')
    : typeof self !== 'undefined' && self.ClaudeSigns ? self.ClaudeSigns : null);

  /*
   * The dialog. deps: el(tag, cls, text); userMessages() the page's messages of yours ({ id, text, at, wakeup, origin,
   * sender, sending, hidden }, oldest first), read each time it opens; now() the host's time; rewindTo(id) goes back to
   * before message `id`; input, the message box, focused again when the dialog closes; before(), run as it opens, to
   * close the page's other boxes; hasOlder(), read as it opens, whether the page's view begins after the conversation's
   * start, and readOlder(from) the read of draw()'s `older` that then gives your messages before the view's. Esc, the
   * close button and a press outside the box close it; picking a message closes it and then goes back. refresh(), once
   * the page's view was drawn anew while it is open (its rows' ids moved), draws the list again from the messages as
   * they are then, the current row kept (draw()'s `previous`).
   */
  function create(deps) {
    const { el } = deps;
    let dialog = null;
    let seq = 0;
    const onKey = (e) => {
      if (!dialog || e.key !== 'Escape' || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      close();
    };
    function close() {
      if (!dialog) return;
      dialog.cover.remove();
      dialog = null;
      document.removeEventListener('keydown', onKey, true);
      if (deps.input && typeof deps.input.focus === 'function') deps.input.focus();
    }
    function open() {
      if (typeof deps.before === 'function') deps.before();
      close();
      const cover = el('div', 'cl-cover');
      const box = el('div', 'cl-dialog-box cl-rewind-box');
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', TITLE);
      box.tabIndex = -1;
      const head = el('div', 'cl-dialog-head');
      const x = el('button', 'cl-icon-btn');
      x.type = 'button';
      x.title = 'Close';
      x.setAttribute('aria-label', 'Close');
      const S = signs();
      x.append(S ? S.sign('close') : el('span', '', '\u00d7'));
      x.addEventListener('click', close);
      /* The same parts as the title bar of a Claude Code page's dialogs: a page's step and the title's slot, both
         empty here, around the title. */
      head.append(el('span', 'cl-dialog-step'), el('h2', 'cl-dialog-title', TITLE), el('span', 'cl-dialog-head-slot'), x);
      const content = el('div', 'cl-dialog-content');
      box.append(head, content);
      cover.append(box);
      cover.addEventListener('mousedown', (e) => { if (e.target === cover) close(); });
      document.addEventListener('keydown', onKey, true);
      document.body.append(cover);
      const d = { cover, box, content, seq: ++seq, drawn: null };
      dialog = d;
      box.focus();
      paint(d);
    }
    /* The list of dialog `d` from the page's messages as they are now, after the one drawn before. */
    function paint(d) {
      const list = typedMessages(typeof deps.userMessages === 'function' ? deps.userMessages() : []);
      const time = typeof deps.now === 'function' ? deps.now() : Date.now();
      d.drawn = draw({ el, content: d.content, box: d.box, list, time, ids: `cl-rewind-${d.seq}`, older: olderOf(deps), previous: d.drawn,
        pick: (id) => { close(); if (typeof deps.rewindTo === 'function') deps.rewindTo(id); } });
    }
    function refresh() {
      if (dialog) paint(dialog);
    }
    return { open, close, refresh, dialogOpen: () => !!dialog };
  }

  /* draw()'s `older` from a page's hasOlder() and readOlder(from), or null while the view begins at the conversation's
     start or the page cannot read before it. */
  function olderOf(deps) {
    return deps && typeof deps.readOlder === 'function' && typeof deps.hasOlder === 'function' && deps.hasOlder() === true
      ? { read: (from) => deps.readOlder(from) } : null;
  }

  return { typedMessages, agoText, draw, create, olderOf, TITLE, EMPTY, NOT_TYPED, OLDER, LOADING, NO_OLDER, OLDER_FAILED };
}));
