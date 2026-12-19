// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which rows a Claude Code page's model menu lists, and in which order, as the Claude Code panel's menu lists them:
 * the models the program offers, those whose name or line says they are an alias last, then the models the program
 * lists as ones the account cannot use (its initialize answer's unavailable_models), which the menu draws locked. The
 * rows the program marks `overflow` fold into one "More models" row while each side keeps two rows that are not
 * `disabled`; the row the menu checks and the one the settings name never fold. The fold is worked out as the menu
 * opens and kept until it closes; the More models row opens it, the folded rows then after it.
 *
 *   ALIAS                    the words that make a row an alias's: "alias" or "aliases" as a word, in its name or line
 *   menuOrder(list)          `list`, the page's rows ({ id, name, description, unavailable }), in the menu's order
 *   foldOf(rows, kept)       the ids of the rows of `rows` that fold, as a Set: those marked overflow whose id is not
 *                            one of `kept`, when they and the rest each have two rows not marked disabled; else none
 *   shownOf(rows, folded, open)
 *                            { before, more, after }: the rows over the More models row, whether there is one, and
 *                            the rows after it, the folded ones while it is `open`, none while it is shut
 *   MORE_NAME                the More models row's words
 *   moreLabel(open)          its name for a screen reader, "More models, expanded" or "More models, collapsed"
 *   OPEN_LEAST               the least the list keeps of its height while the folded rows are shown
 *   openScroll(o)            how far the list scrolls once the folded rows are shown, so that the More models row is
 *                            near its top with the row over it in sight: `o` is { listHeight, above, moreTop, listTop },
 *                            the list's height, the height of the row over the More models row and the tops of the
 *                            two
 *   tellsReader(platform, onCombobox)
 *                            whether the page says the More models row's new state to a screen reader as it opens or
 *                            folds: not on Linux while the keys are on the combobox that names the lit row, where the
 *                            reader says the row's new name itself
 *   lockIcon(doc)            the lock a locked row has where a checked row has its check, as an <svg> of `doc`
 *
 * No DOM but lockIcon()'s document, so the tests can require it. The pages load it as window.ClaudeModelMore.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeModelMore = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const ALIAS = /\balias(?:es)?\b/i;
  const MORE_NAME = 'More models';
  const OPEN_LEAST = '15em';
  /* While the list is more than this many rows high, the row over the More models row stays in sight with this gap
     over it; else the More models row is this far under the list's top. */
  const ROWS_HIGH = 5;
  const ABOVE_GAP = 6;
  const TOP_GAP = 16;
  const SVG_NS = 'http://www.w3.org/2000/svg';
  /* The Claude Code panel's Lock icon, drawn on its 20-unit grid and shown in the 16 units round its middle. */
  const LOCK = Object.freeze({
    view: '2 2 16 16',
    paths: Object.freeze([
      'M6.625 6.625L6.625 6C6.625 4.136 8.136 2.625 10 2.625C11.864 2.625 13.375 4.136 13.375 6L13.375 6.625',
      'M13.175 6.625L6.825 6.625C5.704 6.625 5.144 6.625 4.717 6.842C4.34 7.034 4.034 7.34 3.842 7.717C3.625 8.144 3.625 8.704 3.625 9.825L3.625 13.175C3.625 14.295 3.625 14.855 3.842 15.283C4.034 15.659 4.34 15.965 4.717 16.157C5.144 16.375 5.704 16.375 6.825 16.375L13.175 16.375C14.295 16.375 14.855 16.375 15.283 16.157C15.659 15.965 15.965 15.659 16.157 15.283C16.375 14.855 16.375 14.295 16.375 13.175L16.375 9.825C16.375 8.704 16.375 8.144 16.157 7.717C15.965 7.34 15.659 7.034 15.283 6.842C14.855 6.625 14.295 6.625 13.175 6.625Z',
    ]),
    dot: Object.freeze({ cx: 10, cy: 10.5, r: 1.25 }),
    line: Object.freeze({ x1: 10, y1: 11.25, x2: 10, y2: 12.625 }),
  });

  const isAlias = (m) => ALIAS.test(`${(m && m.name) || ''} ${(m && m.description) || ''}`);
  function menuOrder(list) {
    const rows = Array.isArray(list) ? list.filter(Boolean) : [];
    const offered = rows.filter((m) => m.unavailable !== true);
    return [...offered.filter((m) => !isAlias(m)), ...offered.filter(isAlias), ...rows.filter((m) => m.unavailable === true)];
  }

  function foldOf(rows, kept) {
    const all = Array.isArray(rows) ? rows : [];
    const keep = Array.isArray(kept) ? kept : [];
    const folds = all.filter((m) => m.overflow === true && !keep.includes(m.id));
    const rest = all.filter((m) => !folds.includes(m));
    const enough = [folds, rest].every((g) => g.filter((m) => m.disabled !== true).length >= 2);
    return new Set(enough ? folds.map((m) => m.id) : []);
  }

  function shownOf(rows, folded, open) {
    const all = Array.isArray(rows) ? rows : [];
    const out = folded instanceof Set ? folded : new Set();
    if (!all.some((m) => out.has(m.id))) return { before: all, more: false, after: [] };
    return { before: all.filter((m) => !out.has(m.id)), more: true, after: open ? all.filter((m) => out.has(m.id)) : [] };
  }

  const moreLabel = (open) => `${MORE_NAME}, ${open ? 'expanded' : 'collapsed'}`;

  function openScroll({ listHeight = 0, above = 0, moreTop = 0, listTop = 0 } = {}) {
    const gap = listHeight > ROWS_HIGH * above ? above + ABOVE_GAP : TOP_GAP;
    return moreTop - listTop - gap;
  }

  const tellsReader = (platform, onCombobox) => !(String(platform || '').startsWith('Linux') && onCombobox);

  function lockIcon(doc) {
    const svg = doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'model-lock');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('viewBox', LOCK.view);
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.25');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of LOCK.paths) {
      const p = doc.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', d);
      svg.append(p);
    }
    const dot = doc.createElementNS(SVG_NS, 'circle');
    for (const [k, v] of Object.entries(LOCK.dot)) dot.setAttribute(k, String(v));
    dot.setAttribute('fill', 'currentColor');
    dot.setAttribute('stroke', 'none');
    const line = doc.createElementNS(SVG_NS, 'line');
    for (const [k, v] of Object.entries(LOCK.line)) line.setAttribute(k, String(v));
    svg.append(dot, line);
    return svg;
  }

  return { ALIAS, MORE_NAME, OPEN_LEAST, LOCK, menuOrder, foldOf, shownOf, moreLabel, openScroll, tellsReader, lockIcon };
}));
