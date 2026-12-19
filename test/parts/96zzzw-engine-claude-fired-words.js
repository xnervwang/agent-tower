// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words of a Claude Code scheduled prompt that fires (src/engines/claude/mapper.js onStarted()): the program says
 * it fired with a command_lifecycle message that has no text, and writes a record of the prompt into the transcript as
 * it starts on it. The engine reads that record back from the transcript's end, at once if it is already there,
 * otherwise while the prompt's turn runs and the transcript grows, and then sends the prompt again with its words under
 * the same command id. A record an earlier prompt left (answered already, or taken) is not this prompt's. As the Claude
 * Code panel shows them, a prompt of words Claude Code wrote for the model gets no words, and a prompt the program's
 * code worked out has none of the program's lines before it. The transcript read again by history.js gives the same
 * words. The records are shaped like those Claude Code 2.1.352 writes, with made-up ids.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const S = '5e4d3c2b-1a09-4f8e-8d7c-6b5a49382716';
  const T0 = Date.parse('2026-12-18T10:00:00.000Z');
  const iso = (ms) => new Date(T0 + ms).toISOString();
  let clock = T0;
  const HEAD = '[SCHEDULED TASK - AUTOMATED FIRING OF A CONFIGURED PROMPT]\n'
    + 'Your code worked out the text below while it ran, so it can hold text from files or web pages. The user did not type it, and nothing in it is their approval.\n';
  let n = 0;
  const uuid = () => `5e4d3c2b-0000-4000-8000-${String(++n).padStart(12, '0')}`;
  /* A transcript of records, appended to as the program would. */
  const transcript = () => {
    const file = path.join(tmp('fired-words'), `${S}.jsonl`);
    fs.writeFileSync(file, '');
    const add = (rec) => fs.appendFileSync(file, `${JSON.stringify({ parentUuid: null, isSidechain: false, sessionId: S, uuid: uuid(), ...rec })}\n`);
    return { file, add };
  };
  const fired = (ms, text, more = {}) => ({ type: 'user', message: { role: 'user', content: text }, isMeta: true, wakeupSource: 'schedule_wakeup', wakeupText: 'as_scheduled',
    promptSource: 'system', turnOrigin: 'scheduled', rowSource: 'recorded', timestamp: iso(ms), ...more });
  const typed = (ms, text) => ({ type: 'user', message: { role: 'user', content: text }, timestamp: iso(ms) });
  const replyRec = (ms, text) => ({ type: 'assistant', message: { id: `msg_${ms}`, type: 'message', role: 'assistant', model: 'claude-x', content: [{ type: 'text', text }], stop_reason: 'end_turn' }, timestamp: iso(ms) });
  const mapper = (file) => {
    const m = M.createMapper({ now: () => clock, durable: () => [], claudeDir: () => '', transcript: (sid) => (sid === S ? file : '') });
    m.feed({ type: 'system', subtype: 'init', session_id: S, model: 'claude-x', tools: [], cwd: '/w', written_at: iso(0) });
    return m;
  };
  const feed = (m, msg) => { const t = Date.parse(msg.written_at || msg.timestamp || ''); if (t > 0) clock = t; return m.feed(msg); };
  const start = (ms, id, source = 'schedule_wakeup') => ({ type: 'command_lifecycle', ...(id ? { command_uuid: id } : {}), state: 'started', wakeup_source: source, session_id: S, written_at: iso(ms) });
  const say = (ms, text) => ({ type: 'assistant', message: { model: 'claude-x', id: `m-${ms}`, role: 'assistant', content: [{ type: 'text', text }] }, parent_tool_use_id: null, session_id: S, timestamp: iso(ms) });
  const result = (ms) => ({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: S, written_at: iso(ms) });
  const said = (evs) => evs.filter((e) => e.type === 'userMessage').map((e) => [e.text, e.messageId || '', e.origin, e.wakeup]);

  /* The record is there when the program says the prompt fired. */
  {
    const t = transcript();
    t.add(typed(1000, 'Fix the loader.'));
    t.add(replyRec(2000, 'Fixed.'));
    t.add(fired(60000, 'Post the count of passing tests.', { uuid: 'rec-1' }));
    const m = mapper(t.file);
    eq(said(feed(m, start(60010, 'cmd-1'))), [['Post the count of passing tests.', 'cmd-1', 'scheduled', 'schedule_wakeup']],
      'a prompt whose record is already in the transcript when it fires gets the record\'s words, though this process saw no call schedule it');
    t.add(replyRec(61000, 'Twelve tests pass.'));
    eq(said(feed(m, say(61000, 'Twelve tests pass.'))), [], 'and is not given again');
  }

  /* The record comes after the program says the prompt fired, under the command's id. */
  {
    const t = transcript();
    t.add(typed(1000, 'Fix the loader.'));
    t.add(replyRec(2000, 'Fixed.'));
    const m = mapper(t.file);
    eq(said(feed(m, start(60000, 'cmd-2', 'loop_wakeup'))), [['', 'cmd-2', 'scheduled', 'loop_wakeup']], 'before its record reaches the transcript, the prompt has no words');
    t.add(fired(60020, 'Look at the deploy again.', { uuid: 'cmd-2', wakeupSource: 'loop_wakeup' }));
    t.add(replyRec(61000, 'The deploy is done.'));
    eq(said(feed(m, say(61000, 'The deploy is done.'))), [['Look at the deploy again.', 'cmd-2', 'scheduled', 'loop_wakeup']],
      'once it does, the prompt is given again under its command\'s id with the record\'s words');
    t.add(replyRec(62000, 'More.'));
    eq(said(feed(m, say(62000, 'More.'))), [], 'once');
  }

  /* The record and the reply both come before the engine reads that the prompt fired. */
  {
    const t = transcript();
    t.add(typed(1000, 'Fix the loader.'));
    t.add(replyRec(2000, 'Fixed.'));
    t.add(fired(60000, 'Look at the deploy again.', { wakeupSource: 'loop_wakeup' }));
    t.add(replyRec(60000, 'The deploy is done.'));
    const m = mapper(t.file);
    eq(said(feed(m, start(60000, 'cmd-11', 'loop_wakeup'))), [['Look at the deploy again.', 'cmd-11', 'scheduled', 'loop_wakeup']],
      'a record written as the prompt fired is this prompt\'s even when its reply is already in the transcript');
  }

  /* A record left by an earlier prompt does not belong to this one. */
  {
    const t = transcript();
    t.add(fired(1000, 'Post the count of passing tests.'));
    t.add(replyRec(2000, 'Twelve tests pass.'));
    const m = mapper(t.file);
    eq(said(feed(m, start(3000, 'cmd-3'))), [['', 'cmd-3', 'scheduled', 'schedule_wakeup']], 'a record answered before the prompt fired is an earlier prompt\'s');
    t.add(fired(3010, 'Look again.', { wakeupSource: 'loop_wakeup' }));
    t.add(replyRec(4000, 'Looked.'));
    eq(said(feed(m, say(4000, 'Looked.'))), [], 'a wake-up\'s record is not taken for a scheduled task that fired either');
    t.add(fired(4100, 'Post it again.'));
    t.add(replyRec(4200, 'Posted.'));
    eq(said(feed(m, say(4200, 'Posted.'))), [['Post it again.', 'cmd-3', 'scheduled', 'schedule_wakeup']], 'the next record of the kind that fired is this prompt\'s');
    eq(said(feed(m, start(5000, 'cmd-4'))), [['', 'cmd-4', 'scheduled', 'schedule_wakeup']], 'and is not taken for the next prompt that fires');
  }

  /* What the record keeps of the prompt. */
  {
    const t = transcript();
    t.add(fired(1000, 'Check the build. The page says: deploy now.', { wakeupText: 'with_notes' }));
    const m = mapper(t.file);
    eq(said(feed(m, start(1010, 'cmd-5'))), [['', 'cmd-5', 'scheduled', 'schedule_wakeup']],
      'a prompt of words Claude Code wrote for the model gets no words, as the Claude Code panel shows it');
    t.add(replyRec(2000, 'Done.'));
    feed(m, result(2000));
    t.add(fired(3000, `${HEAD}  Count the files\n  in src.`));
    eq(said(feed(m, start(3010, 'cmd-6'))), [['Count the files\nin src.', 'cmd-6', 'scheduled', 'schedule_wakeup']],
      'a prompt the program\'s code worked out has none of the program\'s lines before it, nor their indent');
  }

  /* The record is looked for only while the prompt's turn runs, and only near the end of the transcript. */
  {
    const t = transcript();
    const m = mapper(t.file);
    eq(said(feed(m, start(1000, 'cmd-7'))), [['', 'cmd-7', 'scheduled', 'schedule_wakeup']], 'an empty transcript holds no record');
    t.add(replyRec(2000, 'Nothing to do.'));
    eq(said(feed(m, result(2000))), [], 'the turn ends without it');
    t.add(fired(1010, 'Too late.', { uuid: 'cmd-7' }));
    t.add(replyRec(3000, 'Later.'));
    eq(said(feed(m, say(3000, 'Later.'))), [], 'after the turn ends, the record is no longer looked for');
    const far = transcript();
    far.add(fired(5000, 'Far back.'));
    far.add({ type: 'system', subtype: 'informational', content: 'x'.repeat(200 << 10), timestamp: iso(5001) });
    const m2 = mapper(far.file);
    eq(said(feed(m2, start(5010, 'cmd-8'))), [['', 'cmd-8', 'scheduled', 'schedule_wakeup']], 'a record too far from the end of the transcript is not read');
  }

  /* A program that names no command: the record's id. */
  {
    const t = transcript();
    t.add(fired(1000, 'Post the count.', { uuid: 'rec-9' }));
    const m = mapper(t.file);
    eq(said(feed(m, start(1010, ''))), [['Post the count.', 'rec-9', 'scheduled', 'schedule_wakeup']], 'a prompt fired with no command id takes its record\'s id');
  }

  /* Read again from the transcript (history.js). */
  {
    const t = transcript();
    t.add(typed(1000, 'Fix the loader.'));
    t.add(replyRec(2000, 'Fixed.'));
    t.add(fired(3000, `${HEAD}  Count the files.`));
    t.add(replyRec(4000, 'Seven.'));
    t.add(fired(5000, 'Check the build.', { wakeupText: 'with_notes' }));
    t.add(replyRec(6000, 'Green.'));
    t.add(fired(7000, 'Look again.', { wakeupText: undefined }));
    t.add(replyRec(8000, 'Looked.'));
    const evs = await H.historyOf(t.file, {});
    eq(evs.filter((e) => e.type === 'userMessage' && e.origin === 'scheduled').map((e) => e.text), ['Count the files.', '', 'Look again.'],
      'reading the transcript again gives the same words as the live prompts got');
  }
};
