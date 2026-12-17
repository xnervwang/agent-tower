// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tab through the row under the message box of a Claude Code or OpenCode page in the order the row is seen, as the
 * Claude Code panel's footer is gone through: its top line first, each line from the left. Where the box is narrow the
 * page puts the model's name (and the readings and the selection's pill that go with it) on a line over the buttons by
 * their flex order, so that the page's own order, which the browser's Tab follows, would start with the add button
 * under it. Tab from the typing and Tab or Shift+Tab on a part of the row then go by the row as seen; Shift+Tab on its
 * first part goes back to the typing, and Tab on its last part goes on as it would from the row's last part in the
 * page. While the row is seen in the page's order the browser's Tab is left alone, and so is a Tab the page has taken
 * (a suggestion taken into the box, Shift+Tab moving the permission mode on). A Codex page keeps the browser's.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.ClaudeFooterTab = api;
    if (root.document) api.follow(root.document);
  }
}(typeof self !== 'undefined' ? self : this, () => {
  const REACHED = 'button, select, summary, input, a[href], [tabindex]';
  /* Parts whose middles are this close are on one line. */
  const LINE = 8;

  /*
   * The keys of `parts` ({ key, top, height, left }) in the order they are seen: by line, top to bottom, each line left
   * to right.
   */
  function seenOrder(parts) {
    const lines = [];
    for (const p of [...parts].sort((a, b) => (a.top + a.height / 2) - (b.top + b.height / 2))) {
      const mid = p.top + p.height / 2;
      const last = lines[lines.length - 1];
      if (last && mid - last.mid <= LINE) last.parts.push(p); else lines.push({ mid, parts: [p] });
    }
    return lines.flatMap((l) => l.parts.sort((a, b) => a.left - b.left).map((p) => p.key));
  }

  /*
   * Where Tab (Shift+Tab with `back`) goes from `at`, the index of the part with the focus in `seen` (-1 for the typing):
   * { to: index } for a part of the row, { to: -1 } for the typing, { last: true } past the row's last part, or null
   * where the browser's own Tab is to go: the row seen in the page's order `dom`, or Shift+Tab from the typing.
   */
  function step(seen, dom, at, back) {
    if (seen.length !== dom.length || seen.every((k, i) => k === dom[i])) return null;
    if (at < 0 && back) return null;
    const to = at + (back ? -1 : 1);
    if (to >= seen.length) return { last: true };
    return { to: Math.max(-1, to) };
  }

  /* The parts of row `tools` the keyboard reaches, in the page's order. */
  function reached(tools) {
    return [...tools.querySelectorAll(REACHED)].filter((e) => !e.disabled && e.tabIndex >= 0 && e.type !== 'file' && !e.closest('[hidden]')
      && e.getClientRects().length > 0 && e.getBoundingClientRect().width > 0);
  }

  /* Listens on `doc` for Tab on the typing and the row. */
  function follow(doc) {
    doc.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.key !== 'Tab' || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      if (!doc.body || doc.body.dataset.agent === 'Codex') return;
      const tools = doc.getElementById('tools');
      const input = doc.getElementById('input');
      const now = doc.activeElement;
      if (!tools || !input || (now !== input && !tools.contains(now))) return;
      const dom = reached(tools);
      const seen = seenOrder(dom.map((el, key) => { const b = el.getBoundingClientRect(); return { key, top: b.top, height: b.height, left: b.left }; }));
      const at = now === input ? -1 : seen.indexOf(dom.indexOf(now));
      if (now !== input && at < 0) return;
      const go = step(seen, dom.map((_, i) => i), at, e.shiftKey);
      if (!go) return;
      if (go.last) { dom[dom.length - 1].focus(); return; }
      e.preventDefault();
      (go.to < 0 ? input : dom[seen[go.to]]).focus();
    });
  }

  return { seenOrder, step, follow };
}));
