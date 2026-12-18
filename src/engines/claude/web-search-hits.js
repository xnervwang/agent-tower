// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The pages a Claude Code WebSearch call found, for the count at the right of its row and for the list of pages that a
 * click on the count shows or hides under the row on a Claude Code page (chat/media/claude-search-count.js), as the
 * Claude Code panel's new look lists them. They come from the program's account of the call (tool_use_result while it
 * runs, toolUseResult in a transcript), not from the call's result text: the account's `results` hold a block for each
 * search the call ran, `content` the pages it found ({ title, url }), and after those blocks the words the program
 * wrote about the pages.
 *
 * No page is listed when none of the account's results is a page, or when its results say a search failed (a string
 * that starts "Web search error"): the row then shows, in its box, what the call gave the model, as the panel's row
 * does. As in the panel, the row also lists no page where a plugin rewrote the result (the program's tool_result_meta
 * entry says rewritten_by_plugin), where the call ran a query other than its input's (input_changed, with the account's
 * query not the input's), or where a plugin may have screened the result (screened_by_plugin, or the account's
 * mayBeMasked) and its text does not carry each page's title and address as the program writes them (shownHits()).
 *
 * webSearchCount() gives what a toolResult carries as `display.search` for such a call: { words, opens, hits }, `words`
 * "N results", `opens` false, since clicking the words shows or hides the list instead of opening the result, and
 * `hits` the pages in the order the program gave them, at most HITS_MOST, each title and address cut at TEXT_MOST
 * characters; null where the row lists no page.
 *
 * webSearchOf() gives what else the engine reports about such a call's result, worked out as the panel does:
 *   failed   a result not marked an error whose text ends on the program's line for a search that failed,
 *            "Web search error: <code>", after an empty line, with no Links line (failedByWords()); the panel draws
 *            such a call as failed, and the engine marks its toolResult `failed`.
 *   query    the query the account says the call ran; the page leaves out the result's first line as the program's own
 *            when that line names this query (chat/media/claude-web-search.js bodyText): only for a call of the
 *            conversation's own, not a subagent's, where no plugin rewrote the result and the account is one the panel
 *            reads as the program ran it (no mayBeRewritten), '' for none or for one longer than QUERY_MOST characters.
 *
 * replayedAccount() is the account as the panel rebuilds it when it reads the conversation's transcript: its own
 * history reader keeps the pages unless a plugin rewrote the result, marks them mayBeMasked unless the transcript says
 * no plugin screened the result (toolResultScreened false), and keeps the query only from TRUSTED_FROM or a later
 * version of the program, for a result no plugin rewrote, marking any other account mayBeRewritten.
 */
const HITS_MOST = 100;
const TEXT_MOST = 500;
/* The longest query the panel reads from the program's account of a call. */
const QUERY_MOST = 500;
/* From this version of the program on, the panel reads a call's query from the transcript. */
const TRUSTED_FROM = Object.freeze({ release: [2, 1, 332], pre: ['dev', 20261123, 't104053'] });
/* The program's last line for a failed search, in the text with the query taken out: the one the account says ran, else
   the input's (failedByWords()). */
const ERROR_END = /\n\nWeb search error: \w+$/m;
const LINKS = '\n\nLinks: [';
/* The Unicode bidirectional control characters, which the panel writes as escapes before it compares a query. */
const BIDI = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/* The pages account `meta` lists, [{ title, url }], or [] for none. */
function hitsOf(meta) {
  const results = isObject(meta) ? meta.results : null;
  if (!Array.isArray(results) || results.some((r) => typeof r === 'string' && r.startsWith('Web search error'))) return [];
  return results.flatMap((r) => (r && Array.isArray(r.content) ? r.content : []))
    .filter((h) => h && typeof h.title === 'string' && typeof h.url === 'string')
    .slice(0, HITS_MOST)
    .map((h) => ({ title: h.title.slice(0, TEXT_MOST), url: h.url.slice(0, TEXT_MOST) }));
}

/* `q` with each bidirectional control character written as \uXXXX. */
const escaped = (q) => q.replace(BIDI, (c) => `\\u${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`);
/* `entries` as a list: tool_result_meta gives either a list or one entry. */
const entriesOf = (entries) => [entries].flat().filter(isObject);
const askedOf = (input) => (isObject(input) ? input.query : undefined);

/* Whether result `text` holds every page of `hits` as the program writes it: each title and address JSON-escaped. */
const carried = (text, hits) => hits.every((h) => [h.title, h.url].every((s) => String(text || '').includes(JSON.stringify(s).slice(1, -1))));

