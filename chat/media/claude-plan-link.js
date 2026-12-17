// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The "plan" of a Claude Code page's row that writes or edits Claude's plan file (chat.js ownRow, entry.planFile), as
 * the Claude Code panel's new look draws that name: a link of its own in the row's head, which the keyboard reaches on
 * its own, and whose tip, the plan file's path (claude-file-name-link.js tipOf), also shows while the keys put the
 * focus on it. claude-plan-link.css draws it, dotted at rest.
 *
 *   paint(entry, agent)   on a Claude Code page, gives a plan file's row's linked name (entry.summary, `file-link`) the
 *                         role of a link and a place in the tab order (PLAN); takes them away again from a name that is
 *                         no longer one; touches nothing on a name it never marked
 *   linkKey(e)            for a keydown in the log: true when it is on such a name, which it then handles as a link:
 *                         Enter opens it as a click does, and no key goes to the row's head
 *   tipSpot(target, tip, view)  where the tip goes (left, top), as the panel places a tip: 6px under the name, or over it
 *                         when there is no room under it; centred on the name, kept 8px inside the page
 *   keyTips({ doc, el, root })  shows the tip of such a name half a second after the keys put the focus on it, in a box
 *                         drawn as the page's other tips (claude-place-tip.css .cc-place-tip); it goes with the focus,
 *                         any key, a press of the pointer, a scroll, and ten seconds after it showed
 *
 * The tests require this file; the page loads it as window.ClaudePlanLink before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudePlanLink = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The attribute on such a name while this file made it a link. */
  const PLAN = 'data-plan-link';
  /* The panel's tip: how long before it shows, how long one the keys showed stays, its gap from the name, and the room
     it keeps from the page's edges. */
  const TIP_WAIT = 500;
  const TIP_KEPT = 10000;
  const GAP = 6;
  const EDGE = 8;

  function paint(entry, agent) {
    const name = entry && entry.summary;
    if (!name || !name.classList) return;
    const on = agent === 'Claude Code' && entry.planFile === true && name.classList.contains('file-link');
    if (on) {
      if (name.getAttribute('role') !== 'link') name.setAttribute('role', 'link');
      if (name.getAttribute('tabindex') !== '0') name.setAttribute('tabindex', '0');
      if (!name.hasAttribute(PLAN)) name.setAttribute(PLAN, '');
      return;
    }
    if (!name.hasAttribute(PLAN)) return;
    name.removeAttribute(PLAN);
    name.removeAttribute('role');
    name.removeAttribute('tabindex');
  }

  function linkKey(e) {
    const t = e && e.target;
    if (!t || !t.hasAttribute || !t.hasAttribute(PLAN)) return false;
    if (e.key === 'Enter') {
      e.preventDefault();
      t.click();
    }
    return true;
  }

  /* `target` and `tip` are rectangles ({ left, top, right, bottom } and { width, height }), `view` the page's size. */
  function tipSpot(target, tip, view) {
    const left = Math.max(EDGE, Math.min((target.left + target.right - tip.width) / 2, view.width - EDGE - tip.width));
    const under = target.bottom + GAP;
    const over = target.top - GAP - tip.height;
    const top = under + tip.height <= view.height - EDGE || over < EDGE ? under : over;
    return { left, top };
  }

  function keyTips({ doc, el, root }) {
    const view = doc.defaultView;
    const box = el('div', 'cc-place-tip plan-link-tip');
    box.setAttribute('aria-hidden', 'true');
    box.hidden = true;
    doc.body.append(box);
    let wait = 0;
    let kept = 0;
    const hide = () => {
      view.clearTimeout(wait);
      view.clearTimeout(kept);
      wait = 0;
      kept = 0;
      box.hidden = true;
    };
    const show = (name) => {
      const words = name.getAttribute('title') || '';
      if (!words || doc.activeElement !== name) return;
      box.textContent = words;
      box.hidden = false;
      const at = tipSpot(name.getBoundingClientRect(), box.getBoundingClientRect(), { width: view.innerWidth, height: view.innerHeight });
      box.style.left = `${at.left}px`;
      box.style.top = `${at.top}px`;
      kept = view.setTimeout(hide, TIP_KEPT);
    };
    root.addEventListener('focusin', (e) => {
      hide();
      const t = e.target;
      if (!t || !t.hasAttribute || !t.hasAttribute(PLAN) || !t.matches(':focus-visible')) return;
      wait = view.setTimeout(() => show(t), TIP_WAIT);
    });
    root.addEventListener('focusout', hide);
    root.addEventListener('keydown', hide, true);
    root.addEventListener('pointerdown', hide, true);
    root.addEventListener('scroll', hide, true);
    return { box, hide };
  }

  return { paint, linkKey, tipSpot, keyTips, PLAN, TIP_WAIT, TIP_KEPT };
}));
