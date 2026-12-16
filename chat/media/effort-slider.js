// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The effort levels of a Claude Code page as one slider, as Claude Code's panel draws its effort control in the model
 * list and in the command menu's Effort row: the row of levels (chat.js effortSteps) is a slider named Effort, its value
 * the level's place and name; a press takes the level under the pointer and a drag the ones it crosses, ArrowLeft and
 * ArrowRight move one level, Home and End go to the first and the last.
 *
 * keyLevel(e, values, value)  the level a key moves to: a value, null for a key taken with no level to move to (past
 *                             either end), undefined for a key the slider leaves alone
 * levelAt(x, left, width, n)  the level under a pointer at x across a row `width` wide of n levels side by side
 * attach(box, e, how)         makes `box` the slider of the effort `e` ({ values, value, name, fixed })
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EffortSlider = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The slider's tooltip, as the panel's. */
  const TITLE = 'Click or drag to set effort level';

  /* As the panel's slider takes keys: with Alt, Ctrl, Meta or Shift held none; from no level in use either arrow goes to
     the first. */
  function keyLevel(e, values, value) {
    if (!e || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return undefined;
    const list = Array.isArray(values) ? values : [];
    const at = list.indexOf(value);
    const to = { ArrowLeft: at < 0 ? 0 : at - 1, ArrowRight: at < 0 ? 0 : at + 1, Home: 0, End: list.length - 1 }[e.key];
    if (to === undefined) return undefined;
    return to >= 0 && to < list.length ? list[to] : null;
  }

  /* The levels share the row evenly, each its part of it; a pointer past either end is at that end's level. */
  function levelAt(x, left, width, n) {
    if (!(n > 1) || !(width > 0)) return 0;
    return Math.max(0, Math.min(n - 1, Math.floor(((x - left) / width) * n)));
  }

  /* A level's name as the slider says it: the effort's own name for the level in use. */
  function nameAt(e, i) {
    const v = e.values[i];
    if (!v) return e.name || '';
    return v.value === e.value ? e.name || v.name || v.value : v.name || v.value;
  }

  /*
   * `how`: `pick(value)` for a level taken, which the slider leaves to the page (it is drawn anew with the level then);
   * `doc` the document the drag is followed in. A press keeps the focus where it is and is no click on what holds the
   * slider (a row of the command menu), as on the panel; a drag goes on over the page until the button is let go, the
   * row it started on being drawn anew as it goes.
   */
  function attach(box, e, how = {}) {
    const values = (Array.isArray(e && e.values) ? e.values : []).map((v) => v.value);
    const at = values.indexOf(e.value);
    box.setAttribute('role', 'slider');
    box.setAttribute('aria-label', 'Effort');
    box.setAttribute('aria-valuemin', '1');
    box.setAttribute('aria-valuemax', String(values.length));
    box.setAttribute('aria-valuenow', String(Math.max(0, at) + 1));
    box.setAttribute('aria-valuetext', nameAt(e, Math.max(0, at)));
    box.tabIndex = 0;
    box.title = e.fixed || TITLE;
    const pick = typeof how.pick === 'function' ? how.pick : () => {};
    const doc = how.doc || (typeof document !== 'undefined' ? document : null);
    let shown = e.value;
    const take = (value) => {
      if (value == null || value === shown) return;
      shown = value;
      pick(value);
    };
    box.addEventListener('mousedown', (ev) => { ev.preventDefault(); ev.stopPropagation(); });
    box.addEventListener('click', (ev) => ev.stopPropagation());
    box.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      ev.stopPropagation();
      const r = box.getBoundingClientRect();
      const level = (x) => values[levelAt(x, r.left, r.width, values.length)];
      take(level(ev.clientX));
      if (!doc) return;
      const move = (m) => { if (m.pointerId === ev.pointerId) take(level(m.clientX)); };
      const end = (m) => {
        if (m.pointerId !== ev.pointerId) return;
        doc.removeEventListener('pointermove', move, true);
        doc.removeEventListener('pointerup', end, true);
        doc.removeEventListener('pointercancel', end, true);
      };
      doc.addEventListener('pointermove', move, true);
      doc.addEventListener('pointerup', end, true);
      doc.addEventListener('pointercancel', end, true);
    });
    box.addEventListener('keydown', (ev) => {
      const to = keyLevel(ev, values, shown);
      if (to === undefined) return;
      ev.preventDefault();
      ev.stopPropagation();
      take(to);
    });
    return box;
  }

  return { TITLE, keyLevel, levelAt, nameAt, attach };
}));
