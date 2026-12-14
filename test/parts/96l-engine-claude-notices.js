// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two things about messages in a Claude Code conversation (src/engines/claude/mapper.js as it runs, history.js
 * replayed): a notice the engine sends the conversation, which the program replays as a message the user typed, is
 * given as one nobody typed and drawn folded; and a subagent's messages that come after it ended keep its title. The
 * messages are shaped like those of Claude Code 2.1.346, with made-up ids.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const S = 'a9b8c7d6-e5f4-4a3b-9c2d-1e0f9a8b7c6d';
  const T0 = Date.parse('2026-12-02T08:00:00.000Z');
  const iso = (ms) => new Date(T0 + ms).toISOString();
  let clock = T0;
  let seq = 0;
  const mapper = () => M.createMapper({ now: () => clock, durable: () => [], newTurnId: () => `own-${++seq}`, claudeDir: () => '' });
  const feedAll = (m, msgs) => msgs.flatMap((x) => { const t = Date.parse(x.written_at || x.timestamp || ''); if (t > 0) clock = t; return m.feed(x); });
  const page = (evs) => VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], null, () => clock).items;
  const NOTICE = `${M.NOTICE_HEAD} News of a \`claude --bg\` session this conversation started.\n- "Sort the files" (0a1b2c3d) finished at 2026-12-02 08:05 UTC`;

  eq(M.NOTICE_HEAD, 'Agent Tower notice, not a message from the user:', 'the head is the one the chat page folds');

  /* As it runs */
  {
    const m = mapper();
    m.startTurn('t1');
    const evs = feedAll(m, [
      { type: 'user', message: { role: 'user', content: NOTICE }, parent_tool_use_id: null, session_id: S, uuid: 'u-1', timestamp: iso(1000), isReplay: true },
      { type: 'assistant', message: { model: 'claude-x', id: 'm1', role: 'assistant', content: [{ type: 'text', text: 'Noted.' }] }, parent_tool_use_id: null, session_id: S, timestamp: iso(2000) },
      { type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: S, written_at: iso(2100) },
    ]);
    const msg = evs.find((e) => e.type === 'userMessage');
    eq(!!(msg && msg.synthetic === true && !msg.origin), true, 'the replayed notice is a message nobody typed, with no origin');
    const items = page(evs);
    eq(items.filter((it) => it.kind === 'user').length, 0, 'the page draws no message of the user for it');
    eq(items.filter((it) => it.kind === 'aside').map((it) => it.label), ['Agent Tower notice'], 'and draws it folded as a notice');
  }

  /* Replayed from the transcript */
  {
    const dir = tmp('claude-notice-replay');
    const proj = path.join(dir, 'projects', '-work-here');
    fs.mkdirSync(proj, { recursive: true });
    const R = 'b1c2d3e4-f5a6-4b7c-8d9e-0f1a2b3c4d5e';
    let n = 0;
    const rec = (ms, o) => JSON.stringify({ sessionId: R, cwd: '/work/here', uuid: `r-${++n}`, timestamp: iso(ms), ...o });
    const asst = (ms, id, text) => rec(ms, { type: 'assistant', message: { id, model: 'claude-x', role: 'assistant', content: [{ type: 'text', text }], stop_reason: 'end_turn',
      usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 10, cache_creation_input_tokens: 0 } } });
    const user = (ms, text) => rec(ms, { type: 'user', message: { role: 'user', content: [{ type: 'text', text }] } });
    fs.writeFileSync(path.join(proj, `${R}.jsonl`), [user(0, 'Start the sort.'), asst(1000, 'h1', 'Started.'), user(60000, NOTICE), asst(61000, 'h2', 'Noted.')].join('\n') + '\n');
    const h = await H.historyOf(path.join(proj, `${R}.jsonl`));
    const shape = h.filter((e) => e.type === 'turnStart' || e.type === 'userMessage')
      .map((e) => (e.type === 'turnStart' ? `start${e.unsolicited ? ' on its own' : ''}` : e.synthetic ? 'notice' : `user: ${e.text}`));
    eq(shape, ['start', 'user: Start the sort.', 'start on its own', 'notice'], 'a replay gives the notice as a message nobody typed, in a turn the conversation began on its own');
    eq(page(h).filter((it) => it.kind === 'aside').map((it) => it.label), ['Agent Tower notice'], 'and the page draws it as it does while the conversation runs');
  }

  /* A subagent's message after it ended keeps its title */
  {
    const m = mapper();
    m.startTurn('t2');
    const evs = feedAll(m, [
      { type: 'assistant', message: { model: 'claude-x', id: 'm-ag', role: 'assistant', content: [{ type: 'tool_use', id: 'ag9', name: 'Agent', input: { description: 'Count to three', prompt: 'Reply with three.' } }] },
        parent_tool_use_id: null, session_id: S, timestamp: iso(1000) },
      { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'ag9', content: 'three', is_error: false }] }, parent_tool_use_id: null, session_id: S, timestamp: iso(5000) },
      { type: 'assistant', message: { model: 'claude-x', id: 'm-late', role: 'assistant', content: [{ type: 'text', text: 'late line' }] }, parent_tool_use_id: 'ag9', session_id: S, timestamp: iso(5100) },
    ]);
    const subs = evs.filter((e) => e.type === 'subagent');
    eq(subs.map((e) => `${e.status} ${e.title}`), ['running Count to three', 'done Count to three', 'running Count to three'],
      'a message of a subagent that already ended is still named by its title');
  }
};
