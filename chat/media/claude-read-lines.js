// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The lines a Claude Code Read reads, on its row, as the Claude Code panel's new look writes them (claude-read-lines.css
 * draws them), and the lines an OpenCode read got, at its row's right in the same words. The page writes them in chat.js's fill(); the tests require this file; the page loads it as
 * window.ClaudeReadLines before chat.js.
 *
 * - After the file's name, the range the call asked for, from its input: " (lines 10-13)" for an offset and a limit,
 *   " (from line 60)" for an offset alone (headWords). An offset of 0 reads from line 1.
 * - At the row's right, once the call is done, the lines its result gave ("lines 1-5", "line 7"), counted by the engine
 *   (display.lines, src/engines/claude/read-lines.js): where the call asked for no range of its own after the file's
 *   name, and only when the result is all the lines the limit asked for, or the program cut the file short (endWords).
 *   A read of a whole file, or of fewer lines than its limit, says nothing there. A read of an empty file says
 *   "Empty file" there instead, where the call asked for no range of its own after the file's name.
 * - The lines its file's name selects in the editor when clicked (linkLines), as the panel opens a read's file: those
 *   from the offset, or the first, to the last its limit asks for; with an offset and no limit (or a limit of 0) the
 *   cursor goes to the start of the offset's line, the first for an offset of 0, also in an editor already open on the
 *   file; a read with neither leaves the cursor of an open editor where it is.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeReadLines = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The call's input, given as the page has it (its JSON text) or as an object. */
  function inputOf(input) {
    if (input && typeof input === 'object') return input;
    try {
      const v = JSON.parse(String(input || ''));
      return v && typeof v === 'object' ? v : {};
    } catch (_) {
      return {};
    }
  }

  /* A whole number, or one written as digits; undefined for anything else. */
  function whole(v) {
    const n = typeof v === 'string' && /^\s*\+?\d+\s*$/.test(v) ? Number(v) : v;
    return typeof n === 'number' && Number.isSafeInteger(n) ? n : undefined;
  }

  /* The range a Read's input asks for: { words, start, end }, `end` undefined without a limit. */
  function rangeOf(input) {
    const i = inputOf(input);
    const offset = whole(i.offset);
    const limit = whole(i.limit);
    const start = offset || 1;
    const end = limit ? start + limit - 1 : undefined;
    const words = offset === undefined ? '' : end === undefined ? ` (from line ${start})` : ` (lines ${start}-${end})`;
    return { words, start, end };
  }

  const isRead = (item) => !!item && item.kind === 'tool' && item.name === 'Read';

  /* The words after the file's name on Read call `item`'s row, '' for none and for any other call. */
  function headWords(item) {
    return isRead(item) ? rangeOf(item.input).words : '';
  }

  /* An OpenCode read, its tool named read. For a read of part of a file (an offset or a limit in its input), once it is
     done, the words at its row's right are the lines its result gave (display.lines, counted from the result's numbers
     by src/ui/view-model.js openCodeReadLines); a whole read says nothing there. Nothing goes after its file's name:
     what OpenCode's offset counts from is its own, while its result's numbers are the file's. */
  const isOpenCodeRead = (item) => !!item && item.kind === 'tool' && item.name === 'read';
  function partWords(item) {
    if (item.state !== 'done') return '';
    const input = inputOf(item.input);
    if (whole(input.offset) === undefined && whole(input.limit) === undefined) return '';
    const lines = item.display && typeof item.display === 'object' ? item.display.lines : null;
    const from = lines ? lines.from : NaN;
    const count = lines ? lines.count : 0;
    if (!Number.isSafeInteger(from) || !Number.isSafeInteger(count) || count < 1) return '';
    return count === 1 ? `line ${from}` : `lines ${from}-${from + count - 1}`;
  }

  /* The words at the right of Read call `item`'s row, or of an OpenCode read's, '' for none and for any other call. */
  function endWords(item) {
    if (isOpenCodeRead(item)) return partWords(item);
    if (!isRead(item) || item.state !== 'done') return '';
    const range = rangeOf(item.input);
    if (range.words && range.end !== undefined) return '';
    const lines = item.display && typeof item.display === 'object' ? item.display.lines : null;
    if (lines && lines.empty === true) return 'Empty file';
    const from = lines ? lines.from : NaN;
    const count = lines ? lines.count : 0;
    if (!Number.isSafeInteger(from) || !Number.isSafeInteger(count) || count < 1) return '';
    if (!(lines.cut === true || count === Number(inputOf(item.input).limit))) return '';
    return count === 1 ? `line ${from}` : `lines ${from}-${from + count - 1}`;
  }

  /* The lines Read call `item`'s file's name selects: { line, end } from 1, both read, for a limit; { line } for an
     offset alone or a limit of 0, the cursor at the start of `line`; null for a read with neither offset nor limit and
     for any other call. */
  function linkLines(item) {
    if (!isRead(item)) return null;
    const input = inputOf(item.input);
    if (whole(input.offset) === undefined && whole(input.limit) === undefined) return null;
    const range = rangeOf(input);
    return range.end === undefined ? { line: range.start } : { line: range.start, end: range.end };
  }

  return { rangeOf, headWords, endWords, linkLines };
}));
