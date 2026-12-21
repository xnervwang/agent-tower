// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a long word in a reply may break, on a Claude Code or an OpenCode page, as the Claude Code panel lets its text
 * break: a word, a run of text between white space, longer than LONG characters (and at most MOST) gets a <wbr>, which
 * a screen reader skips, before a ".", after any of - _ / \ ? & = not followed by another "/", and between a small and
 * a capital letter, each with at least five of the word's characters still after it. So a table of long snake_case or
 * path-like words wraps in its cells rather than growing many times as wide as the reply; a shorter word gets none, so
 * the full stop that ends a sentence does not start a line of its own. A code block keeps its own lines (media/chat.js
 * codeLines).
 *
 * media/chat.js renderMarkdown calls apply(target) after markdown-it has drawn a reply. The tests require this file;
 * the page loads it as window.ClaudeWordBreaks before chat.js.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ClaudeWordBreaks = factory();
}(typeof self !== 'undefined' ? self : this, () => {
  const LONG = 24;
  const MOST = 500;
  const CUT = /(?=.{5})(?:(?<=.)(?=\.)|(?<=.[-_/\\?&=])(?!\/)|(?<=[a-z])(?=[A-Z]))/;
  const HAS_LONG = new RegExp(`\\S{${LONG + 1}}`);

  /* The parts `text` breaks into, one part when it does not break. CUT is tried on one word at a time, so that its
     look-behind and its five characters after a break stay inside the word. */
  function partsOf(text) {
    const s = String(text == null ? '' : text);
    if (!HAS_LONG.test(s)) return [s];
    const parts = [''];
    /* The words are at the even places, the white space between them at the odd. */
    s.split(/(\s+)/).forEach((piece, i) => {
      const cut = i % 2 === 0 && piece.length > LONG && piece.length <= MOST ? piece.split(CUT) : [piece];
      parts[parts.length - 1] += cut[0];
      for (let k = 1; k < cut.length; k++) parts.push(cut[k]);
    });
    return parts;
  }

  /* Puts the breaks into every text node under `root` that is not inside a <pre>; returns how many it added. */
  function apply(root) {
    const doc = root && root.ownerDocument;
    if (!doc || typeof doc.createTreeWalker !== 'function') return 0;
    const walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
    const nodes = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.parentElement && n.parentElement.closest('pre')) continue;
      if (HAS_LONG.test(n.nodeValue)) nodes.push(n);
    }
    let added = 0;
    for (const n of nodes) {
      const parts = partsOf(n.nodeValue);
      if (parts.length < 2) continue;
      const frag = doc.createDocumentFragment();
      parts.forEach((p, i) => {
        if (i > 0) {
          const w = doc.createElement('wbr');
          w.setAttribute('aria-hidden', 'true');
          frag.appendChild(w);
          added++;
        }
        frag.appendChild(doc.createTextNode(p));
      });
      n.parentNode.replaceChild(frag, n);
    }
    return added;
  }

  return { LONG, MOST, partsOf, apply };
}));
