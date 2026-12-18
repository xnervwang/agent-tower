// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The pages a Claude Code WebSearch call found, for the count at the right of its row and the list that count folds
 * under the row on a Claude Code page (chat/media/claude-search-count.js), as the Claude Code panel's new look lists
 * them. They come from the program's account of the call (tool_use_result while it runs, toolUseResult in a
 * transcript), not from its text: the account's `results` hold a block for each search the call ran, `content` the
 * pages it found ({ title, url }), and after them the words the program wrote about them.
 *
 * An account none of whose results is a page lists none, and so does one whose results say a search failed (a string
 * that starts "Web search error"): the row then shows what the call gave the model in its box, as the panel's does.
 *
 * webSearchCount() gives what a toolResult carries as `display.search` for such a call: { words, opens, hits }, `words`
 * "N results", `opens` false, as the words fold the list rather than open the result, and `hits` the pages in the
 * order the program gave them, at most HITS_MOST, each title and address cut at TEXT_MOST characters; null where the
 * account lists no page.
 */
const HITS_MOST = 100;
const TEXT_MOST = 500;

/* The pages account `meta` lists, [{ title, url }], or [] for none. */
function hitsOf(meta) {
  const results = meta && typeof meta === 'object' && !Array.isArray(meta) ? meta.results : null;
  if (!Array.isArray(results) || results.some((r) => typeof r === 'string' && r.startsWith('Web search error'))) return [];
  return results.flatMap((r) => (r && Array.isArray(r.content) ? r.content : []))
    .filter((h) => h && typeof h.title === 'string' && typeof h.url === 'string')
    .slice(0, HITS_MOST)
    .map((h) => ({ title: h.title.slice(0, TEXT_MOST), url: h.url.slice(0, TEXT_MOST) }));
}

function webSearchCount(meta) {
  const hits = hitsOf(meta);
  if (!hits.length) return null;
  return { words: `${hits.length} ${hits.length === 1 ? 'result' : 'results'}`, opens: false, hits };
}

module.exports = { webSearchCount, hitsOf, HITS_MOST, TEXT_MOST };
