// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation resumed from a transcript whose last session left a background command running
 * (src/engines/claude/conversation.js, mapper.js). As it starts, the program tells of that command (a task_notification
 * with reason unfinished_at_resume); once the first message has come it writes a notice of it into the transcript and
 * takes it up with a result of no turns marked as a task notification's, before it starts on the message, and only then
 * writes the message into the transcript. That result does not end the user's turn, which ends with the reply; the
 * message the conversation wrote is not another process's when it shows up in the transcript; and the notice comes in
 * the turn, marked so that the page draws no line for it, as Claude Code's panel shows none while the conversation
 * runs. The same holds when the program first runs a turn of its own to its result and then starts on the message.
 * The messages are shaped like those of Claude Code 2.1.347 run as the engine runs it, with made-up ids; the program is
 * a stand-in in this process.
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a';
/* The cost the transcript last recorded, which the program carries on. */
const PREV = 1.25;
const CAPS = ['interrupt_send_now_v1', 'msg_lifecycle_v1', 'lifecycle_idle_v1'];
const SUMMARY = 'Background shell command didn\'t finish before the previous session ended';
const NOTICE = `<task-notification>\n<task-id>bfake01</task-id>\n<tool-use-id>toolu_fake_bg_1</tool-use-id>\n<status>stopped</status>\n<summary>${SUMMARY}</summary>\n<note>No completion record was found for it in the previous session.</note>\n</task-notification>`;

/*
 * A spawn whose program goes on with the transcript `file`. `own` is what it does of its own before it starts on the
 * first message: 'notice' (the notice of the command the last session left running, as above), 'turn' (a turn it
 * answers, to its result) or '' (nothing). With `late`, it writes the message into the transcript only after the turn's
 * result. Before it replays the message it waits for go(), while `paused` is true.
 */