/*
 * The pages a WebSearch's row lists: the pages of account `meta` (hitsOf), none where a plugin rewrote the result or
 * the call ran a query other than its input's, and none where a plugin may have screened the result and its `text` does
 * not carry them all. `entries` are the call's tool_result_meta entries, `input` the call's input and `masked` whether
 * the caller of shownHits() knows that a plugin may have screened the result.
 */
function shownHits(meta, { text = '', input = null, entries = null, masked = false } = {}) {
  const list = entriesOf(entries);
  const account = isObject(meta) ? meta : {};
  const rewritten = list.some((e) => !!e.rewritten_by_plugin);
  const mayBeMasked = rewritten || !!account.mayBeMasked || masked === true || list.some((e) => !!e.screened_by_plugin);
  const changed = list.some((e) => !!e.input_changed) && typeof account.query === 'string' && escaped(account.query) !== askedOf(input);
  const hits = rewritten || changed ? [] : hitsOf(meta);
  return mayBeMasked && !carried(text, hits) ? [] : hits;
}

function webSearchCount(meta, o = {}) {
  const hits = shownHits(meta, o);
  if (!hits.length) return null;
  return { words: `${hits.length} ${hits.length === 1 ? 'result' : 'results'}`, opens: false, hits };
}

/* The query account `meta` says the call ran, as the panel reads it; undefined when it names none or one longer than
   QUERY_MOST. */
const ranQuery = (meta) => (isObject(meta) && typeof meta.query === 'string' && meta.query.length <= QUERY_MOST ? meta.query : undefined);

/* Whether result `text` of a WebSearch call with input `input` and account `meta` says the search failed: with the
   query taken out, it ends on the program's error line (ERROR_END) and has no Links line (LINKS). */
function failedByWords(text, meta, input) {
  if (typeof text !== 'string') return false;
  const q = ranQuery(meta);
  const rest = text.replace(String(q !== undefined ? q : askedOf(input)), '');
  return ERROR_END.test(rest) && !rest.includes(LINKS);
}

/* The rest of what the engine reports about WebSearch result `text`: { search, failed, query } (see above). `own` is
   whether the call is the conversation's own rather than a subagent's. */
function webSearchOf({ text = '', meta = null, input = null, entries = null, masked = false, own = true, isError = false } = {}) {
  const list = entriesOf(entries);
  const rewritten = list.some((e) => !!e.rewritten_by_plugin);
  const account = isObject(meta) ? meta : {};
  const query = own && !rewritten && account.mayBeRewritten !== true ? ranQuery(meta) : undefined;
  return {
    search: isError === true ? null : webSearchCount(meta, { text, input, entries, masked }),
    failed: isError !== true && failedByWords(text, meta, input),
    query: query || '',
  };
}

/* Whether version `v` of the program is TRUSTED_FROM or later; a prerelease comes before its release. */
function trustedVersion(v) {
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/.exec(String(v || ''));
  if (!m) return false;
  for (let i = 0; i < 3; i++) {
    const n = Number(m[i + 1]);
    if (n !== TRUSTED_FROM.release[i]) return n > TRUSTED_FROM.release[i];
  }
  if (!m[4]) return true;
  const pre = m[4].split('.');
  for (let i = 0; i < Math.max(pre.length, TRUSTED_FROM.pre.length); i++) {
    if (i >= pre.length) return false;
    if (i >= TRUSTED_FROM.pre.length) return true;
    const a = /^\d+$/.test(pre[i]) ? Number(pre[i]) : pre[i];
    const b = TRUSTED_FROM.pre[i];
    if (a === b) continue;
    if (typeof a === 'number' && typeof b === 'number') return a > b;
    if (typeof a === 'number') return false;
    if (typeof b === 'number') return true;
    return a > b;
  }
  return true;
}

/* The account of a WebSearch call as the panel has it from transcript record `r` (see above); null for a record without
   an account (toolUseResult). */
function replayedAccount(r) {
  const rec = isObject(r) ? r : {};
  const meta = isObject(rec.toolUseResult) ? rec.toolUseResult : null;
  if (!meta) return null;
  const rewritten = !!rec.toolResultRewritten;
  const trusted = !rewritten && trustedVersion(rec.version);
  const hits = rewritten ? [] : hitsOf(meta);
  return {
    ...(trusted && ranQuery(meta) !== undefined ? { query: meta.query } : {}),
    ...(hits.length ? { results: [{ content: hits }] } : {}),
    ...(hits.length && (rewritten || rec.toolResultScreened !== false) ? { mayBeMasked: true } : {}),
    ...(!trusted || meta.mayBeRewritten === true ? { mayBeRewritten: true } : {}),
  };
}

module.exports = { webSearchCount, webSearchOf, shownHits, failedByWords, replayedAccount, trustedVersion, hitsOf, HITS_MOST, TEXT_MOST, QUERY_MOST };
