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
 * readLinesOf() gives what a toolResult carries as `display.lines`: { from, count, cut }, or null for any other call,
 * a failed one, and a result whose text is not such lines.
 */
const NUMBERED = /^\s*(\d+)[\t:\u2192]/;

function readLinesOf(tool, text, meta, isError) {
  if (tool !== 'Read' || isError === true || typeof text !== 'string') return null;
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
