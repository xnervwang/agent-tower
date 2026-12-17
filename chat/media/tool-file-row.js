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
 * - On a Claude Code page, a Read's, an Edit's, a Write's or a NotebookEdit's path with a "./" or "../" segment or two
 *   separators in a row is written as it is, from its start (keepsWhole), rather than cut to the conversation's folder
 *   or tidied, as the panel writes such a path.
 * - On a Claude Code page, a character in the folder that turns the direction of the text around it is written as its
 *   escape, \u202E, and any other character that does not show as its code, \u{200B} (visible()), each in a box of its
 *   own (paintFolder's `odd`), as the panel writes them, so that the folder cannot read as another one.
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

  /* The calls whose row names a file by its path, which keepsWhole() is for. */
  const PATH_CALLS = new Set(['Read', 'Edit', 'Write', 'NotebookEdit']);
  /* A "./" or "../" segment, or two separators in a row after the path's first character. */
  const UNTIDY = /(^|[\\/])\.\.?[\\/]|.[\\/]{2}/;
  /* Whether the row of call `name` writes its file's `path` as it is, from its start, rather than inside the
     conversation's folder: a path that is not tidy (UNTIDY). */
  function keepsWhole(name, path) {
    return PATH_CALLS.has(name) && typeof path === 'string' && UNTIDY.test(path);
  }

  /* The characters that turn the direction of the text around them, which `odd` writes as escapes. */
  const TURNS = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
  /* `text` with each character that turns the direction of the text around it written as its escape, \u202E. */
  function escaped(text) {
    return String(text).replace(TURNS, (c) => `\\u${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`);
  }

  /* A character that does not show: a control, format or ignorable one, or a separator of lines or paragraphs. */
  const UNSEEN = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2028\u2029]/u;
  /* Such a character, or an emoji whose joiners, tags and selectors are part of it and stay (the first group). */
  const UNSEEN_OR_EMOJI = /(^\u{1F3F4}\u{E0067}\u{E0062}(?:\u{E0065}\u{E006E}\u{E0067}|\u{E0073}\u{E0063}\u{E0074}|\u{E0077}\u{E006C}\u{E0073})\u{E007F}$|\p{Extended_Pictographic}(?:\uFE0E|[\uFE0F\u{1F3FB}-\u{1F3FF}]?(?:\u200D(?=\p{Extended_Pictographic}))?)|^[#*0-9]\uFE0F(?=\u20E3$))|[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2028\u2029]/gu;
  /* `text` with each character that does not show made visible, as the Claude Code panel writes a folder: a new line,
     a tab, Esc, the other C0 controls and DEL as their control pictures (U+2424, U+2409, U+241B, U+2400 on, U+2421),
     the rest as their code in braces, \u{200B}; an emoji keeps its joiners and selectors. A character that turns the
     direction of the text is already its escape (escaped()). */
  function visible(text) {
    const t = String(text);
    if (!UNSEEN.test(t)) return t;
    const swap = (part) => part.replace(UNSEEN_OR_EMOJI, (m, kept) => {
      if (kept !== undefined) return m;
      const c = m.codePointAt(0) || 0;
      if (c === 10) return '\u2424';
      if (c === 9) return '\u2409';
      if (c === 27) return '\u241B';
      if (c < 32) return String.fromCodePoint(0x2400 + c);
      if (c === 127) return '\u2421';
      return `\\u{${c.toString(16).toUpperCase()}}`;
    });
    if (typeof Intl === 'undefined' || typeof Intl.Segmenter !== 'function') return swap(t);
    let out = '';
    for (const { segment } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(t)) out += swap(segment);
    return out;
  }
  /* An escape the folder boxes: one of a character that turns the direction of the text, <U+XXXX> or \u{XXXX}. */
  const ODD_ESCAPE = /(\\u(?:061C|200[EF]|202[A-E]|206[6-9])|<U\+[0-9A-F]{4,5}>|\\u\{[0-9A-F]+\})/;
  /* How many escapes a folder boxes at most; those after them are plain words. */
  const BOXES_MAX = 200;
  /* The runs of folder `f`, the words between its escapes (ODD_ESCAPE) and the escapes, alternately, the BOXES_MAX
     escapes after the first kept in the last run of words. */
  function folderRuns(f) {
    const runs = f.split(ODD_ESCAPE);
    if (runs.length > BOXES_MAX * 2) runs.push(runs.splice(BOXES_MAX * 2).join(''));
    return runs;
  }

  /* Writes `folder` in the folder's box `dir`, its words in `words` (folderBox): the hover is the folder, and data-whole
     marks one written from its start (isWhole, keepsWhole), which may break after each separator that ends a folder's
     name and has a name after it, as the panel breaks it. With `odd` (a Claude Code page) each character of the folder
     that turns the direction of the text around it is its escape, and each other character that does not show is
     visible (visible()), every escape in a span of its own (ODD_ESCAPE), in the words and the hover alike. */
  function paintFolder(dir, words, folder, whole, odd) {
    const raw = typeof folder === 'string' ? folder : '';
    const f = odd === true ? visible(escaped(raw)) : raw;
    const all = !!f && whole === true;
    const boxes = odd === true && ODD_ESCAPE.test(f);
    if (words.textContent !== f || dir.hasAttribute('data-whole') !== all || !!words.querySelector('[data-odd]') !== boxes) {
      if (!all && !boxes) words.textContent = f;
      else {
        const doc = words.ownerDocument;
        const wbr = () => { const b = doc.createElement('wbr'); b.setAttribute('aria-hidden', 'true'); return b; };
        const runs = boxes ? folderRuns(f) : [f];
        words.replaceChildren(...runs.flatMap((r, k) => {
          if (k % 2 === 0) {
            const parts = all ? r.split(/(?<=[^\\/][\\/])(?=[^\\/])/) : [r];
            return parts.flatMap((p, i) => (!p ? [] : i ? [wbr(), p] : [p]));
          }
          const box = doc.createElement('span');
          box.setAttribute('data-odd', '');
          box.textContent = r;
          return all ? [wbr(), box, wbr()] : [box];
        }));
      }
    }
    if (f) { if (dir.title !== f) dir.title = f; } else dir.removeAttribute('title');
    dir.toggleAttribute('data-whole', all);
  }

  return { lead, folderBox, isWhole, keepsWhole, escaped, visible, folderRuns, BOXES_MAX, paintFolder };
}));
