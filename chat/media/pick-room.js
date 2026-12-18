// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The mode and channel pickers of the row under the message box keep enough space for their widest choice. Each
 * picker's select is as wide as the choice it shows (chat.css #tools select: field-sizing), and the pickers are at the
 * row's right end, so a choice of another width would move every button left of them. The picker keeps, to its own
 * left, the room that room() gives (--pick-room, which chat.css makes its left margin): the pill itself hugs the
 * buttons after it and its left edge moves, as a picker next to the row's spacer would, and nothing else does. Codex's
 * page draws its own mode button and is left alone.
 *
 *   room(widths, now)     the extra width to keep: how far the widest of `widths` (each choice's text width) exceeds
 *                         `now`, the width the select is drawn at (which claude-mode-pill.css can make wider than its
 *                         words); 0 with none
 *   watch(doc, measure)   keeps --pick-room on each picker of doc's row up to date as its select's choices or the one
 *                         shown change; `measure(text, select)` gives a text's width in the select's font
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PickRoom = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const SELECTS = '#tools .mode-pick > select';

  function room(widths, now) {
    const ws = (Array.isArray(widths) ? widths : []).filter((w) => typeof w === 'number' && Number.isFinite(w) && w >= 0);
    if (!ws.length || !(typeof now === 'number' && Number.isFinite(now) && now > 0)) return 0;
    return Math.max(0, Math.round((Math.max(...ws) - now) * 64) / 64);
  }

  /* The default `measure`, on a canvas. */
  function canvasMeasure() {
    let cx = null;
    return (text, select) => {
      if (!cx) cx = document.createElement('canvas').getContext('2d');
      if (!cx) return 0;
      const cs = getComputedStyle(select);
      cx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      return cx.measureText(String(text || '')).width;
    };
  }

  function watch(doc = document, measure = canvasMeasure()) {
    if (!doc || !doc.body || doc.body.dataset.agent === 'Codex') return null;
    const sels = [...doc.querySelectorAll(SELECTS)];
    /* Sets the room of `sel` from the choices it can show, each counted no wider than the select's max-width. */
    const fit = (sel) => {
      const pick = sel.parentElement;
      if (!pick) return;
      const most = parseFloat(getComputedStyle(sel).maxWidth);
      const opts = [...sel.options].filter((o) => !o.hidden);
      const widths = opts.map((o) => { const w = measure(o.textContent, sel); return Number.isFinite(most) ? Math.min(w, most) : w; });
      const r = room(widths, sel.getBoundingClientRect().width);
      const v = `${r}px`;
      if (pick.style.getPropertyValue('--pick-room') !== v) pick.style.setProperty('--pick-room', v);
    };
    for (const sel of sels) {
      fit(sel);
      sel.addEventListener('change', () => fit(sel));
      /* Its width changes with the choice it shows, whoever sets it, and its choices change when the host sends new
         ones. */
      if (typeof ResizeObserver === 'function') new ResizeObserver(() => fit(sel)).observe(sel);
      if (typeof MutationObserver === 'function') new MutationObserver(() => fit(sel)).observe(sel, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
    }
    return { fit, sels };
  }

  if (typeof document !== 'undefined' && document.body && typeof window !== 'undefined' && !(typeof module === 'object' && module.exports)) {
    watch(document);
  }
  return { room, watch, canvasMeasure, SELECTS };
}));
