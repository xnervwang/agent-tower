// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The tip of Open diff on a call's row of a Claude Code or OpenCode page, as the Claude Code panel's new look shows the
 * tip of a button: the page draws it rather than the browser. While the pointer is on the button its title moves to
 * data-tip, so that the browser raises no tooltip of its own, and if the button has no name of its own the words become
 * its label (or, when its name differs from them, its description); half a second after the pointer comes to it, or
 * 60ms if another tip went within the last 300ms, the tip shows under the button, 6px from it, its middle at the
 * button's and at least 8px inside the page, or over the button where the page has no room under it. It goes when the
 * pointer leaves the button, presses or scrolls the page, or a key is pressed; the title comes back as it goes. The
 * tip's look is in claude-row-tip.css. A Codex page keeps the browser's tooltip. The tests require this file; the page
 * loads it as window.ClaudeRowTip and it starts itself.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.ClaudeRowTip = api;
    if (root.document) api.install(root.document, root);
  }
}(typeof self !== 'undefined' ? self : this, () => {
  /* The buttons whose tip the page draws. */
  const TARGETS = '.tool-head > .tool-open-diff';
  const TIP_CLASS = 'cc-row-tip';
  const GAP = 6;
  const EDGE = 8;
  const SLOW = 500;
  const QUICK = 60;
  const WARM = 300;

  /* Where a tip `size` wide and high goes for a button at `box`, in a page `view`: under it, its middle at the button's,
     kept 8px inside the page's sides; over it where there is no room under it; under it anyway where there is none over. */
  function spot(box, size, view) {
    const left = Math.max(EDGE, Math.min((box.left + box.right - size.width) / 2, view.width - EDGE - size.width));
    const under = box.bottom + GAP;
    const over = box.top - GAP - size.height;
    const top = under + size.height <= view.height - EDGE || over < EDGE ? under : over;
    return { left, top };
  }

  /* Moves `el`'s title to data-tip and names it by those words where it has no name, or describes it by them where its
     name is other words; returns the function that puts back what it changed. */
  function take(el) {
    const words = el.getAttribute('title') || '';
    const name = el.getAttribute('aria-label') || (el.textContent || '').trim();
    const attr = name ? 'aria-description' : 'aria-label';
    const add = name !== words && !el.hasAttribute(attr);
    el.setAttribute('title', '');
    el.setAttribute('data-tip', words);
    if (add) el.setAttribute(attr, words);
    return () => {
      el.removeAttribute('data-tip');
      if (el.getAttribute('title') === '') el.setAttribute('title', words);
      if (add && el.getAttribute(attr) === words) el.removeAttribute(attr);
    };
  }

  function install(doc, win) {
    let tip = null;
    let owner = null;
    let giveBack = null;
    let timer = 0;
    let shown = false;
    let warmUntil = 0;
    const page = () => !(doc.body && doc.body.dataset && doc.body.dataset.agent === 'Codex');
    const tipEl = () => {
      if (!tip) {
        tip = doc.createElement('div');
        tip.className = TIP_CLASS;
        tip.setAttribute('aria-hidden', 'true');
        tip.hidden = true;
        doc.body.append(tip);
      }
      return tip;
    };
    const hide = () => {
      win.clearTimeout(timer);
      timer = 0;
      if (shown) warmUntil = Date.now() + WARM;
      shown = false;
      if (tip) { tip.hidden = true; tip.textContent = ''; }
    };
    const leave = () => {
      hide();
      if (giveBack) giveBack();
      giveBack = null;
      owner = null;
    };
    const show = () => {
      timer = 0;
      if (!owner || !owner.isConnected) { leave(); return; }
      const t = tipEl();
      t.textContent = owner.getAttribute('data-tip') || '';
      t.style.left = t.style.top = '0';
      t.hidden = false;
      const p = spot(owner.getBoundingClientRect(), { width: t.offsetWidth, height: t.offsetHeight }, { width: win.innerWidth, height: win.innerHeight });
      t.style.left = `${p.left}px`;
      t.style.top = `${p.top}px`;
      shown = true;
    };
    doc.addEventListener('pointerover', (e) => {
      const el = e.target && e.target.closest ? e.target.closest(TARGETS) : null;
      if (el === owner) return;
      if (owner) leave();
      if (!el || !page() || !el.getAttribute('title')) return;
      owner = el;
      giveBack = take(el);
      tipEl();
      timer = win.setTimeout(show, Date.now() < warmUntil ? QUICK : SLOW);
    });
    doc.addEventListener('pointerout', (e) => {
      if (owner && !(e.relatedTarget && owner.contains(e.relatedTarget))) leave();
    });
    doc.addEventListener('pointerdown', hide, true);
    doc.addEventListener('keydown', hide, true);
    doc.addEventListener('scroll', hide, true);
    return { leave };
  }

  return { TARGETS, TIP_CLASS, GAP, EDGE, SLOW, QUICK, WARM, spot, take, install };
}));
