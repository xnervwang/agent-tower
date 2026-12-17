// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A search's call row on a Claude Code or OpenCode page, as the Claude Code panel's new look draws a Grep's or a Glob's:
 * the pattern a part of its own, in the editor's monospaced font, and the words after it (the folder searched) a part of
 * the row's words like any other, so that claude-row-look.css can give the pattern weight 500 and the rest of the words
 * the panel's 400 and quiet ink (media/chat.js). The tests require this file; the page loads it as
 * window.ClaudeSearchRow before chat.js.
 *
 * isSearch(name) is whether a call of tool `name` is a search: Claude Code's Grep and Glob, OpenCode's grep and glob.
 * patternParts(said, input) splits a search row's words `said` into { pattern, rest }. The words are what
 * src/ui/view-model.js summarizeInput writes, the pattern then, where the call names a folder, two spaces, "in" and the
 * folder, as the page shows them; `input` is the call's input, its JSON text or the object. The pattern is the input's
 * where the words begin with it. Where they do not (the page made a path in it relative to the conversation's folder,
 * or the words keep only its first line or its first 200 characters) it is what comes before the folder's words, when
 * the call names a folder, else all of the words. null when the input gives no pattern.
 * paint(node, parts, doc) makes the row's words element `node` hold the pattern in a span.tool-pattern and the rest
 * after it, the folder's words ("in" and the folder) in a span.tool-folder after the two spaces before them; with no
 * parts, or an empty pattern, it gives back plain words. It leaves the node as it is when it already
 * holds those parts.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ClaudeSearchRow = factory();
}(typeof self !== 'undefined' ? self : this, () => {
  const SEARCHES = new Set(['grep', 'glob']);
  /* What summarizeInput puts between the pattern and the folder. */
  const IN = '  in ';

  const isSearch = (name) => SEARCHES.has(String(name || '').toLowerCase());

  function inputOf(input) {
    if (input && typeof input === 'object') return input;
    try {
      const o = JSON.parse(String(input || ''));
      return o && typeof o === 'object' ? o : null;
    } catch (_) {
      return null;
    }
  }

  function patternParts(said, input) {
    const words = String(said == null ? '' : said);
    const given = inputOf(input);
    if (!given || typeof given.pattern !== 'string') return null;
    if (words.startsWith(given.pattern)) return { pattern: given.pattern, rest: words.slice(given.pattern.length) };
    const folder = given.path || given.file_path || given.cwd;
    const at = folder ? words.lastIndexOf(IN) : -1;
    return at > 0 ? { pattern: words.slice(0, at), rest: words.slice(at) } : { pattern: words, rest: '' };
  }

  function paint(node, parts, doc) {
    if (!node) return;
    const first = node.firstElementChild;
    const had = !!first && first.classList.contains('tool-pattern');
    if (!parts || !parts.pattern) {
      if (had) node.textContent = node.textContent;
      return;
    }
    const rest = parts.rest || '';
    /* The folder's words, "in" and the folder, in a span.tool-folder the sheet puts in brackets, after the two spaces. */
    const folder = rest.startsWith(IN) ? rest.slice(2) : '';
    const tail = folder ? 2 : rest ? 1 : 0;
    if (had && first === node.firstChild && first.textContent === parts.pattern && node.childNodes.length === 1 + tail
      && node.textContent === parts.pattern + rest) return;
    const span = doc.createElement('span');
    span.className = 'tool-pattern';
    span.textContent = parts.pattern;
    if (folder) {
      const words = doc.createElement('span');
      words.className = 'tool-folder';
      words.textContent = folder;
      node.replaceChildren(span, doc.createTextNode(rest.slice(0, 2)), words);
    } else node.replaceChildren(span, ...(rest ? [doc.createTextNode(rest)] : []));
  }

  return { isSearch, patternParts, paint, IN };
}));
