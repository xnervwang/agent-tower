// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The coloured dot Codex's page draws before a sub-agent's name: in the head of the sub-agent's page and on its line in
 * the conversation that started it; the agent map's card has none, as on Codex's. Codex picks it by the sub-agent's
 * thread id, the same id giving the same dot everywhere: a hash of the id (each character's code added to 31 times the
 * sum so far, kept under 2^31 - 1) taken modulo the 28 entries of its list. Its entries are ten colour families in
 * several shapes, each a gradient from a lighter to a deeper tone, with a dark ring on a dark theme.
 *
 * The dot here is drawn as a round mark in the entry's colours, not with Codex's own pictures: the same id gets the
 * same family Codex gives it, and two ids Codex draws in two shapes of one family look alike here.
 *
 * Loaded as window.CodexDots before codex-chrome.js and codex-timeline.js; the tests require the logic.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CodexDots = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The colour families: the gradient's two tones and the ring on a dark theme. */
  const FAMILIES = Object.freeze({
    apricot: ['#FFB455', '#FF9C2C', '#CE7D32'],
    bloom: ['#F886B7', '#EE569F', '#A92F66'],
    'clear-sky': ['#7CB6FF', '#3689EB', '#13194D'],
    'coral-pop': ['#FF6C6F', '#FA6062', '#891919'],
    lagoon: ['#75D9E9', '#1895AA', '#033F43'],
    'lilac-mist': ['#CDBDEA', '#9E90BF', '#3E214B'],
    seafoam: ['#91E8C7', '#42BA96', '#1A5B40'],
    sprout: ['#A9E597', '#7DCC60', '#11500A'],
    sunbeam: ['#FFE742', '#FFCD0F', '#A07E20'],
    wisteria: ['#B99EF8', '#A47AF5', '#45105B'],
  });
  /* Codex's 28 entries in its order, each by the family whose colours it is drawn in. */
  const ENTRIES = Object.freeze(['apricot', 'bloom', 'clear-sky', 'coral-pop', 'lagoon', 'lilac-mist', 'seafoam', 'sprout', 'sunbeam', 'wisteria',
    'sunbeam', 'apricot', 'coral-pop', 'bloom', 'wisteria', 'clear-sky', 'seafoam', 'lagoon', 'lilac-mist', 'apricot',
    'coral-pop', 'bloom', 'wisteria', 'clear-sky', 'sprout', 'seafoam', 'lagoon', 'lilac-mist']);

  /* The entry Codex gives `seed`: 0 to 27. */
  function dotIndex(seed) {
    const s = String(seed == null ? '' : seed);
    let n = 0;
    for (let i = 0; i < s.length; i++) n = (31 * n + s.charCodeAt(i)) % 0x7fffffff;
    return n % ENTRIES.length;
  }
  /* The dot of `seed`: { index, family, from, to, ring }. */
  function dotOf(seed) {
    const index = dotIndex(seed);
    const family = ENTRIES[index];
    const [from, to, ring] = FAMILIES[family];
    return { index, family, from, to, ring };
  }
  /* A span drawing the dot of `seed`, `size` pixels across, made with `doc` (the page's document). */
  function dotEl(doc, seed, size = 14) {
    const d = dotOf(seed);
    const e = doc.createElement('span');
    e.className = 'cx-dot';
    e.setAttribute('aria-hidden', 'true');
    e.dataset.dot = String(d.index);
    e.dataset.family = d.family;
    e.style.setProperty('--cx-dot-from', d.from);
    e.style.setProperty('--cx-dot-to', d.to);
    e.style.setProperty('--cx-dot-ring', d.ring);
    e.style.setProperty('--cx-dot-size', `${size}px`);
    return e;
  }

  return { FAMILIES, ENTRIES, dotIndex, dotOf, dotEl };
}));
