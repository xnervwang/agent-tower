// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The question a conversation made in a folder the window does not have open asks once its page is up, in the words and
 * keys of Claude Code's panel's question about a session made in another repository (the host's side is
 * src/ui/chat-panel.js postElsewhere): a dialog over the page titled "Different repository", the folder in a pill (its
 * last two names, the whole path on its hover), and Open folder, Continue here and Cancel, each with its number. 1, 2
 * and 3 pick one, Up and Down move between them, Enter picks the one moved to, Esc or a click beside the dialog picks
 * Cancel, and Tab stays in the dialog.
 *
 * The page loads this file as window.CreatedElsewhere before chat.js, which calls show({ folder, answer }) for the
 * host's 'elsewhere' { folder }; answer(choice) gets 'open', 'here' or 'cancel' once, and the dialog closes. words(folder)
 * is what it says, for the tests.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CreatedElsewhere = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const TITLE = 'Different repository';
  const OPTIONS = Object.freeze([
    Object.freeze({ key: '1', choice: 'open', label: 'Open folder', primary: true }),
    Object.freeze({ key: '2', choice: 'here', label: 'Continue here' }),
    Object.freeze({ key: '3', choice: 'cancel', label: 'Cancel' }),
  ]);
  /* A folder by its last two names, as Claude Code's panel names one. */
  function folderName(folder) {
    const parts = String(folder || '').split(/[\\/]+/).filter(Boolean);
    return parts.length ? parts.slice(-2).join('/') : String(folder || '');
  }
  function words(folder) {
    const pill = folderName(folder);
    return { title: TITLE, before: 'This session was created in ', pill, after: '. Open that folder first, or continue in the current workspace.',
      short: pill.length < 28, options: OPTIONS };
  }

  let shown = null;
  function close() {
    if (!shown) return;
    document.removeEventListener('keydown', shown.onKey, true);
    shown.cover.remove();
    shown = null;
  }
  function show({ folder, answer }) {
    close();
    const w = words(folder);
    const make = (tag, cls, text) => {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text) n.textContent = text;
      return n;
    };
    const cover = make('div', 'ce-cover');
    const box = make('div', 'ce-dialog');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-labelledby', 'ceTitle');
    box.tabIndex = -1;
    const title = make('h3', 'ce-title', w.title);
    title.id = 'ceTitle';
    const text = make('p', 'ce-text');
    const pill = make('code', 'ce-pill', w.pill);
    pill.title = String(folder || '');
    if (w.short) pill.dataset.short = '';
    text.append(document.createTextNode(w.before), pill, document.createTextNode(w.after));
    const list = make('div', 'ce-options');
    let picked = false;
    const pick = (choice) => {
      if (picked) return;
      picked = true;
      close();
      answer(choice);
    };
    const buttons = w.options.map((o) => {
      const b = make('button', `ce-option${o.primary ? ' primary' : ''}`);
      b.type = 'button';
      b.dataset.optionKey = o.key;
      b.append(make('span', 'ce-key', o.key), make('span', 'ce-label', o.label));
      b.addEventListener('click', () => pick(o.choice));
      b.addEventListener('focus', () => select(o.key, false));
      return b;
    });
    let at = '1';
    function select(key, focus) {
      at = key;
      for (const b of buttons) b.classList.toggle('selected', b.dataset.optionKey === key);
      if (focus) buttons.find((b) => b.dataset.optionKey === key).focus();
    }
    list.append(...buttons);
    box.append(title, text, list);
    box.addEventListener('click', (e) => e.stopPropagation());
    cover.addEventListener('click', () => pick('cancel'));
    cover.append(box);
    const onKey = (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const keys = w.options.map((o) => o.key);
      const i = keys.indexOf(at);
      let done = true;
      if (keys.includes(e.key)) pick(w.options[keys.indexOf(e.key)].choice);
      else if (e.key === 'ArrowDown') select(keys[(i + 1) % keys.length], true);
      else if (e.key === 'ArrowUp') select(keys[(i + keys.length - 1) % keys.length], true);
      else if (e.key === 'Escape') pick('cancel');
      else if (e.key === 'Enter') {
        /* A button with the focus takes Enter as its own click. */
        if (buttons.includes(document.activeElement)) return;
        pick(w.options[i].choice);
      } else if (e.key === 'Tab') {
        const j = buttons.indexOf(document.activeElement);
        select(keys[((j < 0 ? i : j) + (e.shiftKey ? keys.length - 1 : 1)) % keys.length], true);
      } else done = false;
      if (done) { e.preventDefault(); e.stopPropagation(); }
    };
    document.addEventListener('keydown', onKey, true);
    document.body.append(cover);
    shown = { cover, onKey };
    select('1', true);
  }

  return { TITLE, OPTIONS, words, folderName, show, close };
}));
