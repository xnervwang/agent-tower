// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-web-search-marks]`, for the window
 * test of how a Claude Code WebSearch call's row reads the marks the program sends with a result (its tool_result_meta
 * entry; lib/claude-web-search-marks.js): the model searches six times, then ends its turn. Each result goes out as the
 * program sends it, with its account (tool_use_result) and its entry in tool_result_meta, and is written to the
 * transcript with the fields the program keeps from that entry.
 *   coded      a result not marked an error that ends on the program's "Web search error: <code>" line
 *   rewritten  a result a plugin rewrote, whose account still lists two pages
 *   changed    a call whose query a hook changed before it ran; its account lists two pages
 *   screened   a result a plugin screened that no longer carries the pages its account lists
 *   carried    a result a plugin screened that still carries its pages
 *   unnamed    a call whose transcript record says the input changed only by a source Claude Code's panel 2.1.352 does
 *              not know (executedInput's sources); its account lists two pages, for a query that differs from the
 *              one in its input
 * The pages, sites and words are made up.
 */
const REMINDER = 'REMINDER: You MUST include the sources above in your response to the user using markdown hyperlinks.';
const PAGES = Object.freeze([
  { title: 'Quay opening hours', url: 'https://quay.example/hours' },
  { title: 'Tide gauge at the outer mole', url: 'https://tides.example.org/mole' },
]);
/* The text the program gives the model for a search for `query` that found PAGES. */
const textOf = (query, said) => `Web search results for query: "${query}"\n\nLinks: ${JSON.stringify(PAGES)}\n\n${said}\n\n${REMINDER}`;
const LIST = Object.freeze({
  coded: Object.freeze({ query: 'quay crane hours', code: 'unavailable' }),
  rewritten: Object.freeze({ query: 'tide gauge readings', text: 'A plugin kept the pages of this search to itself.' }),
  changed: Object.freeze({ query: 'berth fees', ran: 'berth fees 2027', said: 'The fees rise in spring.' }),
  screened: Object.freeze({ query: 'pilot boarding times', said: 'The pilots board at dawn.' }),
  carried: Object.freeze({ query: 'lock gate levels', said: 'The gates open at high water.' }),
  unnamed: Object.freeze({ query: 'mooring buoys', ran: 'mooring buoys north', said: 'Two buoys are free.', source: 'plugin-hook' }),
  done: 'The six searches are done.',
  PAGES,
  REMINDER,
});

/* Sends `text` as the result of call `id`, with its account and its tool_result_meta entry `meta`, and keeps it in the
   transcript with `kept` beside it. */
function give(ctx, id, text, account, meta, kept) {
  const message = { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: text, is_error: false }] };
  ctx.out({ type: 'user', message, parent_tool_use_id: null, ...ctx.base(), tool_use_result: account, ...(meta ? { tool_result_meta: [{ id, ...meta }] } : {}) });
  ctx.keep({ type: 'user', message, toolUseResult: account, ...kept });
}

async function play(ctx) {
  const call = (input) => { const id = ctx.id('toolu'); ctx.answer([{ type: 'tool_use', id, name: 'WebSearch', input }], 'tool_use'); return id; };
  const pages = (query) => ({ query, results: [{ tool_use_id: ctx.id('srvtoolu'), content: PAGES }], durationSeconds: 0.7 });
  const c = LIST.coded;
  give(ctx, call({ query: c.query }), `Web search results for query: "${c.query}"\n\nWeb search error: ${c.code}`,
    { query: c.query, results: [`Web search error: ${c.code}`], durationSeconds: 0.4 }, null, { toolResultScreened: false });
  const r = LIST.rewritten;
  give(ctx, call({ query: r.query }), r.text, pages(r.query), { rewritten_by_plugin: true }, { toolResultRewritten: true });
  const g = LIST.changed;
  give(ctx, call({ query: g.query }), textOf(g.ran, g.said), pages(g.ran), { input_changed: true }, { executedInput: { sources: ['settings-hook'] }, toolResultScreened: false });
  const s = LIST.screened;
  give(ctx, call({ query: s.query }), `Web search results for query: "${s.query}"\n\n${s.said}\n\n${REMINDER}`, pages(s.query), { screened_by_plugin: true }, { toolResultScreened: true });
  const k = LIST.carried;
  give(ctx, call({ query: k.query }), textOf(k.query, k.said), pages(k.query), { screened_by_plugin: true }, { toolResultScreened: true });
  const u = LIST.unnamed;
  give(ctx, call({ query: u.query }), textOf(u.ran, u.said), pages(u.ran), null, { executedInput: { sources: [u.source] }, toolResultScreened: false });
  ctx.answer([{ type: 'text', text: LIST.done }], 'end_turn');
  ctx.end(LIST.done);
}

module.exports = { play, LIST, textOf };
