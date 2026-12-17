// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The command menu that the / button under the message box opens on a Claude Code or OpenCode page, as the Claude Code
 * panel's new look opens it from its button: a Filter commands… field at the top of the menu takes the keyboard and the
 * words that filter the list, and the message box keeps what it holds. chat.js draws the rows (renderMenu) into the
 * list under the field and takes the row picked as it takes one from the menu that "/" typed in the box opens.
 *
 *   typed(raw)                 the words of the field: { query, slash }, `query` the words without a slash in front
 *                              of them and the spaces round them, `slash` whether they start with a slash
 *   listed(items, typed)       the rows the field keeps of the command menu's `items` (composer.js slashItems for the
 *                              query): with nothing typed, none of the Slash Commands section, which only a slash
 *                              typed first brings; with words that do not start with a slash, not the page's /help
 *   firstLit(typed)            the row lit as the words change: the first once a word is typed, none before
 *   keyAction(e, state)        what a key pressed in the field does, for `state` { count, index, empty }: 'down',
 *                              'up', 'pick' (Enter on the lit row), 'tab' (Tab on it), 'stay' (Enter or Tab with no row
 *                              lit, which does nothing), 'close' (Escape), 'effort' (Left or Right with the field empty,
 *                              for the Effort row's slider) or '' for a key the field keeps as an input does
 *   create(opts)               the field and the list in `opts.menu` (the page's #menu): open(), list, field, value(),
 *                              focus(), fill(rows), closed(), isOpen(); `opts.button`, the / button, says with
 *                              aria-expanded whether the menu is open; closed() gives the keyboard to `opts.box`, the
 *                              message box, while the field has it; `opts.words` runs as the words change,
 *                              `opts.keys(e)` for each key pressed in the field, `opts.leave()` once the focus has left
 *                              the field for somewhere outside the menu, which `opts.later` (a task after this one by
 *                              default) finds out
 *
 * No DOM of its own outside create(), so the tests can require it. The pages load it as window.ClaudeCommandFilter.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeCommandFilter = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const PLACEHOLDER = 'Filter commands…';
  const SLASH_SECTION = 'Slash Commands';
  const LIST_ID = 'menuList';

  function typed(raw) {
    const text = String(raw == null ? '' : raw).replace(/^\s+/, '');
    const slash = text.startsWith('/');
    return { query: (slash ? text.slice(1) : text).trim(), slash };
  }

  function listed(items, t) {
    const list = Array.isArray(items) ? items : [];
    const w = t || { query: '', slash: false };
    if (w.slash) return list;
    if (!w.query) return list.filter((it) => it && it.section !== SLASH_SECTION);
    return list.filter((it) => !(it && it.page && it.name === 'help'));
  }

  function firstLit(t) {
    return t && t.query ? 0 : -1;
  }

  function keyAction(e, state) {
    if (!e || e.isComposing || e.keyCode === 229) return '';
    const s = state || {};
    const plain = !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey;
    if (e.key === 'Escape' && !e.ctrlKey && !e.metaKey) return 'close';
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && plain) return s.count > 0 ? (e.key === 'ArrowDown' ? 'down' : 'up') : '';
    if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (!(s.index >= 0 && s.index < s.count)) return 'stay';
      return e.key === 'Tab' ? 'tab' : 'pick';
    }
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && plain && s.empty) return 'effort';
    return '';
  }

  function create(opts) {
    const o = opts || {};
    const doc = o.doc || document;
    const menu = o.menu;
    const field = doc.createElement('input');
    field.type = 'text';
    field.className = 'menu-filter';
    field.placeholder = PLACEHOLDER;
    field.autocomplete = 'off';
    field.spellcheck = false;
    field.setAttribute('role', 'combobox');
    field.setAttribute('aria-autocomplete', 'list');
    field.setAttribute('aria-expanded', 'true');
    field.setAttribute('aria-controls', LIST_ID);
    const list = doc.createElement('div');
    list.className = 'menu-list';
    list.id = LIST_ID;
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', 'Commands');
    let open = false;
    const button = o.button || null;
    const box = o.box || null;
    const later = typeof o.later === 'function' ? o.later : (fn) => setTimeout(fn, 0);
    if (button) button.setAttribute('aria-expanded', 'false');

    field.addEventListener('input', () => { if (open && typeof o.words === 'function') o.words(); });
    field.addEventListener('keydown', (e) => { if (open && typeof o.keys === 'function') o.keys(e); });
    /* The focus leaving the field closes the menu once it has gone somewhere else: not while a row picked keeps the
       menu open, nor while the field is put back after the menu is drawn again. */
    field.addEventListener('blur', () => {
      later(() => {
        if (!open || doc.activeElement === field) return;
        if (doc.activeElement && menu.contains(doc.activeElement)) return;
        if (typeof o.leave === 'function') o.leave();
      });
    });
    /* A press anywhere in the menu but the field leaves the keyboard in the field. */
    menu.addEventListener('mousedown', (e) => { if (open && e.target !== field) e.preventDefault(); });

    return {
      field,
      list,
      isOpen: () => open,
      value: () => field.value,
      open() {
        open = true;
        field.value = '';
        field.removeAttribute('aria-activedescendant');
        menu.dataset.filter = '';
        menu.removeAttribute('role');
        menu.replaceChildren(field, list);
        if (button) button.setAttribute('aria-expanded', 'true');
      },
      focus() { field.focus({ preventScroll: true }); },
      /* The rows drawn into the list, each option named for the field to point at the lit one, or at the line that
         says nothing matches, whose name says it is no option. */
      fill(rows) {
        list.replaceChildren(...rows);
        let n = 0;
        for (const r of list.children) {
          if (r.classList.contains('menu-item')) {
            if (!r.id) r.id = `${LIST_ID}-option-${n}`;
            n += 1;
          } else if (r.classList.contains('menu-empty') && !r.id) r.id = `${LIST_ID}-empty`;
        }
        const at = list.querySelector('.menu-item.active') || (list.querySelector('.menu-item') ? null : list.querySelector('.menu-empty'));
        if (at) field.setAttribute('aria-activedescendant', at.id);
        else field.removeAttribute('aria-activedescendant');
        if (field.parentNode !== menu) menu.replaceChildren(field, list);
      },
      closed() {
        if (!open) return;
        const had = doc.activeElement === field;
        open = false;
        field.value = '';
        field.removeAttribute('aria-activedescendant');
        delete menu.dataset.filter;
        menu.setAttribute('role', 'listbox');
        if (button) button.setAttribute('aria-expanded', 'false');
        if (had && box && typeof box.focus === 'function') box.focus({ preventScroll: true });
      },
    };
  }

  return { PLACEHOLDER, LIST_ID, typed, listed, firstLit, keyAction, create };
}));
