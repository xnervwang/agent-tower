// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row under the message box where the box is narrow, on every agent's page. There the model's name and the
 * selection's pill take a line over the buttons (chat.css, @container composer). Where the buttons still do not fit on
 * their line, as in a side bar, this takes parts of it up to the model's line one at a time, as the Claude Code panel's
 * new look fits its footer, until the mode and the send button fit at the end of the buttons' line:
 *
 *   countdown  the prompt cache's minutes, while it is warm, are left out; the model's tooltip still has them
 *   readings   the context ring, and the cache's watch, go after the model's name
 *   word       the selection's pill says "3 lines" for "3 lines selected", where the pill would be cut short
 *   menu       the / button goes up too
 *
 * Each goes as soon as the send button leaves the line or the mode's words are cut at all, so that the mode is cut short
 * only as a last resort. Where the send button is on its line and only the mode is cut, the ring and the / button go up
 * only where the model's name keeps its words there, unless the mode would lose more than half of its own. A step that
 * would put the model's line on two lines is not taken.
 * #tools's data-lowered lists the steps taken, which chat.css draws; they are worked out again from none whenever the
 * box's width or the row's parts change. In a wide box there are none.
 *
 * The logic that needs no DOM is exported for the tests (require) and is window.ComposerFit in the page.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ComposerFit = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const STEPS = Object.freeze(['countdown', 'readings', 'word', 'menu']);

  /* Whether `step` is wanted in the row `m` as look() reads it: { off, modeCut, modeShown, pillCut, modelCut, upWrapped,
     has }. */
  function wants(step, m) {
    if (!m.has[step]) return false;
    if (step === 'word') return m.pillCut;
    return m.off || m.modeCut > 0;
  }
  /* Whether taking `step`, which turned the row `m` into `after`, costs more than it gives. */
  function refuses(step, m, after) {
    if (after.upWrapped && !m.upWrapped) return true;
    const raises = step === 'readings' || step === 'menu';
    const needed = m.off || (step === 'menu' && m.modeCut > m.modeShown);
    return raises && !needed && after.modelCut && !m.modelCut;
  }

  /*
   * The steps to take. `look(steps)` lays the row out with `steps` taken and reads it: `off` while the send button is
   * not on the buttons' line, `modeCut` and `modeShown` the pixels of the mode's words cut and still shown, `pillCut`
   * while the selection's pill is cut short, `modelCut` while the model's name is, `upWrapped` while the model's line
   * has become two, and `has` the steps that would change something in it. Each time the first step of STEPS not yet
   * taken that the row wants is taken, until it wants none; one that refuses() is passed over.
   */
  function lower(look) {
    const taken = [];
    const refused = new Set();
    let m = look([]);
    for (let i = 0; i < STEPS.length; i++) {
      const next = STEPS.find((s) => !taken.includes(s) && !refused.has(s) && wants(s, m));
      if (!next) break;
      const after = look(taken.concat(next));
      if (refuses(next, m, after)) { refused.add(next); continue; }
      taken.push(next);
      m = after;
    }
    return taken;
  }

  return { STEPS, wants, refuses, lower };
}));

(function () {
  if (typeof window !== 'object' || !window || typeof document !== 'object' || typeof module === 'object') return;
  const F = window.ComposerFit;
  const tools = document.getElementById('tools');
  const composer = document.getElementById('composer');
  if (!F || !tools || !composer) return;

  const set = (steps) => {
    const v = steps.join(' ');
    if (v) { if (tools.dataset.lowered !== v) tools.dataset.lowered = v; } else if (tools.dataset.lowered !== undefined) delete tools.dataset.lowered;
  };
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  /* The width of the words `text` in the font of `e`. */
  let ctx = null;
  const wordsWidth = (e, text) => {
    try {
      ctx = ctx || document.createElement('canvas').getContext('2d');
      const s = getComputedStyle(e);
      ctx.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
      return ctx.measureText(text).width;
    } catch (_) { return 0; }
  };
  /* The narrow box's rules are on: they put a break before the buttons' line. */
  const narrow = () => getComputedStyle(tools, '::before').content !== 'none';

  function look(steps) {
    set(steps);
    const send = tools.querySelector('.send-group');
    /* The buttons' line: the parts after the break (order 0 and on), the first of them where it starts. */
    const first = [...tools.children].find((e) => shown(e) && !e.classList.contains('spacer') && Number(getComputedStyle(e).order) >= 0 && e !== send);
    const off = shown(send) && !!first && send.getBoundingClientRect().top >= first.getBoundingClientRect().bottom - 1;
    const select = tools.querySelector('.send-group .mode-pick select');
    let modeCut = 0, modeShown = 0;
    if (shown(select) && select.selectedIndex >= 0) {
      const need = wordsWidth(select, select.options[select.selectedIndex].text);
      modeShown = select.clientWidth;
      modeCut = Math.max(0, need - modeShown - 1);
    }
    const pill = document.getElementById('addSelection');
    const clock = tools.querySelector('.cl-cache');
    const warm = shown(clock) && clock.dataset.cacheWindow === 'warm';
    /* The model's line: the parts before the break (order -2 and less). */
    const mids = [...tools.children].filter((e) => shown(e) && Number(getComputedStyle(e).order) < -1)
      .map((e) => { const b = e.getBoundingClientRect(); return b.top + b.height / 2; });
    const upWrapped = mids.length > 1 && Math.max(...mids) - Math.min(...mids) > 8;
    const model = document.getElementById('model');
    return { off, modeCut, modeShown, pillCut: shown(pill) && pill.scrollWidth > pill.clientWidth + 1, modelCut: shown(model) && model.scrollWidth > model.clientWidth + 1, upWrapped,
      has: { countdown: warm, readings: shown(document.getElementById('ring')) || shown(clock), word: shown(pill) && !!pill.querySelector('.sel-word'),
        menu: shown(document.getElementById('slashBtn')) } };
  }

  let queued = false;
  function fit() {
    queued = false;
    if (!narrow()) { set([]); return; }
    set(F.lower(look));
  }
  const later = () => {
    if (queued) return;
    queued = true;
    (window.requestAnimationFrame || ((f) => setTimeout(f, 16)))(fit);
  };

  let width = -1;
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => { if (composer.clientWidth !== width) { width = composer.clientWidth; later(); } }).observe(composer);
  }
  /* Its parts shown or hidden, their words, the cache's state; not data-lowered, which this sets. */
  if (typeof MutationObserver === 'function') {
    new MutationObserver(later).observe(tools, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'class', 'data-cache-window', 'style'] });
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(later, () => {});
  later();
}());
