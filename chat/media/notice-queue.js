// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The notices over the message box of a Claude Code or OpenCode page that take turns, as Claude Code's panel queues its
 * banners: of those up at once only one shows, the first by rank (an answer to what the user just did, then an error, a
 * warning, any other notice), the latest first within a rank; one that comes up above "normal" is shown at once, and a
 * "normal" one waits behind the one shown. The one shown has "N of M" with a caret before its close button, titled Next
 * notice, which shows the next one, after the last the first. A notice that always shows (the folder's trust line) is
 * not one of them.
 *
 * The pure part, for the tests and the page: added(q, notice), removed(q, id), next(q), shown(q), pager(q). The page
 * loads this file as window.NoticeQueue before chat.js, which makes the page's queue with forPage({ el, icon }); a part
 * of the page with a notice of its own over the box takes its turn in the same one, forPage() once chat.js has made it:
 *   put(node, rank, news, before)   node takes its turn with `rank`; `news`, what it says now, puts it first of its rank
 *                                   again when it changes; the pager goes in before `before`, its close button
 *   drop(node)                      node is no longer up
 * create({ el, icon }) makes a queue of its own.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.NoticeQueue = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* Lowest first; a rank not named here counts as "normal". */
  const RANKS = Object.freeze(['normal', 'warning', 'error', 'answer']);
  const TITLE = 'Next notice';
  const EMPTY = Object.freeze({ notices: [], chosen: undefined });

  const rankOf = (n) => Math.max(0, RANKS.indexOf(n && n.rank));
  const listOf = (q) => (q && Array.isArray(q.notices) ? q.notices : []);
  /* The place of the notice shown: the one chosen, or the first. */
  const at = (q) => Math.max(0, listOf(q).findIndex((n) => n.id === (q && q.chosen)));

  /* `q` with `notice` { id, rank } up: first of its rank, and shown when it ranks above "normal". */
  function added(q, notice) {
    const rest = listOf(q).filter((n) => n.id !== notice.id);
    const notices = [notice, ...rest].sort((a, b) => rankOf(b) - rankOf(a));
    return { notices, chosen: rankOf(notice) === 0 ? q && q.chosen : undefined };
  }
  /* `q` without the notice `id`; the one shown stays shown, or the first is shown when it was that one. */
  function removed(q, id) {
    return { notices: listOf(q).filter((n) => n.id !== id), chosen: q && q.chosen };
  }
  /* `q` showing the notice after the one shown, the first after the last. */
  function next(q) {
    const list = listOf(q);
    if (!list.length) return EMPTY;
    return { notices: list, chosen: list[(at(q) + 1) % list.length].id };
  }
  /* The id of the notice shown, or undefined with none up. */
  function shown(q) {
    const list = listOf(q);
    return list.length ? list[at(q)].id : undefined;
  }
  /* The button on the notice shown while more than one is up: its words, the name a screen reader gives it, and its
     title; null with one or none. */
  function pager(q) {
    const list = listOf(q);
    if (list.length < 2) return null;
    const text = `${at(q) + 1} of ${list.length}`;
    return { text, label: `${text}, next notice`, title: TITLE };
  }

  function create({ el, icon }) {
    let q = EMPTY;
    let seq = 0;
    /* node -> { id, rank, news, before } */
    const up = new Map();
    let pagerEl = null;
    function pagerNode() {
      if (pagerEl) return pagerEl;
      pagerEl = el('div', 'next-notice');
      const b = el('button', 'next-notice-btn');
      b.type = 'button';
      b.title = TITLE;
      b.append(el('span', 'next-notice-words'), icon('chevron-right'));
      /* A press keeps the focus where it was, as on Claude Code's panel; a click shows the next one. */
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', () => {
        const had = document.activeElement === b;
        q = next(q);
        paint();
        if (had && pagerEl.isConnected) b.focus();
      });
      pagerEl.append(b);
      return pagerEl;
    }
    function paint() {
      const id = shown(q);
      let front = null;
      for (const [node, n] of up) {
        const on = n.id === id;
        node.classList.toggle('notice-waits', !on);
        if (on) front = { node, n };
      }
      const p = pager(q);
      if (!front || !p) { if (pagerEl) pagerEl.remove(); return; }
      const box = pagerNode();
      const b = box.firstChild;
      b.querySelector('.next-notice-words').textContent = p.text;
      b.setAttribute('aria-label', p.label);
      const before = front.n.before && front.n.before.parentNode === front.node ? front.n.before : null;
      if (box.parentNode !== front.node || box.nextSibling !== before) front.node.insertBefore(box, before);
    }
    function put(node, rank, news, before) {
      if (!node) return;
      const was = up.get(node);
      const r = RANKS.includes(rank) ? rank : 'normal';
      const said = typeof news === 'string' ? news : '';
      if (was && was.rank === r && was.news === said) { was.before = before || null; paint(); return; }
      if (was) q = removed(q, was.id);
      const n = { id: `n${++seq}`, rank: r, news: said, before: before || null };
      up.set(node, n);
      q = added(q, { id: n.id, rank: r });
      paint();
    }
    function drop(node) {
      const was = node && up.get(node);
      if (!was) return;
      up.delete(node);
      node.classList.remove('notice-waits');
      q = removed(q, was.id);
      paint();
    }
    return { put, drop };
  }

  /* The page's queue: made the first time with `deps`, and the same one after. */
  let own = null;
  function forPage(deps) {
    if (!own && deps) own = create(deps);
    return own;
  }

  return { RANKS, TITLE, added, removed, next, shown, pager, create, forPage };
}));
