// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The effort levels of a Claude Code or OpenCode page as one slider, as Claude Code's panel draws its effort control in
 * the model list and in the command menu's Effort row: the row of levels (chat.js effortSteps) is a slider named
 * Effort, its value the level's place and name; a press takes the level nearest the pointer and a drag the ones it
 * crosses, ArrowLeft and ArrowRight move one level, Home and End go to the first and the last.
 *
 * It is drawn as the panel draws it (effort-slider.css): a track, a fill from its left end up to and round the knob, a
 * mark for each level and the knob on the level in use. The knob and the marks sit at the level's share of the room the
 * knob travels, which the slider puts on them as --effort-at and --notch-at (0 for the first level, 1 for the last);
 * the marks of the levels under the one in use carry data-passed.
 *
 * A value '' among the effort's values is no level of the slider: it is the effort while none is set, which a Claude
 * Code page names Auto until the program says the level it applies. Nor is the value the effort names `unset`, which an
 * OpenCode page gives for OpenCode's 'default', listed with the levels (composer.js unsetEffort). As on the panel, the
 * slider then has the levels alone, its knob on the first of them and none passed, and the first is what it reads out;
 * the label beside it names the effort as the page has it.
 *
 * keyLevel(e, values, value)  the level a key moves to: a value, null for a key taken with no level to move to (past
 *                             either end), undefined for a key the slider leaves alone
 * levelAt(x, left, width, n)  the level nearest a pointer at x across a row `width` wide of n levels, the first at its
 *                             left end and the last at its right
 * shareOf(i, n)               where the `i`th of n levels is along the knob's travel: 0 to 1
 * levels(e)                   the values of the effort `e` that are levels of the slider, in order
 * attach(box, e, how)         makes `box` the slider of the effort `e` ({ values, value, name, fixed, unset })
 * drawnFor(box, e)            whether `box` is a slider drawn for the effort `e`, which the page then keeps
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EffortSlider = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The slider's tooltip, as the panel's. */
  const TITLE = 'Click or drag to set effort level';

  /* The effort's values that are levels of the slider: all but '', the effort while none is set, and the effort's own
     value for that, `unset`. */
  const UNSET = '';
  const levelsOf = (values, unset = UNSET) => (Array.isArray(values) ? values : []).filter((v) => v !== UNSET && v !== unset);
  const valuesOf = (e) => (Array.isArray(e && e.values) ? e.values : []).map((v) => v.value);
  const unsetOf = (e) => (e && typeof e.unset === 'string' ? e.unset : UNSET);
  const levels = (e) => levelsOf(valuesOf(e), unsetOf(e));

  /* As the panel's slider takes keys: with Alt, Ctrl, Meta or Shift held none; from no level in use, such as while none
     is set, either arrow goes to the first. */
  function keyLevel(e, values, value) {
    if (!e || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return undefined;
    const list = levelsOf(values);
    const at = list.indexOf(value);
    const to = { ArrowLeft: at < 0 ? 0 : at - 1, ArrowRight: at < 0 ? 0 : at + 1, Home: 0, End: list.length - 1 }[e.key];
    if (to === undefined) return undefined;
    return to >= 0 && to < list.length ? list[to] : null;
  }

  /* As the panel's slider reads a pointer: its place across the row, held to the row, rounded to the nearest of the n
     levels spread from one end to the other. */
  function levelAt(x, left, width, n) {
    if (!(n > 1) || !(width > 0)) return 0;
    return Math.round(Math.max(0, Math.min(1, (x - left) / width)) * (n - 1));
  }

  const shareOf = (i, n) => (n > 1 ? Math.max(0, Math.min(n - 1, i)) / (n - 1) : 0);

  /* A level's name as the slider says it: the effort's own name for the level in use. */
  function nameAt(e, i) {
    const v = e.values[i];
    if (!v) return e.name || '';
    return v.value === e.value ? e.name || v.name || v.value : v.name || v.value;
  }

  /*
   * The track's parts round the marks already in `box` (one per level, in order): the fill first and the knob last, so
   * that the marks lie over the fill and the knob over them, as on the panel. A slider drawn in place of `from` starts
   * where that one's knob was and moves on to its own level, so that the knob and the fill slide there as the panel's do
   * (effort-slider.css gives them a transition): the page draws the slider anew with each level it takes.
   */
  function draw(box, at, n, doc, from) {
    const make = (cls) => {
      const part = doc.createElement('span');
      part.className = cls;
      return part;
    };
    Array.from(box.children).forEach((mark, i) => {
      mark.style.setProperty('--notch-at', String(shareOf(i, n)));
      if (i < at) mark.setAttribute('data-passed', '');
    });
    box.prepend(make('effort-fill'));
    const knob = make('effort-thumb');
    box.append(knob);
    const share = String(shareOf(Math.max(0, at), n));
    const was = from && from.style ? from.style.getPropertyValue('--effort-at') : '';
    if (!was || was === share || typeof queueMicrotask !== 'function') {
      box.style.setProperty('--effort-at', share);
      return;
    }
    box.style.setProperty('--effort-at', was);
    queueMicrotask(() => {
      const view = box.isConnected && box.ownerDocument && box.ownerDocument.defaultView;
      /* Its style read at the old level once in the page, so that the change to the new one is a change to slide. */
      if (view) void view.getComputedStyle(knob).left;
      box.style.setProperty('--effort-at', share);
    });
  }

  /* The slider last drawn for each `pick`, which a slider drawn for the same pick while that one is still shown takes the
     place of: the model list's, and the command menu's Effort row's. */
  const lastFor = new Map();
  /* What each slider was drawn for, so that the page can keep one drawn for the effort it would draw it for again, and
     its knob go on sliding: the levels by their values and names, the level in use, its name, what fixes it and the
     value that is no level. */
  const drawn = new WeakMap();
  const keyOf = (e) => JSON.stringify([(Array.isArray(e && e.values) ? e.values : []).map((v) => [v.value, v.name]), e && e.value, e && e.name, e && e.fixed, unsetOf(e)]);
  /* Whether `box` is a slider drawn for the effort `e`. */
  const drawnFor = (box, e) => !!box && !!e && drawn.get(box) === keyOf(e);
  const onPage = (box) => !!box && box.isConnected && typeof box.getClientRects === 'function' && box.getClientRects().length > 0;

  /*
   * `how`: `pick(value)` for a level taken, which the slider leaves to the page (it is drawn anew with the level then);
   * `doc` the document the drag is followed in and the parts are made in; `from` the slider this one is drawn in place
   * of, by default the one last drawn for the same pick while it is still on the page. A press keeps the focus where it
   * is and is no click on what holds the slider (a row of the command menu), as on the panel; a drag goes on over the
   * page until the button is let go, the row it started on being drawn anew as it goes.
   */
  function attach(box, e, how = {}) {
    const all = valuesOf(e);
    const unset = unsetOf(e);
    /* The marks the page made for the effort while none is set go: they are no levels (above). */
    Array.from(box.children).forEach((mark, i) => { if (all[i] === UNSET || all[i] === unset) mark.remove(); });
    const values = levelsOf(all, unset);
    const at = values.indexOf(e.value);
    const doc = how.doc || (typeof document !== 'undefined' ? document : null);
    let from = how.from || null;
    if (typeof how.pick === 'function') {
      const before = lastFor.get(how.pick);
      if (!from && before !== box && onPage(before)) from = before;
      lastFor.set(how.pick, box);
    }
    if (doc && typeof doc.createElement === 'function') draw(box, at, values.length, doc, from);
    drawn.set(box, keyOf(e));
    box.setAttribute('role', 'slider');
    box.setAttribute('aria-label', 'Effort');
    box.setAttribute('aria-valuemin', '1');
    box.setAttribute('aria-valuemax', String(values.length));
    box.setAttribute('aria-valuenow', String(Math.max(0, at) + 1));
    box.setAttribute('aria-valuetext', nameAt(e, all.indexOf(values[Math.max(0, at)])));
    box.tabIndex = 0;
    box.title = e.fixed || TITLE;
    const pick = typeof how.pick === 'function' ? how.pick : () => {};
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

  return { TITLE, keyLevel, levelAt, shareOf, nameAt, levels, attach, drawnFor };
}));
