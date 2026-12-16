// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Side questions and prompt suggestions of a Claude Code conversation, as Claude Code's own panel has them
 * (src/engines/claude/conversation.js sideQuestion(), pauseSuggestions(), the initialize field promptSuggestions; mapper.js
 * the promptSuggestion event), and the withdrawal of a control request by its signal (protocol.js), which a side
 * question that is superseded, cancelled or timed out uses. The messages are shaped like those of Claude Code 2.1.346 run
 * with stream-json, with made-up ids; the program is a stand-in in this process (scripted() below).
 */
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '5e4d3c2b-1a09-4f8e-9d7c-6b5a4f3e2d1c';

/*
 * A spawn that starts a stand-in program in this process. It answers initialize, get_settings and
 * set_prompt_suggestions_paused; a side_question it answers with the next entry of `side` (an object is the response,
 * { error } an error, 'hold' no answer at all); a message is a turn that replies "ok" and then suggests "Run the tests",
 * except the message "slow", whose turn ends only once release() is called. Every line the conversation writes is kept
 * in `seen` of its start.
 */
function scripted({ side = [] } = {}) {
  const starts = [];
  const held = [];
  const spawn = (command, args) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 62000 + starts.length;
    const seen = [];
    const out = (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); };
    const answer = (id, response) => out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    const end = () => {
      out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
      out({ type: 'prompt_suggestion', suggestion: 'Run the tests', uuid: `ps-${seen.length}`, session_id: SID });
    };
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        seen.push(m);
        const sub = m.type === 'control_request' ? m.request.subtype : '';
        if (sub === 'initialize') answer(m.request_id, { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1' }], current_permission_mode: 'default' });
        else if (sub === 'get_settings') answer(m.request_id, { applied: { model: 'claude-fake-1', effort: 'medium' }, effective: {} });
        else if (sub === 'side_question') {
          const next = side.length ? side.shift() : { response: 'A side answer.' };
          if (next === 'hold') continue;
          if (next && next.error) out({ type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error: next.error } });
          else answer(m.request_id, next);
        } else if (sub) answer(m.request_id, {});
        else if (m.type === 'user') {
          const text = m.message.content.map((b) => b.text || '').join('');
          out({ type: 'command_lifecycle', command_uuid: m.uuid, state: 'started', session_id: SID });
          out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd: '/w' });
          out({ type: 'user', message: m.message, session_id: SID, parent_tool_use_id: null, uuid: m.uuid, isReplay: true });
          out({ type: 'assistant', message: { model: 'claude-fake-1', id: `m-${seen.length}`, role: 'assistant', content: [{ type: 'text', text: 'ok' }] }, parent_tool_use_id: null, session_id: SID });
          if (text === 'slow') held.push(end); else end();
        }
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    starts.push({ args, seen });
    return c;
  };
  const release = () => { for (const f of held.splice(0)) f(); };
  return { spawn, starts, release };
}

