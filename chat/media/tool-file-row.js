// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A file's call row on a Claude Code or OpenCode page (a Read, an Edit, a Write, a NotebookEdit) as the Claude Code
 * panel's new look draws it, for the chat page (media/chat.js, which wires it to its rows; tool-file-row.css lays it
 * out). The tests require this file; the page loads it as window.ToolFileRow before chat.js.
 *
 * - The tool's name and the file's name are one run of words (lead), so that the file's name is never cut: too long for
 *   the row, it wraps under the tool's name.
 * - The folder's words sit in an isolate inside its box (folderBox), so that the box can cut them at their start while
 *   the slashes, dots and brackets at either end stay where the path has them. Its hover is the folder (paintFolder).
 * - A file outside the conversation's folders has its folder written from the root (isWhole): the row shows the whole
 *   of it, under the name, as the panel shows such a folder.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ToolFileRow = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* Puts the row's `name` and `summary` into a span.tool-lead where `name` is, and gives it back. */
  function lead(name, summary, doc) {
    const box = doc.createElement('span');
    box.className = 'tool-lead';
    name.before(box);
    box.append(name, summary);
    return box;
  }

  /* Gives the folder's box `dir` a span with a bdi in it, and gives back the bdi, which holds the folder's words. */
  function folderBox(dir, doc) {
    const cut = doc.createElement('span');
    const words = doc.createElement('bdi');
    cut.append(words);
    dir.replaceChildren(cut);
    return words;
  }

  /* Whether `shown`, the path as the row names the file, is the file's own `path` written from the root: the file is
     outside the conversation's folders, which the row leaves out of a path inside them. */
  function isWhole(path, shown) {
    const p = typeof path === 'string' ? path : '';
    return !!p && p === shown && /^(?:[\\/]|[A-Za-z]:[\\/])/.test(p);
  }

  /* Writes `folder` in the folder's box `dir`, its words in `words` (folderBox): the hover is the folder, and data-whole
     marks one written from the root (isWhole), which may break after each slash that ends a folder's name, as the panel
     breaks it. */
  function paintFolder(dir, words, folder, whole) {
    const f = typeof folder === 'string' ? folder : '';
    const all = !!f && whole === true;
    if (words.textContent !== f || dir.hasAttribute('data-whole') !== all) {
      if (!all) words.textContent = f;
      else {
        const doc = words.ownerDocument;
        const parts = f.split(/(?<=[^\\/][\\/])(?=.)/);
        words.replaceChildren(...parts.flatMap((p, i) => {
          if (!i) return [p];
          const wbr = doc.createElement('wbr');
          wbr.setAttribute('aria-hidden', 'true');
          return [wbr, p];
        }));
      }
    }
    if (f) { if (dir.title !== f) dir.title = f; } else dir.removeAttribute('title');
    dir.toggleAttribute('data-whole', all);
  }

  return { lead, folderBox, isWhole, paintFolder };
}));
