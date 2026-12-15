// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two things about messages in a Claude Code conversation (src/engines/claude/mapper.js as it runs, history.js
 * replayed): a notice the engine sends the conversation, which the program replays as a message the user typed, is
 * given as one nobody typed and drawn folded; and a subagent's messages that come after it ended keep its title and
 * the status of its end. The messages are shaped like those of Claude Code 2.1.346, with made-up ids.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const Ss = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const { NOTICE_END, withEnd } = require(path.join(root, 'chat', 'src', 'notices.js'));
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

  /* The line that ends a notice (chat/src/notices.js NOTICE_END): the program joins what the user typed while a notice
     waited to it, with nothing between them */
  {
    const ENDED = withEnd(NOTICE);
    const SAID = 'Stop the sort, it is reading the wrong folder.';
    const m = mapper();
    m.startTurn('t4');
    const live = page(feedAll(m, [
      { type: 'user', message: { role: 'user', content: ENDED }, parent_tool_use_id: null, session_id: S, uuid: 'u-e', timestamp: iso(1000), isReplay: true },
    ]));
    const row = live.find((it) => it.kind === 'aside');
    eq([live.filter((it) => it.kind === 'user').length, !!row && row.text.includes(NOTICE_END), !!row && row.raw.includes(NOTICE_END)], [0, false, false],
      'the page draws a notice that ends with the end line folded as before, without the line');
    const dir = tmp('claude-notice-end-replay');
    const proj = path.join(dir, 'projects', '-work-here');
    fs.mkdirSync(proj, { recursive: true });
    const R = 'd3e4f5a6-b7c8-4d9e-8f0a-2b3c4d5e6f7a';
    let n = 0;
    const rec = (ms, o) => JSON.stringify({ sessionId: R, cwd: '/work/here', uuid: `e-${++n}`, timestamp: iso(ms), ...o });
    const asst = (ms, id, text) => rec(ms, { type: 'assistant', message: { id, model: 'claude-x', role: 'assistant', content: [{ type: 'text', text }], stop_reason: 'end_turn',
      usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 10, cache_creation_input_tokens: 0 } } });
    const user = (ms, texts) => rec(ms, { type: 'user', message: { role: 'user', content: texts.map((text) => ({ type: 'text', text })) } });
    fs.writeFileSync(path.join(proj, `${R}.jsonl`), [user(0, ['Start the sort.']), asst(1000, 'e1', 'Started.'), user(60000, [ENDED]), asst(61000, 'e2', 'Noted.'),
      user(120000, [ENDED, SAID]), asst(121000, 'e3', 'Stopped.')].join('\n') + '\n');
    const h = await H.historyOf(path.join(proj, `${R}.jsonl`));
    const shape = h.filter((e) => e.type === 'turnStart' || e.type === 'userMessage').map((e) => (e.type === 'turnStart' ? `start${e.unsolicited ? ' on its own' : ''}` : e.synthetic ? 'notice' : 'user'));
    eq(shape, ['start', 'user', 'start on its own', 'notice', 'start', 'notice'],
      'a replayed notice alone begins a turn of the conversation\'s own; one the program joined with the user\'s words begins the user\'s');
    const items = page(h);
    eq(items.filter((it) => it.kind === 'user' || it.kind === 'aside').map((it) => [it.kind, it.kind === 'user' ? it.text : '', it.messageId || '']),
      [['user', 'Start the sort.', 'e-1'], ['aside', '', ''], ['aside', '', ''], ['user', SAID, 'e-5']],
      'and the page draws the joined one as the notice, then the user\'s message under the record\'s id');
    eq(items.filter((it) => it.kind === 'aside').some((it) => it.text.includes(NOTICE_END) || it.raw.includes(NOTICE_END)), false, 'neither notice shows the end line');
    eq([Ss.byUser(ENDED), Ss.byUser(`${ENDED}\n${SAID}`), Ss.byUser(`${ENDED}\n${withEnd(NOTICE)}`)], [false, true, false],
      'the conversation list takes the words after the end line for the user\'s, unless they are another notice');
  }

  /* A model change the program carried out for the chat page, and a local command's output, are no messages of the user */
  {
    const dir = tmp('claude-model-replay');
    const proj = path.join(dir, 'projects', '-work-here');
    fs.mkdirSync(proj, { recursive: true });
    const R = 'c2d3e4f5-a6b7-4c8d-9e0f-1a2b3c4d5e6f';
    let n = 0;
    const rec = (ms, o) => JSON.stringify({ sessionId: R, cwd: '/work/here', uuid: `q-${++n}`, timestamp: iso(ms), ...o });
    const user = (ms, content, o = {}) => rec(ms, { type: 'user', message: { role: 'user', content }, ...o });
    const asst = (ms, id, text) => rec(ms, { type: 'assistant', message: { id, model: 'claude-x', role: 'assistant', content: [{ type: 'text', text }], stop_reason: 'end_turn',
      usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 10, cache_creation_input_tokens: 0 } } });
    fs.writeFileSync(path.join(proj, `${R}.jsonl`), [
      user(0, [{ type: 'text', text: 'Reply with ONE.' }]), asst(1000, 'q1', 'ONE'),
      user(2000, '<local-command-caveat>The command below was run directly in Claude Code.</local-command-caveat>', { isMeta: true, rowSource: 'harness' }),
      user(2000, '<command-name>/model</command-name>\n            <command-message>model</command-message>\n            <command-args>claude-y</command-args>', { rowSource: 'local', noCommandRan: true }),
      user(2000, '<local-command-stdout>Set model to `claude-y`</local-command-stdout>', { rowSource: 'local' }),
      user(3000, [{ type: 'text', text: 'Reply with TWO.' }]), asst(4000, 'q2', 'TWO'),
    ].join('\n') + '\n');
    const h = await H.historyOf(path.join(proj, `${R}.jsonl`));
    eq(h.filter((e) => e.type === 'userMessage').map((e) => e.text), ['Reply with ONE.', 'Reply with TWO.'], 'a replay shows neither the model change made for the page nor its output');
    const m = mapper();
    m.startTurn('t3');
    const live = feedAll(m, [
      { type: 'user', message: { role: 'user', content: '<command-name>/model</command-name>' }, parent_tool_use_id: null, session_id: S, uuid: 'u-m', timestamp: iso(2000), isReplay: true, noCommandRan: true },
      { type: 'user', message: { role: 'user', content: '<local-command-stdout>Set model to `claude-y`</local-command-stdout>' }, parent_tool_use_id: null, session_id: S, uuid: 'u-o', timestamp: iso(2000), isReplay: true },
    ]);
    eq(live.filter((e) => e.type === 'userMessage').length, 0, 'nor does the running conversation');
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
    eq(subs.map((e) => `${e.status} ${e.title}`), ['running Count to three', 'done Count to three', 'done Count to three'],
      'a message of a subagent that already ended is still named by its title, and carries the status of its end');
  }
};
