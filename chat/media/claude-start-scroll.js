// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether a Claude Code page's empty page (#welcome) holds more than it shows, so that it takes the pointer and scrolls
 * (claude-start-scroll.css), as the Claude Code panel's column does: follow() sets data-overflows on it while its
 * content is taller than its box, and looks again whenever the box or one of the parts in it changes size and whenever
 * a part comes or goes. The tests require this file; the page loads it as window.ClaudeStartScroll and it starts itself
 * there on a Claude Code page.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.ClaudeStartScroll = api;
    const doc = root.document;
    if (doc && doc.body && doc.body.dataset.agent === 'Claude Code') api.follow(doc.getElementById('welcome'), root.ResizeObserver, root.MutationObserver);
  }
}(typeof self !== 'undefined' ? self : this, () => {
  const ATTR = 'data-overflows';

  /* Whether `box` holds more than it shows. */
  const overflows = (box) => box.scrollHeight > box.clientHeight;

  /* Follows `box` with a ResizeObserver and a MutationObserver. Returns { paint }, or null without a box or a
     ResizeObserver. */
  function follow(box, Resize, Mutation) {
    if (!box || typeof Resize !== 'function') return null;
    const paint = () => { const on = overflows(box); if (box.hasAttribute(ATTR) !== on) box.toggleAttribute(ATTR, on); };
    const sizes = new Resize(paint);
    const watch = () => {
      sizes.disconnect();
      sizes.observe(box);
      for (const part of box.children) sizes.observe(part);
    };
    watch();
    if (typeof Mutation === 'function') new Mutation(() => { watch(); paint(); }).observe(box, { childList: true });
    paint();
    return { paint };
  }

  return { follow, overflows, ATTR };
}));
