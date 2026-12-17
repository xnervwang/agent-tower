// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The room the mode's words take in plan mode on a Claude Code page, as the Claude Code panel's new look holds them: as
 * much as "Auto" takes where that is more than the plan mode's own name needs, so that the mode button keeps its width
 * as Shift+Tab moves between the two (claude-mode-pill.css). room() works it out from the two names' widths in the
 * words' font, in ems, so that it follows the chat's type size. follow() sets it on #tools as --cl-plan-room, again
 * whenever the mode or the list of modes changes and once the page's fonts have loaded. The tests require this file;
 * the page loads it as window.ClaudeModeHold, and it starts itself there on a Claude Code page.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.ClaudeModeHold = api;
    const doc = root.document;
    if (doc && doc.body && doc.body.dataset.agent === 'Claude Code') api.follow(doc, root);
  }
}(typeof self !== 'undefined' ? self : this, () => {
  /* The name whose room plan mode's words keep. */
  const HOLD = 'Auto';
  const VAR = '--cl-plan-room';

  /* The room in ems: the wider of `hold` and `own` as `width(words)` measures them, over the font size `px`, rounded up
     at the sixth place so that it never comes out narrower than the words; null where there is no font size or nothing
     measures wider than nothing. */
  function room(width, px, own, hold = HOLD) {
    if (!(px > 0)) return null;
    const w = Math.max(width(hold) || 0, width(own || '') || 0);
    return w > 0 ? Math.ceil((w / px) * 1e6) / 1e6 : null;
  }

  /* Sets --cl-plan-room on `doc`'s #tools from the font of its #mode select, measured in a canvas of `win`, now and
     whenever the page names another mode (the body's data-cl-mode) or the select's options change. Returns the function
     that sets it, or null without the row or the select. */
  function follow(doc, win) {
    const tools = doc.getElementById('tools');
    const select = doc.getElementById('mode');
    if (!tools || !select || !win || typeof win.getComputedStyle !== 'function') return null;
    let ctx = null;
    const paint = () => {
      try { ctx = ctx || doc.createElement('canvas').getContext('2d'); } catch (_) { ctx = null; }
      if (!ctx) return;
      const s = win.getComputedStyle(select);
      ctx.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
      const plan = [...select.options].find((o) => o.value === 'plan');
      const em = room((t) => ctx.measureText(t).width, parseFloat(s.fontSize), plan ? plan.textContent : '');
      const v = em === null ? '' : `calc(${em} * 1em)`;
      if (tools.style.getPropertyValue(VAR) === v) return;
      if (v) tools.style.setProperty(VAR, v); else tools.style.removeProperty(VAR);
    };
    paint();
    if (typeof win.MutationObserver === 'function') {
      new win.MutationObserver(paint).observe(doc.body, { attributes: true, attributeFilter: ['data-cl-mode'] });
      new win.MutationObserver(paint).observe(select, { childList: true, subtree: true, characterData: true });
    }
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(paint, () => {});
    return paint;
  }

  return { HOLD, VAR, room, follow };
}));
