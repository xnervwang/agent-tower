// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether the system's scroll bars take room on a Claude Code page, as the Claude Code panel's new look tells: the body
 * has data-standing-bars while they do (Linux, Windows, and macOS set to show scroll bars always) and not while they
 * float over the page (macOS's default), where claude-scrollbar-colors.css gives the log the system's own thin bar.
 * follow() puts a hidden block on the page that always shows a thin bar and watches its box: the attribute is set
 * while the bar takes some of the block's width. The tests require this file; the page loads it as
 * window.ClaudeStandingBars, near the start of its scripts, and it starts itself there on a Claude Code page, where a
 * change the block's box shows is put on the body in the next frame rather than in the observer's callback: the
 * attribute changes the log's bar and so the size of what other observers watch, which a change made while the
 * browser hands out the sizes it has seen would leave unseen until then, and the browser reports that as an error.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.ClaudeStandingBars = api;
    const doc = root.document;
    const frame = typeof root.requestAnimationFrame === 'function' ? root.requestAnimationFrame.bind(root) : null;
    if (doc && doc.body && doc.body.dataset.agent === 'Claude Code') api.follow(doc, root.ResizeObserver, frame);
  }
}(typeof self !== 'undefined' ? self : this, () => {
  const ATTR = 'data-standing-bars';
  /* The probe as the panel's: no height, so that it shows nothing and takes no room, and a thin bar it always has. */
  const PROBE = 'position:absolute;top:0;width:50px;height:0;overflow-y:scroll;scrollbar-width:thin;visibility:hidden';

  /* Whether a bar takes room in `probe`: its inner width is less than its outer. */
  const standing = (probe) => probe.clientWidth < probe.offsetWidth;

  /* Puts the probe on `doc`'s body and sets the attribute now and whenever the probe's inner box changes size, as it
     does when the system's setting changes: in the frame `frame` (requestAnimationFrame) runs next, once however many
     changes come before it, or at once without it. Returns the probe, or null without a body or a ResizeObserver. */
  function follow(doc, Observer, frame = null) {
    const body = doc && doc.body;
    if (!body || typeof Observer !== 'function') return null;
    const probe = doc.createElement('div');
    probe.style.cssText = PROBE;
    probe.setAttribute('aria-hidden', 'true');
    const inner = probe.appendChild(doc.createElement('div'));
    body.append(probe);
    const paint = () => body.toggleAttribute(ATTR, standing(probe));
    let asked = false;
    const later = () => {
      if (asked) return;
      asked = true;
      frame(() => { asked = false; paint(); });
    };
    paint();
    new Observer(typeof frame === 'function' ? later : paint).observe(inner);
    return probe;
  }

  return { follow, standing, ATTR, PROBE };
}));
