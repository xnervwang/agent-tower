// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-web-search]`, for the window test of
 * a Claude Code WebSearch call's row (lib/claude-web-search.js): the model searches three times, then ends its turn.
 *   pages    a search that kept off one site; its account (tool_use_result) lists six pages in two result sets
 *   text     a search whose account lists none, so that the row shows what the search gave the model
 *   failed   a search whose service did not answer
 * The results are as the program writes them: a first line naming the query, the Links line, the program's words, its
 * reminder to the model. The pages, sites and words are made up.
 */
const REMINDER = 'REMINDER: You MUST include the sources above in your response to the user using markdown hyperlinks.';
const PAGES = Object.freeze([
  { title: 'Rounding in the tidewater ledger', url: 'https://www.ledger.example/rounding' },
  { title: 'Half-even rounding explained', url: 'https://docs.example.org/half-even' },
  { title: '', url: 'https://notes.example.net/a/b' },
  { title: 'Ledger rounding, again', url: 'https://ledger.example/again' },
  { title: 'Banker\'s rounding', url: 'https://wiki.example.com/bankers' },
  { title: 'Rounding modes compared', url: 'https://modes.example.io/compare' },
]);
const LIST = Object.freeze({
  pages: Object.freeze({ query: 'tidewater ledger rounding', blocked: 'spam.example', said: 'The ledger rounds half to even.' }),
  text: Object.freeze({ query: 'harbour tide table format', links: [{ title: 'Tide tables', url: 'https://tides.example/format' }], said: 'Tables list the high and low waters.' }),
  failed: Object.freeze({ query: 'quay crane schedule', error: 'Web search failed: the search service did not answer' }),
  done: 'The three searches are done.',
  PAGES,
  REMINDER,
});
/* The text the program gives the model for a search for `query` that found `links`. */
const textOf = (query, links, said) => `Web search results for query: "${query}"\n\nLinks: ${JSON.stringify(links)}\n\n${said}\n\n${REMINDER}`;

async function play(ctx) {
  const call = (input) => { const id = ctx.id('toolu'); ctx.answer([{ type: 'tool_use', id, name: 'WebSearch', input }], 'tool_use'); return id; };
  const p = LIST.pages;
  ctx.result(call({ query: p.query, blocked_domains: [p.blocked] }), textOf(p.query, PAGES, p.said),
    { query: p.query, results: [{ tool_use_id: 'srvtoolu_stand_in_1', content: PAGES.slice(0, 4) }, { tool_use_id: 'srvtoolu_stand_in_2', content: PAGES.slice(4) }, p.said], durationSeconds: 1.2 });
  const t = LIST.text;
  ctx.result(call({ query: t.query }), textOf(t.query, t.links, t.said), { query: t.query, results: [], durationSeconds: 0.8 });
  const f = LIST.failed;
  const failed = call({ query: f.query });
  ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: failed, content: f.error, is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
  ctx.answer([{ type: 'text', text: LIST.done }], 'end_turn');
  ctx.end(LIST.done);
}

module.exports = { play, LIST, textOf };
