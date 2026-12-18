// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words at the right of a Grep's or a Glob's row on a Claude Code page (chat/media/claude-search-count.js), as the
 * Claude Code panel's new look writes them from the result's text and the program's account of the call
 * (tool_use_result while it runs, toolUseResult in a transcript). They are counted here, from the whole text, as the
 * page has the result only cut to its first characters.
 *
 *   a Glob   "N files", or "First N files" where the program says it cut the list short; "No files found" when it
 *            found none.
 *   a Grep   "N files" for a list of files ("Found N files" over them, or the account's count of them), "First N
 *            files" for a list cut short, "N matches" for a count of matches, else "N lines" of what it printed;
 *            "No matches found" when it found none.
 *
 * The lines counted are the text's lines that are not empty, without the program's note that the search ran out of
 * time before it ended, its note of a list cut short or shown a page at a time at the end, and its "Found N files"
 * over a list of N files (lines()).
 *
 * searchCountOf() gives what a toolResult carries as `display.search`: { words, opens }, `opens` whether a click on the
 * words opens the call's whole result in an editor tab, as the panel's do but for "No files found" and "No matches
 * found" written alone; null for any other call, a failed one, and an empty result.
 *
 * Words that count a list of files ("N files", "First N files") carry the list as well, `list` { folder, files }, where
 * the panel shows that list under the row in place of opening the result (listOf()): the words are then a button that
 * folds it, and `opens` is false. `files` are the text's lines as the program wrote them, a path each, relative to
 * `folder`, the folder the program searched from (the account's cwd).
 *
 * A WebSearch's words count the pages it found, "N results", with those pages, `hits`, which they fold under the row in
 * the same way (web-search-hits.js); the pages come from the account, so a failed call or an account that lists no page
 * has none, and the argument `web` of searchCountOf() ({ input, entries, masked }) says what else decides whether the
 * row lists them: the call's input, its tool_result_meta entries and whether a plugin may have screened its result.
 */
const { webSearchCount } = require('./web-search-hits');
const TIMED_OUT = 'The search stopped before it finished, most likely at its time limit, so these results are incomplete: more matches may exist. Search a more specific path or pattern.';
const PAGED = String.raw`(limit: \d+(, offset: \d+)?|offset: \d+)`;
const FOUND_FILES = new RegExp(String.raw`^Found ([1-9]\d*) files?( ${PAGED})?$`);
/* The notes the program ends a search's text with, after what it found. */
const TAIL_NOTES = [
  new RegExp(String.raw`^\[Showing results with pagination = ${PAGED}\]$`),
  new RegExp(String.raw`^Found \d+ total occurrences? across \d+ files?\.( with pagination = ${PAGED})?$`),
  /^\(Results are truncated\. Consider using a more specific path or pattern\.\)$/,
  /^\(Showing (\d+ of \d+ matching files; \d+ more are not listed|the first \d+ files; there are more than \d+ matches)\. Narrow the pattern or path to see the rest\.\)$/,
];
const NOTHING = /^No (files|matches) found$/;
/* A Grep's whole text when it found nothing, with the count it gives in count mode. */
const NO_MATCHES = new RegExp(String.raw`^No (matches|files) found(\n\nFound 0 total occurrences across 0 files\.( with pagination = offset: \d{1,16})?)?$`);
const LIST_HEAD = /^Found (\d+ files?)(?=\n|$)/;

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/* The lines of a search's text that are what it found. */
function lines(text) {
  const t = String(text || '').trim();
  const timedOut = t.startsWith(TIMED_OUT);
  const out = (timedOut ? t.slice(TIMED_OUT.length) : t).split('\n').filter((l) => l.length > 0);
  const tail = out.length > 1 && TAIL_NOTES.some((re) => re.test(out[out.length - 1])) ? out.pop() : '';
  if (Number((FOUND_FILES.exec(out[0] || '') || [])[1]) === out.length - 1) out.shift();
  return !(timedOut || /^Found [1-9]/.test(tail)) && out.length === 1 && NOTHING.test(out[0]) ? [] : out;
}

/* Whether number `n` is one of the numbers written in `text`. */
const says = (text, n) => String(text).split(/\D+/).includes(String(n));

const accountOf = (meta) => (meta && typeof meta === 'object' && !Array.isArray(meta) ? meta : {});

/* "First N files" where the account says the list was cut short at N files and the text lists N, else ''. */
function firstWords(first, text) {
  return first && first === lines(text).length ? (first > 1 ? `First ${first} files` : 'First file') : '';
}

/* The most files a count's list carries to the page; the words of a longer list open the result, as any other count's. */
const LISTED_MOST = 1000;

/* The list a count of files folds under the row, as the panel's new look lists it: a Glob's lines, less the program's
   note after a list it cut short, or a Grep's lines after its "Found N files"; where the account names the folder the
   program searched from (cwd) and counts as many files as those lines, and the search did not time out, skip files
   ahead (appliedOffset) or give a text in angle brackets. null where the words open the result instead. */
function listOf(tool, text, meta) {
  const a = accountOf(meta);
  if (typeof a.cwd !== 'string' || !a.cwd || a.timedOut === true || a.appliedOffset || text.startsWith('<')) return null;
  const all = text.split('\n');
  const files = tool === 'Glob' ? all.slice(0, a.truncated === true && Number(a.numFiles) ? -1 : undefined) : all.slice(1);
  return files.length > 0 && files.length === Number(a.numFiles) && files.length <= LISTED_MOST ? { folder: a.cwd, files } : null;
}

/* The count `words` of a list of files, with that list where it folds one (listOf). */
function filesCount(tool, words, text, meta) {
  const list = listOf(tool, text, meta);
  return list ? { words, opens: false, list } : { words, opens: true };
}

function globCount(text, meta) {
  if (text === 'No files found') return { words: 'No files found', opens: false };
  const a = accountOf(meta);
  const first = firstWords(a.truncated === true && a.timedOut !== true ? Number(a.numFiles) : 0, text);
  if (first) return filesCount('Glob', first, text, meta);
  const found = lines(text);
  const n = found.length === 1 && found[0] === 'No files found' ? 0 : found.length;
  return n === 0 ? { words: 'No files found', opens: true } : filesCount('Glob', plural(n, 'file'), text, meta);
}

function grepCount(text, meta) {
  const a = accountOf(meta);
  const files = Number(a.numFiles);
  const counted = files > 0 && a.timedOut !== true;
  const filesFound = counted && a.mode === 'files_with_matches' && 'totalFiles' in a && !(Number(a.totalFiles) > files) ? files : 0;
  const cutList = counted && a.mode === 'files_with_matches' && Number(a.totalFiles) > files;
  const head = filesFound && says(text, filesFound) ? plural(filesFound, 'file')
    : cutList ? firstWords(a.appliedOffset ? 0 : files, text)
      : a.mode !== 'content' ? (LIST_HEAD.exec(text) || [])[1] : '';
  if (head) return filesCount('Grep', head, text, meta);
  const matches = counted && a.mode === 'count' ? Number(a.numMatches) : 0;
  if (matches && says(text.slice(text.lastIndexOf('\n') + 1), matches)) return { words: plural(matches, 'match', 'matches'), opens: true };
  if (NO_MATCHES.test(text)) return { words: 'No matches found', opens: false };
  const n = lines(text).length;
  return { words: n === 0 ? 'No matches found' : plural(n, 'line'), opens: true };
}

function searchCountOf(tool, text, meta, isError, web = {}) {
  if (tool === 'WebSearch') return isError === true ? null : webSearchCount(meta, { ...web, text });
  if ((tool !== 'Grep' && tool !== 'Glob') || isError === true || typeof text !== 'string' || !text.trim()) return null;
  return tool === 'Glob' ? globCount(text, meta) : grepCount(text, meta);
}

module.exports = { searchCountOf, lines, LISTED_MOST };
