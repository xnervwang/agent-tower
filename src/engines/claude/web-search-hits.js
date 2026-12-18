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
 * As the panel's, a row lists no page either where a plugin rewrote the result (the program's tool_result_meta entry
 * says rewritten_by_plugin), where the call ran a query other than its input's (input_changed, with the account's
 * query not the input's), or where a plugin may have screened the result (screened_by_plugin, or the account's
 * mayBeMasked) and its text does not carry each page's title and address as the program writes them (shownHits()).
 *
 * webSearchCount() gives what a toolResult carries as `display.search` for such a call: { words, opens, hits }, `words`
 * "N results", `opens` false, as the words fold the list rather than open the result, and `hits` the pages in the
 * order the program gave them, at most HITS_MOST, each title and address cut at TEXT_MOST characters; null where the
 * row lists no page.
 *
 * webSearchOf() gives the rest of what the engine says of such a call's result, as the panel works it out:
 *   failed   a result not marked an error whose text ends on the program's line for a search that failed,
 *            "Web search error: <code>", after an empty line, with no Links line (failedByWords()); the panel draws
 *            such a call as failed, and the engine marks its toolResult `failed`.
 *   query    the query the account says the call ran, for the page to take the result's first line to name it
 *            (chat/media/claude-web-search.js bodyText): only for a call of the conversation's own, not a subagent's,
 *            where no plugin rewrote the result and the account is one the panel reads as the program ran it (no
 *            mayBeRewritten), at most QUERY_MOST characters; '' for none.
 *
 * replayedAccount() is the account as the panel has it once it reads the conversation from its transcript: its own
 * history reader keeps the pages unless a plugin rewrote the result, marks them mayBeMasked unless the transcript says
 * no plugin screened the result (toolResultScreened false), and keeps the query only from a program of TRUSTED_FROM
 * on whose result no plugin rewrote, marking any other account mayBeRewritten.
 */
const HITS_MOST = 100;
const TEXT_MOST = 500;
/* The longest query the panel reads from the program's account of a call. */
const QUERY_MOST = 500;
/* The first version of the program whose transcript the panel reads the query of a call from. */
const TRUSTED_FROM = Object.freeze({ release: [2, 1, 332], pre: ['dev', 20261123, 't104053'] });
/* How the program ends a search's text when the search failed, after the query is taken out of it. */
const ERROR_END = /\n\nWeb search error: \w+$/m;
const LINKS = '\n\nLinks: [';
/* The characters that turn the direction of text, which the panel writes as escapes before it compares a query. */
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

/* `q` with the characters that turn the direction of text written as \uXXXX. */
const escaped = (q) => q.replace(BIDI, (c) => `\\u${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`);
/* The entries of tool_result_meta `entries` (a list, or one entry). */
const entriesOf = (entries) => [entries].flat().filter(isObject);
/* The query the call's input `input` asks for, undefined for none. */
const askedOf = (input) => (isObject(input) ? input.query : undefined);

/* Whether every page of `hits` is written in result `text` as the program writes it, in JSON. */
const carried = (text, hits) => hits.every((h) => [h.title, h.url].every((s) => String(text || '').includes(JSON.stringify(s).slice(1, -1))));

/*
 * The pages a WebSearch's row lists: those account `meta` lists (hitsOf), none where a plugin rewrote the result or
 * the call ran a query other than its input's, and none where a plugin may have screened the result and its `text`
 * does not carry them all. `entries` are the call's tool_result_meta entries, `input` the call's input and `masked`
 * whether a plugin may have screened the result by what the engine knows beside them.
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

/* The query account `meta` says the call ran, as the panel reads it from the account; undefined for none. */
const ranQuery = (meta) => (isObject(meta) && typeof meta.query === 'string' && meta.query.length <= QUERY_MOST ? meta.query : undefined);

/* Whether result `text` of a WebSearch call with input `input` and account `meta` says the search failed, as the
   program writes it (ERROR_END), once the query is taken out of it, and lists no page (LINKS). */
function failedByWords(text, meta, input) {
  if (typeof text !== 'string') return false;
  const q = ranQuery(meta);
  const rest = text.replace(String(q !== undefined ? q : askedOf(input)), '');
  return ERROR_END.test(rest) && !rest.includes(LINKS);
}

/* What the engine says of WebSearch result `text` beyond its words: { search, failed, query } (see above). `own` is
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

/* Whether version `v` of the program is TRUSTED_FROM or later, as the order of versions goes (a prerelease before its
   release). */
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

/* The account of a WebSearch call as the panel has it from transcript record `r` (see above); null for a record
   without one. */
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
