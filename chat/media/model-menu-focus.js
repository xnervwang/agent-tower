// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the keys go in the model menu of a Claude Code or OpenCode page, as in the Claude Code panel's model menu. The
 * menu never takes the focus: it stays on the element that holds the keys (the model button on a Claude Code page, a
 * combobox naming the lit row with aria-activedescendant; the filter box on an OpenCode page), and the menu's only
 * stops of Tab are its own controls, the effort slider (and the filter box). Tab from the button goes to the menu's
 * first stop and Shift+Tab from there back to the button, the menu staying open; Tab from its last stop goes on to the
 * stop after the button, out of the menu, which then closes, as it does whenever the focus goes anywhere but the menu,
 * the button or the message box. A Codex page's menu is left as it is (chat.js).
 *
 * stops(box)                  the stops of Tab inside `box`, in the order Tab takes them
 * after(doc, from, skip)      the first stop of Tab in `doc` after `from`, leaving out what is inside `skip`
 * tabTo(e, how)               where a press of Tab or Shift+Tab `e` takes the keys while the menu is open, or null for
 *                             one left to the page
 * leaves(to, how)             whether the focus going to `to` (a focusout's relatedTarget) closes the menu
 * menuKey(e, how)             whether a key pressed in the menu is the menu's: not one pressed on its own control `own`
 *                             (the effort slider's row), which takes its keys itself, but for Escape
 * mark(how)                   the ids of the menu's rows and the attributes that name the lit one for a screen reader
 * watchPointer(how)           the mark of a press in the message box, until the next key
 * openedBy(menu, how)         the same mark on `menu` opened by `how`, a click no key made
 * wire(how)                   the listeners for Tab, the focus leaving and a press
 *
 * The mode menu of the same pages, as the panel's mode menu: it opens with the keys left on the mode button, and Down,
 * Up, Home and End move them on to a row, which takes the focus, and so does Tab from the button, to the first row.
 *
 * modeStep(key, at, count)    the place among `count` rows that Down, Up, Home or End takes the keys to from the row
 *                             at place `at` (-1 for none), or undefined for any other key
 * modeTarget(e, how)          the row a press `e` on the mode button or on a row of its menu moves the keys to, or null
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelMenuFocus = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]';

  /* Whether `e` is a stop of Tab: not disabled, a tabindex of 0 or more, not in a hidden or inert part, and drawn. */
  function tabbable(e) {
    if (!e || e.disabled || !(e.tabIndex >= 0)) return false;
    if (typeof e.closest === 'function' && e.closest('[hidden], [inert]')) return false;
    return typeof e.getClientRects !== 'function' || e.getClientRects().length > 0;
  }

  const stops = (box) => (box ? [...box.querySelectorAll(FOCUSABLE)].filter(tabbable) : []);

  function after(doc, from, skip) {
    const all = [...doc.querySelectorAll(FOCUSABLE)];
    const at = all.indexOf(from);
    if (at < 0) return null;
    return all.slice(at + 1).find((e) => !from.contains(e) && !(skip && skip.contains(e)) && tabbable(e)) || null;
  }

  /* how: { pill, menu, doc }. From the button Tab goes to the menu's first stop; from the first stop Shift+Tab goes back
     to the button; from the last stop Tab goes to the stop after the button. Shift+Tab from the button, and Tab between
     the menu's stops, are the page's. */
  function tabTo(e, { pill, menu, doc }) {
    if (!e || e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return null;
    const list = stops(menu);
    const t = e.target;
    if (t === pill) return e.shiftKey ? null : list[0] || null;
    if (!list.length || !menu.contains(t)) return null;
    if (e.shiftKey) return t === list[0] ? pill : null;
    return t === list[list.length - 1] ? after(doc, pill, menu) : null;
  }

  /* how: { pill, menu, keep }. The focus going nowhere (a window losing it, an element taken off the page) keeps the
     menu open, and so does the focus going to what `keep` names: the message box, for which the panel's menu also
     stays open. */
  function leaves(to, { pill, menu, keep }) {
    if (!to || typeof to !== 'object' || typeof to.nodeType !== 'number') return false;
    if (to === pill || pill.contains(to) || menu.contains(to)) return false;
    return !(typeof keep === 'function' && keep(to));
  }

  /* how: { menu, own }. A key pressed during composition is the input method's. */
  function menuKey(e, { menu, own }) {
    if (!e || e.isComposing || e.keyCode === 229) return false;
    if (!menu.contains(e.target)) return false;
    return !(own && own.contains(e.target)) || e.key === 'Escape';
  }

  /* how: { rows, index, holder, list, open }. Each row an id by its place; while the menu is open the holder of the keys
     names the lit row (aria-activedescendant) and the list (aria-controls), and the list owns the rows outside it, the
     Effort row and the switches, as the panel's list owns its own; with the menu shut, none of it. */
  function mark({ rows, index, holder, list, open }) {
    rows.forEach((r, i) => { r.id = `model-option-${i}`; });
    const lit = open ? rows[index] : null;
    if (lit) holder.setAttribute('aria-activedescendant', lit.id);
    else holder.removeAttribute('aria-activedescendant');
    if (open && list.id) holder.setAttribute('aria-controls', list.id);
    else holder.removeAttribute('aria-controls');
    const owned = open ? rows.filter((r) => !list.contains(r)).map((r) => r.id) : [];
    if (owned.length) list.setAttribute('aria-owns', owned.join(' '));
    else list.removeAttribute('aria-owns');
  }

  /* As the panel marks its menus: data-pressed-last on `menu` after a press in `area` (the message box under it), taken
     off by the next key or a press elsewhere. With data-pointer-leads, which media/claude-pointer-leads.js puts on the
     menu while the pointer last moved over it, the lit row has the focus's ring only while the keys moved it last
     (model-menu-focus.css). */
  function watchPointer({ doc, menu, area }) {
    const set = (on) => { if (menu.hasAttribute('data-pressed-last') !== on) { if (on) menu.setAttribute('data-pressed-last', ''); else menu.removeAttribute('data-pressed-last'); } };
    doc.addEventListener('pointerdown', (e) => set(!!area && area.contains(e.target)), true);
    doc.addEventListener('keydown', () => set(false), true);
  }

  /* Marks a menu opened by a click no key made (`how`: the pointer's or a script's) as after a press, so that its lit
     row has no ring until a key moves it, however the keys were used before. A click made by Enter or Space on the
     button (trusted, with no presses counted) keeps the mark that key set. Returns whether it marked the menu. */
  function openedBy(menu, how) {
    if (!menu || !how || how.type !== 'click' || (how.isTrusted && how.detail === 0)) return false;
    if (!menu.hasAttribute('data-pressed-last')) menu.setAttribute('data-pressed-last', '');
    return true;
  }

  /* how: { doc, pill, menu, area, isOpen, close, keep }; close() shuts the menu leaving the focus where it went. */
  function wire({ doc, pill, menu, area, isOpen, close, keep }) {
    doc.addEventListener('keydown', (e) => {
      if (!isOpen()) return;
      const to = tabTo(e, { pill, menu, doc });
      if (!to) return;
      e.preventDefault();
      to.focus();
    }, true);
    doc.addEventListener('focusout', (e) => { if (isOpen() && leaves(e.relatedTarget, { pill, menu, keep })) close(); });
    watchPointer({ doc, menu, area });
  }

  /* Down to the next row and Up to the one before, round at the ends; Home to the first and End to the last. */
  function modeStep(key, at, count) {
    if (!(count > 0)) return undefined;
    switch (key) {
      case 'ArrowDown': return (at + 1) % count;
      case 'ArrowUp': return (at <= 0 ? count : at) - 1;
      case 'Home': return 0;
      case 'End': return count - 1;
      default: return undefined;
    }
  }

  /* how: { rows, holder }. From the mode button `holder` the keys move on from the mode in use (the row marked
     current), so that Down goes to the row after it and Up to the row before it; from a row, from that row. Tab from the
     button goes to the first row, as the panel's rows come next after its button; Tab from a row is the page's. A key
     held with Alt, Ctrl, Meta or Shift, or pressed during composition, is not the menu's. */
  function modeTarget(e, { rows, holder }) {
    if (!e || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing || e.keyCode === 229) return null;
    const list = rows || [];
    const t = e.target;
    if (e.key === 'Tab') return t === holder ? list[0] || null : null;
    const at = t === holder ? list.findIndex((r) => r.classList.contains('current')) : list.indexOf(t);
    if (t !== holder && at < 0) return null;
    const i = modeStep(e.key, at, list.length);
    return i === undefined ? null : list[i] || null;
  }

  return { FOCUSABLE, tabbable, stops, after, tabTo, leaves, menuKey, mark, watchPointer, openedBy, wire, modeStep, modeTarget };
}));