module.exports = async ({ eq, tmp, root, wait }) => {
  const P = require(path.join(root, 'src', 'engines', 'claude', 'protocol.js'));
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const T0 = Date.parse('2026-12-14T08:00:00.000Z');
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const settle = (p) => p.then((v) => ({ v }), (e) => ({ e }));

  /* ---------- protocol.js: a request withdrawn by its signal ---------- */
  {
    const output = new PassThrough(), input = new PassThrough();
    const written = [];
    input.on('data', (d) => { for (const l of String(d).split('\n')) if (l.trim()) written.push(JSON.parse(l)); });
    const p = P.createProtocol({ output, input });
    const ctl = new AbortController();
    const asked = settle(p.request('side_question', { question: 'Why?' }, { timeout: 0, signal: ctl.signal }));
    await wait(10);
    const id = written[0] && written[0].request_id;
    ctl.abort(new Error('Side question cancelled'));
    const r = await asked;
    await wait(10);
    eq([r.e && r.e.code, r.e && r.e.message], ['cancelled', 'Side question cancelled'], 'a request whose signal aborts rejects as cancelled, with the reason\'s words');
    eq(written.map((m) => [m.type, m.request_id === id]), [['control_request', true], ['control_cancel_request', true]],
      'and the program is sent a control_cancel_request with the request\'s id, as the Agent SDK withdraws one');
    output.write(`${JSON.stringify({ type: 'control_response', response: { subtype: 'success', request_id: id, response: { response: 'late' } } })}\n`);
    await wait(10);
    eq(p.waiting, 0, 'an answer that comes after the withdrawal is dropped');

    const gone = new AbortController();
    gone.abort(new Error('Side question superseded by a newer one'));
    const before = written.length;
    const r2 = await settle(p.request('side_question', { question: 'Again?' }, { signal: gone.signal }));
    eq([r2.e && r2.e.code, r2.e && r2.e.message, written.length - before], ['cancelled', 'Side question superseded by a newer one', 0],
      'a request whose signal has aborted already is not sent at all');

    const kept = new AbortController();
    const r3 = settle(p.request('get_usage', {}, { signal: kept.signal }));
    await wait(10);
    const id3 = written[written.length - 1].request_id;
    output.write(`${JSON.stringify({ type: 'control_response', response: { subtype: 'success', request_id: id3, response: { ok: 1 } } })}\n`);
    const got = await r3;
    kept.abort();
    await wait(10);
    eq([got.v, written.filter((m) => m.type === 'control_cancel_request').length], [{ ok: 1 }, 1], 'a request answered first is not withdrawn by a later abort');

    const timed = settle(p.request('side_question', { question: 'Slow?' }, { timeout: 30, signal: new AbortController().signal }));
    const r4 = await timed;
    eq(r4.e && r4.e.code, 'timeout', 'a request with a signal still times out by its timeout');
    p.close();
  }

  /* ---------- mapper.js: the promptSuggestion event ---------- */
  {
    const m = M.createMapper({ now: () => T0, durable: () => [], newTurnId: () => 'own-1', claudeDir: () => '' });
    eq(m.feed({ type: 'prompt_suggestion', suggestion: 'Run the tests', uuid: 'u1', session_id: SID }), [{ type: 'promptSuggestion', suggestion: 'Run the tests', at: T0 }],
      'the program\'s prompt_suggestion is a promptSuggestion event');
    eq(m.feed({ type: 'prompt_suggestion', session_id: SID }), [{ type: 'promptSuggestion', suggestion: '', at: T0 }], 'one without a suggestion takes the last one back');
    const evs = [
      ...m.feed({ type: 'system', subtype: 'compact_boundary', uuid: 'cb-1', compact_metadata: { trigger: 'auto', pre_tokens: 1000 }, session_id: SID }),
      ...m.feed({ type: 'prompt_suggestion', suggestion: 'Go on', session_id: SID }),
      ...m.feed({ type: 'user', isSynthetic: true, message: { role: 'user', content: 'The summary.' }, session_id: SID }),
    ];
    eq(evs.map((e) => [e.type, e.summary || e.suggestion || '']), [['promptSuggestion', 'Go on'], ['compaction', 'The summary.']],
      'a suggestion that comes between a compaction and its summary leaves the compaction waiting for the summary');
    const page = (events) => VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...events], null, () => T0).items;
    eq(page([{ type: 'promptSuggestion', suggestion: 'Go on', at: T0 }]), page([]), 'a page that does not know the event draws nothing for it');
  }

  const config = tmp('claude-conv-features-config');
  const cwd = tmp('claude-conv-features-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  /* Whatever provider the check's own environment chooses: a third-party one starts the program without suggestions
     (96zzg3-engine-claude-suggestions-provider.js). */
  for (const k of Object.keys(env)) if (/^CLAUDE_CODE_USE_/.test(k) || k === C.SUGGESTION_VAR) delete env[k];
  const conversation = (fake, more = {}, settings = () => ({})) => C.createConversation({
    ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }], claudeSettings: settings },
    cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null, ...more,
  });
  const listen = (c) => { const evs = []; c.on((ev) => evs.push(ev)); return evs; };
  const requests = (start, subtype) => start.seen.filter((m) => m.type === 'control_request' && m.request.subtype === subtype).map((m) => m.request);
  const cancels = (start) => start.seen.filter((m) => m.type === 'control_cancel_request').map((m) => m.request_id);
  const idOf = (start, subtype, n = 0) => start.seen.filter((m) => m.type === 'control_request' && m.request.subtype === subtype)[n].request_id;

  /* ---------- prompt suggestions ---------- */
  {
    const fake = scripted();
    const c = conversation(fake);
    const evs = listen(c);
    await withTimeout(c.send('Fix the parser.'), 5000, 'the first turn');
    await wait(20);
    eq(requests(fake.starts[0], 'initialize')[0].promptSuggestions, true, 'the program is started with prompt suggestions on, as Claude Code\'s panel starts it when its setting is not set');
    eq(evs.filter((e) => e.type === 'promptSuggestion').map((e) => e.suggestion), ['Run the tests'], 'the suggestion the program sends after the turn reaches the page');
    eq(requests(fake.starts[0], 'set_prompt_suggestions_paused'), [], 'a page that can be seen does not pause them');
    c.pauseSuggestions(true);
    c.pauseSuggestions(true);
    await wait(20);
    c.pauseSuggestions(false);
    await wait(20);
    eq(requests(fake.starts[0], 'set_prompt_suggestions_paused').map((r) => r.paused), [true, false],
      'the page hidden pauses them and shown again lets them go on, each told once');
    c.pauseSuggestions(true);
    c.stop('the check restarts it');
    await c.stopped();
    await withTimeout(c.send('Again.'), 5000, 'the turn of the next process');
    await wait(20);
    const second = fake.starts[1].seen;
    const at = (sub) => second.findIndex((m) => m.type === 'control_request' && m.request.subtype === sub);
    eq([requests(fake.starts[1], 'set_prompt_suggestions_paused').map((r) => r.paused), at('initialize') < at('set_prompt_suggestions_paused')], [[true], true],
      'the next process is told the pause after its initialize, since it starts with suggestions going');
    c.dispose();
  }
  {
    const settings = { promptSuggestions: false };
    const fake = scripted();
    const c = conversation(fake, {}, () => settings);
    await withTimeout(c.send('Hello.'), 5000, 'the turn');
    await wait(20);
    eq([requests(fake.starts[0], 'initialize')[0].promptSuggestions, requests(fake.starts[0], 'set_prompt_suggestions_paused').length], [false, 0],
      'with the setting off the program is started without suggestions, and is not told to pause them');
    c.dispose();
  }
  {
    const settings = { promptSuggestions: true };
    const fake = scripted();
    const c = conversation(fake, {}, () => settings);
    await withTimeout(c.send('Hello.'), 5000, 'the turn');
    settings.promptSuggestions = false;
    c.pauseSuggestions(false);
    await wait(20);
    eq(requests(fake.starts[0], 'set_prompt_suggestions_paused').map((r) => r.paused), [true], 'the setting turned off while the program runs pauses its suggestions');
    c.dispose();
  }

  /* ---------- side questions ---------- */
  {
    const fake = scripted({ side: [{ response: 'We renamed the parser.', synthetic: false }] });
    const c = conversation(fake);
    const r = await withTimeout(c.sideQuestion('  What did we change?  '), 5000, 'the side question');
    eq(r, { response: 'We renamed the parser.', synthetic: false }, 'a side question is answered with the program\'s response');
    eq([fake.starts.length, fake.starts[0].seen.filter((m) => m.type === 'user').length], [1, 0], 'a program that did not run is started for it, without a message');
    eq(requests(fake.starts[0], 'side_question'), [{ subtype: 'side_question', question: 'What did we change?' }], 'the request carries the question, and no history when there is none');
    c.dispose();
  }
  {
    const fake = scripted({ side: [{ response: 'Sure.', synthetic: true, refusal_fallback: { original_model: 'claude-fake-1', fallback_model: 'claude-fake-2', content: 'The first model declined; another answered.' } },
      { response: null }, { error: 'Unsupported control request subtype: side_question' }] });
    const c = conversation(fake);
    const history = [{ question: 'a?', response: 'A.' }, { question: 'b?', response: 'B.', fallbackNotice: 'Another model answered.' }, { question: 'still asking' }];
    const r1 = await withTimeout(c.sideQuestion('c?', { history }), 5000, 'the first side question');
    eq(requests(fake.starts[0], 'side_question')[0].history, [{ question: 'a?', response: 'A.' }, { question: 'b?', response: 'B.', fallback_notice: 'Another model answered.' }],
      'the thread before goes as the program reads it, answered questions only');
    eq(r1, { response: 'Sure.', synthetic: true, fallbackNotice: 'The first model declined; another answered.' }, 'a reply the program wrote, and the notice of a model that refused, are said');
    eq(await withTimeout(c.sideQuestion('d?'), 5000, 'the second side question'), { response: null, synthetic: false }, 'no response is null');
    eq(await withTimeout(c.sideQuestion('e?'), 5000, 'the third side question'), { error: 'Unsupported control request subtype: side_question', code: 'failed' },
      'a program that refuses the request gives an error, and the call does not reject');
    c.dispose();
  }
  {
    const fake = scripted({ side: ['hold', { response: 'The newer answer.' }, 'hold', 'hold'] });
    const c = conversation(fake);
    await withTimeout(c.send('Start.'), 5000, 'the start');
    const first = c.sideQuestion('first?');
    await wait(20);
    const second = await withTimeout(c.sideQuestion('second?'), 5000, 'the newer side question');
    const r1 = await withTimeout(first, 5000, 'the superseded side question');
    eq([r1, second], [{ error: 'Side question superseded by a newer one', code: 'superseded' }, { response: 'The newer answer.', synthetic: false }],
      'a newer side question takes the place of one not answered yet, as in Claude Code\'s panel');
    eq(cancels(fake.starts[0]), [idOf(fake.starts[0], 'side_question', 0)], 'and the program is told to drop the older one');
    const ctl = new AbortController();
    const third = c.sideQuestion('third?', { signal: ctl.signal });
    await wait(20);
    ctl.abort();
    eq(await withTimeout(third, 5000, 'the cancelled side question'), { error: 'Side question cancelled', code: 'cancelled' }, 'aborting its signal withdraws it');
    eq(cancels(fake.starts[0]).length, 2, 'the program is told of that too');
    c.dispose();
  }
  {
    const fake = scripted({ side: ['hold'] });
    const c = conversation(fake, { sideQuestionMs: 60 });
    await withTimeout(c.send('Start.'), 5000, 'the start');
    eq(await withTimeout(c.sideQuestion('late?'), 5000, 'the timed-out side question'), { error: 'Side question timed out', code: 'timeout' },
      'one the program does not answer in time is withdrawn as timed out');
    eq(cancels(fake.starts[0]), [idOf(fake.starts[0], 'side_question', 0)], 'with a control_cancel_request');
    c.dispose();
  }
  {
    const fake = scripted({ side: [{ response: 'Beside the turn.' }] });
    const c = conversation(fake);
    const turn = c.send('slow');
    await wait(50);
    const statusBefore = c.status;
    const r = await withTimeout(c.sideQuestion('meanwhile?'), 5000, 'the side question during a turn');
    const statusAfter = c.status;
    fake.release();
    await withTimeout(turn, 5000, 'the slow turn');
    eq([statusBefore, r.response, statusAfter, requests(fake.starts[0], 'interrupt').length], ['working', 'Beside the turn.', 'working', 0],
      'a side question asked while a turn runs is answered beside it, and the turn goes on');
    c.dispose();
  }
  {
    const fake = scripted();
    const c = conversation(fake);
    eq([await c.sideQuestion('   '), fake.starts.length], [{ error: 'A side question cannot be empty.', code: 'empty' }, 0], 'an empty side question starts nothing');
    c.dispose();
    const other = conversation(scripted(), { elsewhere: () => ({ entrypoint: 'cli' }) });
    const r = await withTimeout(other.sideQuestion('there?'), 5000, 'the side question of a conversation open elsewhere');
    eq([r.code, /open in a terminal/.test(r.error)], ['elsewhere', true], 'a conversation open in a terminal says so instead of starting a second program');
    other.dispose();
  }
};