function resuming(file, { own = 'notice', late = false } = {}) {
  const starts = [];
  const state = { paused: false, go: () => {} };
  const spawn = (command, args) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 63000 + starts.length;
    const seen = [];
    let n = 0;
    const out = (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify({ ...m, session_id: SID, uuid: m.uuid || `out-${starts.length}-${++n}` })}\n`); };
    const rec = (o) => fs.appendFileSync(file, `${JSON.stringify({ parentUuid: null, isSidechain: false, cwd: '/w', sessionId: SID, version: '2.1.347', entrypoint: 'sdk-cli',
      timestamp: new Date().toISOString(), ...o })}\n`);
    const answer = (id, response) => out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    const init = () => out({ type: 'system', subtype: 'init', model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd: '/w', capabilities: CAPS });
    const zero = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
    if (own === 'notice') {
      out({ type: 'system', subtype: 'task_notification', task_id: 'bfake01', tool_use_id: 'toolu_fake_bg_1', status: 'stopped', reason: 'unfinished_at_resume',
        output_file: '', summary: SUMMARY });
    }
    let took = false;
    const run = (m) => {
      if (own === 'notice') rec({ type: 'user', uuid: 'aaaaaaaa-0000-4000-8000-000000000101', promptSource: 'system', origin: { kind: 'task-notification' },
        message: { role: 'user', content: NOTICE } });
      out({ type: 'command_lifecycle', command_uuid: m.uuid, state: 'queued' });
      init();
      let spent = PREV;
      if (own === 'notice') {
        out({ type: 'result', subtype: 'success', is_error: false, duration_ms: 0, duration_api_ms: 0, num_turns: 0, stop_reason: null, result: '',
          total_cost_usd: PREV, usage: zero, modelUsage: {}, origin: { kind: 'task-notification' } });
      } else if (own === 'turn') {
        out({ type: 'assistant', message: { model: 'claude-fake-1', id: 'm-own', role: 'assistant', content: [{ type: 'text', text: 'Noted.' }] }, parent_tool_use_id: null });
        spent = Math.round((spent + 0.02) * 1e6) / 1e6;
        out({ type: 'result', subtype: 'success', is_error: false, num_turns: 1, stop_reason: 'end_turn', result: 'Noted.', total_cost_usd: spent,
          usage: { ...zero, input_tokens: 5, output_tokens: 2 }, modelUsage: {}, origin: { kind: 'task-notification' } });
      }
      out({ type: 'command_lifecycle', command_uuid: m.uuid, state: 'started' });
      const mine = () => rec({ type: 'user', uuid: m.uuid, promptSource: 'sdk', turnOrigin: 'sdk', message: m.message });
      /* The program writes the message into the transcript a little after it said it started on it. */
      if (!late) setTimeout(mine, 30);
      init();
      out({ type: 'system', subtype: 'status', status: 'requesting', user_message_uuids: [m.uuid] });
      const reply = () => {
        state.paused = false;
        out({ type: 'user', message: m.message, parent_tool_use_id: null, uuid: m.uuid, isReplay: true });
        out({ type: 'assistant', message: { model: 'claude-fake-1', id: 'm-ok', role: 'assistant', content: [{ type: 'text', text: 'OK1' }] }, parent_tool_use_id: null,
          uuid: 'aaaaaaaa-0000-4000-8000-000000000102' });
        rec({ type: 'assistant', uuid: 'aaaaaaaa-0000-4000-8000-000000000102', parentUuid: m.uuid,
          message: { role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'OK1' }], stop_reason: 'end_turn' } });
        spent = Math.round((spent + 0.005) * 1e6) / 1e6;
        out({ type: 'result', subtype: 'success', is_error: false, num_turns: 1, stop_reason: 'end_turn', result: 'OK1', total_cost_usd: spent,
          usage: { ...zero, input_tokens: 10, output_tokens: 3 }, modelUsage: {}, user_message_uuid: m.uuid, user_message_uuids: [m.uuid], terminal_reason: 'completed' });
        out({ type: 'command_lifecycle', command_uuid: m.uuid, state: 'completed' });
        rec({ type: 'cost-state', totalCostUSD: spent });
        if (late) setTimeout(mine, 50);
      };
      if (own) { state.paused = true; state.go = reply; } else reply();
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
        else if (sub) answer(m.request_id, {});
        else if (m.type === 'user' && !took) { took = true; run(m); }
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    starts.push({ args, seen });
    return c;
  };
  return { spawn, starts, state };
}

module.exports = async ({ eq, tmp, wait, root }) => {
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const T0 = Date.parse('2026-12-12T08:00:00.000Z');
  const until = async (f, ms = 5000) => { const end = Date.now() + ms; while (!f()) { if (Date.now() > end) return false; await wait(10); } return true; };
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  /* How long records another process wrote stay unheard before the program is stopped for them (staleSettleMs). The
     default is as long as until() waits, so a check that waits for the stop with until() would race it. */
  const SETTLE = 300;

  /* A conversation on a transcript of one turn that started a command in the background and never saw it end, the cost
     recorded after it; and its events. */
  const resumed = (name, how) => {
    const config = tmp(`resume-notice-config-${name}`);
    const cwd = tmp(`resume-notice-cwd-${name}`);
    const dir = path.join(config, 'projects', S.projectName(cwd));
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${SID}.jsonl`);
    const line = (o) => `${JSON.stringify({ parentUuid: null, isSidechain: false, cwd, sessionId: SID, version: '2.1.347', entrypoint: 'claude-vscode', timestamp: '2026-12-12T07:00:00.000Z', ...o })}\n`;
    fs.writeFileSync(file, [
      line({ type: 'user', uuid: 'aaaaaaaa-0000-4000-8000-000000000001', message: { role: 'user', content: 'Start a long sleep in the background.' } }),
      line({ type: 'assistant', uuid: 'aaaaaaaa-0000-4000-8000-000000000002', message: { role: 'assistant', model: 'claude-fake-1', id: 'm-1',
        content: [{ type: 'tool_use', id: 'toolu_fake_bg_1', name: 'Bash', input: { command: 'sleep 900', run_in_background: true } }] } }),
      line({ type: 'user', uuid: 'aaaaaaaa-0000-4000-8000-000000000003', message: { role: 'user',
        content: [{ type: 'tool_result', tool_use_id: 'toolu_fake_bg_1', content: 'Command running in background with ID: bfake01.' }] } }),
      line({ type: 'assistant', uuid: 'aaaaaaaa-0000-4000-8000-000000000004', message: { role: 'assistant', model: 'claude-fake-1', id: 'm-2',
        content: [{ type: 'text', text: 'STARTED' }], stop_reason: 'end_turn' } }),
      line({ type: 'cost-state', totalCostUSD: PREV }),
    ].join(''));
    const fake = resuming(file, how);
    const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
    const c = C.createConversation({ ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }] },
      cwd, sessionId: SID, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null, staleSettleMs: SETTLE });
    const evs = [];
    c.on((ev) => evs.push(ev));
    return { c, evs, fake, file, cwd };
  };
  /* The page's items of the events, with the turn each is in. */
  const page = (evs) => VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], null, () => T0).items;

  /* ---------- the notice the program takes up as it goes on with the transcript ---------- */
  {
    const { c, evs, fake } = resumed('notice', { own: 'notice' });
    await c.history();
    const done = c.send('Reply with the single word OK1.');
    await until(() => fake.state.paused);
    await wait(80);
    const caught = await c.catchUp();
    eq([caught, c.running(), c.status], [0, true, 'working'],
      'the result of the notice the program takes up before it starts on the message does not end the user\'s turn: nothing is another process\'s, and the program keeps running');
    fake.state.go();
    const end = await withTimeout(done, 5000, 'the user\'s turn');
    const uuid = fake.starts[0].seen.find((m) => m.type === 'user').uuid;
    const starts = evs.filter((e) => e.type === 'turnStart'), ends = evs.filter((e) => e.type === 'turnEnd');
    eq([starts.map((e) => e.turnId), ends.map((e) => [e.turnId, e.reason]), end && end.turnId, fake.starts.length],
      [[`turn-${uuid}`], [[`turn-${uuid}`, 'endTurn']], `turn-${uuid}`, 1],
      'the turn begun for the message is the only one, it ends with the reply\'s result, and the program it started on is the only one');
    const inTurn = evs.slice(evs.indexOf(starts[0]), evs.indexOf(ends[0]) + 1).filter((e) => ['userMessage', 'text', 'turnEnd'].includes(e.type))
      .map((e) => (e.type === 'userMessage' ? `${e.synthetic ? `notice ${e.origin}` : 'message'}: ${e.text.includes(SUMMARY) ? 'the summary' : e.text}` : e.type === 'text' ? `reply: ${e.delta}` : e.type));
    eq(inTurn, ['message: Reply with the single word OK1.', 'notice task-notification: the summary', 'reply: OK1', 'turnEnd'],
      'the notice shows in the turn, after the message the turn was begun for, which shows as it is written, and before its reply');
    eq(evs.filter((e) => e.type === 'usage' && typeof e.costUsd === 'number').map((e) => Math.round(e.costUsd * 1e6) / 1e6), [0.005],
      'the cost of the turn is the reply\'s, not what the transcript had recorded');
    const items = page(evs);
    const turn = items.find((it) => it.kind === 'user' && it.text === 'Reply with the single word OK1.');
    const notice = items.find((it) => it.kind === 'notice' && it.origin === 'task-notification');
    const reply = items.find((it) => it.kind === 'text' && /OK1/.test(it.text || ''));
    const told = evs.find((e) => e.type === 'userMessage' && e.origin === 'task-notification');
    eq([!!turn, notice || null, !!reply && !!turn && reply.turn === turn.turn, !!told && told.noLine],
      [true, null, true, true], 'the page shows the message and the reply in one turn and draws no line for the notice, which the engine marks noLine, as Claude Code\'s panel draws none for a task\'s end while the conversation runs');
    c.dispose();
  }

  /* ---------- a turn of the program's own before it starts on the message ---------- */
  {
    const { c, evs, fake } = resumed('turn', { own: 'turn' });
    await c.history();
    const done = c.send('Reply with the single word OK1.');
    await until(() => fake.state.paused);
    await wait(80);
    const caught = await c.catchUp();
    eq([caught, c.running(), c.status], [0, true, 'working'], 'the result of a turn the program ran of its own before the message does not end the user\'s turn');
    fake.state.go();
    const end = await withTimeout(done, 5000, 'the user\'s turn');
    eq([evs.filter((e) => e.type === 'turnStart').length, evs.filter((e) => e.type === 'turnEnd').length, end && end.reason,
      evs.filter((e) => e.type === 'text').map((e) => e.delta.trim())], [1, 1, 'endTurn', ['Noted.', 'OK1']],
    'its reply and the user\'s come in the one turn, which ends with the reply to the message');
    eq(evs.filter((e) => e.type === 'usage' && typeof e.costUsd === 'number').map((e) => Math.round(e.costUsd * 1e6) / 1e6), [0.025],
      'the turn\'s cost counts the turn of the program\'s own as well, once');
    c.dispose();
  }

  /* ---------- the message the conversation wrote, in the transcript after its turn ---------- */
  {
    const { c, evs, fake, file, cwd } = resumed('late', { own: '', late: true });
    await c.history();
    await withTimeout(c.send('Reply with the single word OK1.'), 5000, 'the turn');
    const uuid = fake.starts[0].seen.find((m) => m.type === 'user').uuid;
    await until(() => fs.readFileSync(file, 'utf8').includes(`"uuid":"${uuid}"`));
    const caught = await c.catchUp();
    eq([caught, c.running(), c.status, evs.filter((e) => e.type === 'turnStart').length], [0, true, 'idle', 1],
      'the conversation\'s own message, which the program wrote into the transcript after the turn\'s result, is not another process\'s: its program keeps running');
    fs.appendFileSync(file, `${JSON.stringify({ parentUuid: null, isSidechain: false, cwd, sessionId: SID, type: 'user', uuid: 'aaaaaaaa-0000-4000-8000-000000000201',
      entrypoint: 'cli', timestamp: new Date().toISOString(), message: { role: 'user', content: 'from a terminal' } })}\n`);
    await c.catchUp();
    eq(await until(() => !c.running()), true, 'a message another process added still stops the program');
    c.dispose();
  }
};
