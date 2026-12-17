// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The lines a Read call's result gave, for its row on a Claude Code page (chat/media/claude-read-lines.js), as the
 * Claude Code panel's new look counts them from the result's text: the number of its first line, and how many lines
 * follow it numbered one after another ("12\t…", "  12:…" or "12→…"). Those lines have to end at the text's end or
 * at an empty line, whatever follows that; a line that breaks the run otherwise means the text is not such lines. It is
 * counted here, from the whole text, as the page has the result only cut to its first characters. `cut` says the
 * program cut the file short to fit what it gives the model (its account of the call, tool_use_result while it runs
 * and toolUseResult in a transcript, says file.truncatedByTokenCap).
 *
 * A file with no lines in it gives no such lines: the program says so in a note of its own instead, which the panel
 * reads as an empty file (emptyOf()).
 *
 * readLinesOf() gives what a toolResult carries as `display.lines`: { from, count, cut }, { empty: true } for an empty
 * file, or null for any other call, a failed one, and a result whose text is neither.
 */
const NUMBERED = /^\s*(\d+)[\t:\u2192]/;
/* The program's whole result for a file with nothing in it, read from its start or from an offset. */
const EMPTY_NOTE = /^<system-reminder>Warning: the file exists but (the contents are empty|is shorter than the provided offset \(\d+\)\. The file has 0 lines)\.<\/system-reminder>$/;

/* Whether a Read's result is that of an empty file, as the panel tells: the program's note for one, or a note of one
   line where its account says the file's text is empty and it has no line, or one it gave. */
function emptyOf(text, meta) {
  if (EMPTY_NOTE.test(text)) return true;
  if (!text.startsWith('<system-reminder>') || text.includes('\n')) return false;
  const file = meta && typeof meta === 'object' && meta.type === 'text' && meta.file && typeof meta.file === 'object' && meta.file.content === '' ? meta.file : null;
  if (!file) return false;
  const total = Number(file.totalLines);
  return total === 0 || (total === 1 && Number(file.numLines) >= 1);
}

function readLinesOf(tool, text, meta, isError) {
  if (tool !== 'Read' || isError === true || typeof text !== 'string') return null;
  if (emptyOf(text, meta)) return { empty: true };
  const from = Number((NUMBERED.exec(text) || [])[1]);
  if (!Number.isSafeInteger(from)) return null;
  let count = 0;
  for (const line of text.split('\n')) {
    if (Number((NUMBERED.exec(line) || [])[1]) !== from + count) {
      if (line !== '') return null;
      break;
    }
    count++;
  }
  if (!count) return null;
  const file = meta && typeof meta === 'object' && meta.file && typeof meta.file === 'object' ? meta.file : null;
  return { from, count, cut: !!file && file.truncatedByTokenCap === true };
}

module.exports = { readLinesOf };
