// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On a Claude Code page, the working line's word gets the width of the widest of Claude Code's own verbs, so that the
 * time after it stays put as the verb changes during a turn (chat.js picks another at each of the turn's slots), and a
 * longer word (one added in the settings) is cut to that width instead of pushing the time to the right (chat.css
 * #status .st-word).
 *
 *   widest(words, measure)        the widest of `words` by `measure(text)`, 0 for none
 *   keep(word, words, measure)    puts that width, rounded up to a whole pixel, in --st-word-room on element `word`,
 *                                 measured in its font; `measure(text, el)` defaults to a canvas in the element's font
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WorkingRoom = api;
}(typeof self !== 'undefined' ? self : this, () => {
  function widest(words, measure) {
    let most = 0;
    for (const w of Array.isArray(words) ? words : []) {
      const n = measure(String(w));
      if (typeof n === 'number' && Number.isFinite(n) && n > most) most = n;
    }
    return most;
  }

  let cx = null;
  function canvasMeasure(text, el) {
    if (!cx) cx = document.createElement('canvas').getContext('2d');
    if (!cx) return 0;
    const cs = getComputedStyle(el);
    cx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    return cx.measureText(text).width;
  }

  function keep(word, words, measure = canvasMeasure) {
    if (!word || !word.style) return 0;
    const w = Math.ceil(widest(words, (t) => measure(t, word)));
    const v = w > 0 ? `${w}px` : '';
    if (word.style.getPropertyValue('--st-word-room') !== v) {
      if (v) word.style.setProperty('--st-word-room', v);
      else word.style.removeProperty('--st-word-room');
    }
    return w;
  }

  return { widest, keep, canvasMeasure };
}));
