// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a rule's name is shortened in what the second answer of Claude Code's request card allows, as the Claude Code
 * panel's new look shortens it, for the chat page (media/chat.js, P.allowLabel's parts, whose words
 * media/claude-name-breaks.js then breaks). The tests require this file; the page loads it as window.ClaudeRuleName
 * before chat.js.
 *
 * Lengths are counted in UTF-16 code units, and a cut never splits a surrogate pair: the end kept loses the half of a
 * pair it would cut.
 * - A rule on a whole tool is named by the tool, whole.
 * - A rule's content of up to 64 units is shown whole; a longer one keeps its first 28 units and its last 22, with
 *   " … " between them.
 * - A command prefix `x:*` is shown as `x *`, its x kept whole up to 128 units and otherwise cut to its first 64 and
 *   last 64 with "…" between them.
 * A name shown shortened has what it stands for as its tooltip (`title`).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeRuleName = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const WHOLE_MAX = 64;
  const HEAD = 28;
  const TAIL = 22;
  const GAP = ' … ';
  const PREFIX_SIDE = 64;

  /* The first `n` units of `s`, less a high surrogate left at its end. */
  function head(s, n) {
    if (s.length <= n) return s;
    const t = s.slice(0, n);
    const c = t.charCodeAt(n - 1);
    return c >= 0xd800 && c <= 0xdbff ? t.slice(0, -1) : t;
  }
  /* The last `n` units of `s`, less a low surrogate left at its start. */
  function tail(s, n) {
    if (s.length <= n) return s;
    const t = s.slice(-n);
    const c = t.charCodeAt(0);
    return c >= 0xdc00 && c <= 0xdfff ? t.slice(1) : t;
  }
  /* `s` whole when it is `front` + `back` units or shorter, else its first `front` and last `back` units with `gap`
     between them. */
  function middleCut(s, front, back, gap) {
    return s.length <= front + back ? s : `${head(s, front)}${gap}${tail(s, back)}`;
  }

  /* The name of a rule on tool `tool` with content `content` ('' for the whole tool), both on one line already:
     { label, title? }, `title` the name in full when `label` shortens it. */
  function ruleName(tool, content) {
    const t = String(tool == null ? '' : tool);
    const c = String(content == null ? '' : content);
    if (!c) return { label: t };
    const prefix = /^(.+):\*$/.exec(c);
    const full = prefix ? `${prefix[1]} *` : c;
    const label = prefix ? `${middleCut(prefix[1], PREFIX_SIDE, PREFIX_SIDE, '…')} *`
      : c.length <= WHOLE_MAX ? c : middleCut(c, HEAD, TAIL, GAP);
    return label === full ? { label } : { label, title: full };
  }

  return { ruleName, middleCut, WHOLE_MAX, HEAD, TAIL, GAP, PREFIX_SIDE };
}));
