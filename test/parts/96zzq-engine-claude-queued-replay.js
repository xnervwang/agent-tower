// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The messages the user sends while a Claude Code turn runs. The program takes each up at the next tool result and
 * keeps it in its transcript as a queued_command attachment (src/engines/claude/mapper.js queuedUserOf): of no origin
 * for one sent on its stream-json input, as this engine sends one, or of kind human for one sent from Claude Code's
 * panel. Replayed (history.js), each is the user's message where the model read it, with the fields the running
 * conversation (conversation.js) gives it once the program takes it up, and given once; the program's other queued
 * commands are not the user's messages. The program here is a stand-in in this process that keeps its transcript as
 * Claude Code 2.1.346 does; ids, paths and words are made up.
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '7a6b5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c2d';
const T0 = Date.parse('2026-12-15T06:00:00.000Z');
const iso = (ms) => new Date(T0 + ms).toISOString();
const MODEL = 'claude-fake-1';

/*
 * A spawn that starts a stand-in program in this process, which keeps its transcript in `file` as the program does. Its
 * first message begins a turn that calls Bash and waits; a message sent while it waits is queued (command_lifecycle
 * queued). go() gives the call's result, takes the queued messages up (started, replayed, kept as queued_command
 * attachments with no origin) and ends the turn with a reply.
 */
function standIn(file) {
  let parent = null;
  const keep = (ms, uuid, o) => {
    const r = { parentUuid: parent, isSidechain: false, userType: 'external', entrypoint: 'sdk-cli', cwd: '/w', sessionId: SID, version: '2.1.346', timestamp: iso(ms), uuid, ...o };
    parent = uuid;
    fs.appendFileSync(file, `${JSON.stringify(r)}\n`);
  };
  const state = { go: () => {} };
  state.spawn = () => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 63100;
    const out = (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); };
    const answer = (id, response) => out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    const reply = (ms, uuid, id, content, stop) => {
      const message = { model: MODEL, id, role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 10, output_tokens: 5 } };
      keep(ms, uuid, { type: 'assistant', message });
      out({ type: 'assistant', message, parent_tool_use_id: null, session_id: SID, uuid, timestamp: iso(ms) });
    };
    const waiting = [];
    let busy = false, buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        const sub = m.type === 'control_request' ? m.request.subtype : '';
        if (sub === 'initialize') answer(m.request_id, { commands: [], models: [{ value: 'default', resolvedModel: MODEL }], current_permission_mode: 'default' });
        else if (sub === 'get_settings') answer(m.request_id, { applied: { model: MODEL, effort: 'medium' }, effective: {} });
        else if (sub) answer(m.request_id, {});
        else if (m.type === 'user' && busy) {
          waiting.push(m);
          out({ type: 'command_lifecycle', command_uuid: m.uuid, state: 'queued', session_id: SID });
        } else if (m.type === 'user') {
          busy = true;
          out({ type: 'command_lifecycle', command_uuid: m.uuid, state: 'started', session_id: SID });
          out({ type: 'system', subtype: 'init', session_id: SID, model: MODEL, permissionMode: 'default', tools: [], cwd: '/w' });
          keep(1000, m.uuid, { type: 'user', message: m.message });
          out({ type: 'user', message: m.message, session_id: SID, parent_tool_use_id: null, uuid: m.uuid, timestamp: iso(1000), isReplay: true });
          reply(2000, 'a-live-1', 'msg-live-1', [{ type: 'tool_use', id: 'toolu_live1', name: 'Bash', input: { command: 'sleep 30' } }], 'tool_use');
          state.go = () => {
            const result = [{ type: 'tool_result', tool_use_id: 'toolu_live1', content: 'slept', is_error: false }];
            keep(32000, 'r-live-1', { type: 'user', message: { role: 'user', content: result }, toolUseResult: { stdout: 'slept', stderr: '' } });
            out({ type: 'user', message: { role: 'user', content: result }, parent_tool_use_id: null, session_id: SID, uuid: 'r-live-1', timestamp: iso(32000) });
            waiting.forEach((q, n) => {
              const ms = 32010 + n * 10;
              out({ type: 'command_lifecycle', command_uuid: q.uuid, state: 'started', session_id: SID });
              keep(ms, `att-live-${n}`, { type: 'attachment',
                attachment: { type: 'queued_command', prompt: q.message.content, source_uuid: q.uuid, delivery_id: `d-live-${n}`, commandMode: 'prompt', timestamp: iso(ms) } });
              out({ type: 'user', message: q.message, session_id: SID, parent_tool_use_id: null, uuid: q.uuid, timestamp: iso(ms), isReplay: true });
            });
            reply(33000, 'a-live-2', 'msg-live-2', [{ type: 'text', text: 'Both are done.' }], 'end_turn');
            out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 2, total_cost_usd: 0, usage: {}, session_id: SID });
          };
        }
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    return c;
  };
  return state;
}

module.exports = async ({ eq, tmp, root, wait }) => {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  /* What a list of events says, as lines: each turn's start and end, the messages, the calls' results and the replies. */
  const shape = (evs) => evs.filter((e) => ['turnStart', 'turnEnd', 'userMessage', 'toolResult', 'text'].includes(e.type)).map((e) => {
    if (e.type === 'turnStart') return `start ${e.turnId}${e.unsolicited ? ' unsolicited' : ''}`;
    if (e.type === 'turnEnd') return `end ${e.turnId} ${e.reason}`;
    if (e.type === 'toolResult') return `result ${e.id}`;
    if (e.type === 'text') return `text ${e.delta}`;
    return `${e.synthetic ? e.origin || 'notice' : 'user'}: ${e.text}`;
  });
  const users = (evs) => evs.filter((e) => e.type === 'userMessage');

  /* ---------- mapper.js queuedUserOf: whose a queued command is ---------- */
  {
    const att = (a) => ({ type: 'attachment', uuid: 'att-u', timestamp: iso(5000), attachment: { type: 'queued_command', prompt: 'Words.', source_uuid: 'q-u', timestamp: iso(5000), ...a } });
    const notice = att({ commandMode: 'task-notification', prompt: '<task-notification>\n<task-id>bfake01</task-id>\n<status>completed</status>\n</task-notification>' });
    eq([M.queuedUserOf(notice).origin, M.queuedUserOf(att({ commandMode: 'prompt' })).origin, M.queuedUserOf(att({ commandMode: 'prompt', origin: { kind: 'human' } })).origin,
      M.queuedUserOf(att({ commandMode: 'task-notification', origin: { kind: 'task-notification', producer: 'p' } })).origin],
    [{ kind: 'task-notification' }, undefined, { kind: 'human' }, { kind: 'task-notification', producer: 'p' }],
    'a task\'s notice an older program kept as a queued command with no origin has a task notification\'s origin; a prompt keeps the origin it has, or none');
    eq([H.originOf(M.queuedUserOf(notice)), H.originOf(M.queuedUserOf(att({ commandMode: 'prompt' })))], ['task-notification', 'typed'],
      'so the notice is a task\'s, not a message the user typed');
  }

  /* ---------- while the conversation runs, and the same turn replayed from the transcript the program kept ---------- */
  const config = tmp('claude-queued-config');
  const cwd = tmp('claude-queued-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  {
    const project = path.join(config, 'projects', '-fake-queued-live');
    fs.mkdirSync(project, { recursive: true });
    const file = path.join(project, `${SID}.jsonl`);
    const fake = standIn(file);
    const c = C.createConversation({
      ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }], claudeSettings: () => ({}) },
      cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null, now: () => T0,
    });
    const live = [];
    c.on((ev) => live.push(ev));
    const first = c.send('Run the long check.');
    await wait(60);
    const second = c.send('Also look at the logs.', { files: [{ path: '/w/src/parse.js', opened: true }], images: [{ data: 'iVBORw0KGgo=', mediaType: 'image/png' }] });
    const third = c.send('Then summarize.');
    await wait(60);
    eq(c.queued().map((q) => q.text), ['Also look at the logs.', 'Then summarize.'], 'the two messages sent while the turn runs wait in the program\'s queue');
    fake.go();
    await withTimeout(Promise.all([first, second, third]), 5000, 'the turn');
    await wait(20);
    c.dispose();
    const [u1, u2, u3] = users(live).filter((e) => !e.held).map((e) => e.messageId);
    eq(shape(live), [`start turn-${u1}`, 'user: Run the long check.', 'user: Also look at the logs.', 'user: Then summarize.', 'result toolu_live1', 'user: Also look at the logs.', 'user: Then summarize.',
      'text Both are done.', `end turn-${u1} endTurn`],
    'while the conversation runs, the messages sent during the turn are given as they are written, and again once the program takes them up, after the result they came with');
    eq(users(live).map((e) => !!e.held), [false, true, true, false, false], 'the first as it begins the turn; the two sent during it held, then taken');
    const taken = live.filter((e) => !(e.type === 'userMessage' && e.held));
    const replay = await H.historyOf(file);
    eq(shape(replay), shape(taken), 'replayed, they are in that turn where the model read them, as they came while it ran once taken');
    const timeless = (evs) => users(evs).map((e) => ({ ...e, at: 0 }));
    eq(timeless(replay), timeless(taken), 'each with the fields it had while the conversation ran: its words, its own id, and the editor\'s file and image it carried');
    eq([users(taken).map((e) => e.at), users(replay).map((e) => e.at)], [[T0, T0, T0], [T0 + 1000, T0 + 32010, T0 + 32020]],
      'while it ran each was given at the time the engine wrote it or the program started on it (the stand-in\'s clock stands still); replayed, at the time its record has');
    eq(users(replay)[1], { type: 'userMessage', text: 'Also look at the logs.', at: T0 + 32010, messageId: u2,
      attachments: [{ kind: 'file', name: 'parse.js', path: '/w/src/parse.js', opened: true }, { kind: 'image', name: 'image 1', mediaType: 'image/png', data: 'iVBORw0KGgo=' }] },
    'a message with the file open in the editor and an image has them as its attachments, the editor\'s file first');
    eq([u3 && u3 !== u2, users(replay).filter((e) => e.synthetic).length], [true, 0], 'none of them is given as a message nobody typed');
  }

  /* ---------- a transcript of Claude Code's panel ---------- */
  {
    const project = path.join(config, 'projects', '-fake-queued-panel');
    fs.mkdirSync(project, { recursive: true });
    const file = path.join(project, '8b7c6d5e-4f3a-4b2c-9d1e-0f9e8d7c6b5a.jsonl');
    let parent = null;
    const rec = (ms, uuid, o) => {
      const r = { parentUuid: parent, isSidechain: false, userType: 'external', entrypoint: 'claude-vscode', sessionId: '8b7c6d5e-4f3a-4b2c-9d1e-0f9e8d7c6b5a', timestamp: iso(ms), uuid, ...o };
      parent = uuid;
      return JSON.stringify(r);
    };
    const typed = (ms, uuid, text) => rec(ms, uuid, { type: 'user', message: { role: 'user', content: text }, origin: { kind: 'human' } });
    const call = (ms, uuid, id, name) => rec(ms, uuid, { type: 'assistant', message: { model: MODEL, id: `m-${uuid}`, role: 'assistant', content: [{ type: 'tool_use', id, name, input: {} }], stop_reason: 'tool_use' } });
    const say = (ms, uuid, text) => rec(ms, uuid, { type: 'assistant', message: { model: MODEL, id: `m-${uuid}`, role: 'assistant', content: [{ type: 'text', text }], stop_reason: 'end_turn' } });
    const results = (ms, uuid, id) => rec(ms, uuid, { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } });
    const queued = (ms, uuid, a) => rec(ms, uuid, { type: 'attachment', attachment: { type: 'queued_command', commandMode: 'prompt', timestamp: iso(ms), ...a }, renderedRole: 'system' });
    const human = { kind: 'human' };
    const selection = '<ide_selection>The user selected the lines 3 to 4 from /w/src/parse.js:\nlet x;\nlet y;\n\nThis may or may not be related to the current task.</ide_selection>';
    fs.writeFileSync(file, [
      typed(0, 'p-1', 'Fix the parser.'),
      call(1000, 'pa-1', 'tu_p1', 'Bash'),
      results(20000, 'pr-1', 'tu_p1'),
      queued(20000, 'pq-1', { prompt: 'Keep the old API.', source_uuid: 'ps-1', origin: human, humanTurn: true }),
      /* The same message kept again, an older program's notice of a task, a note for the model only, a coordinator's
         words and a message with nothing to show. */
      queued(20000, 'pq-1b', { prompt: 'Keep the old API.', source_uuid: 'ps-1', origin: human }),
      queued(20000, 'pq-n', { commandMode: 'task-notification', source_uuid: 'ps-n',
        prompt: '<task-notification>\n<task-id>bfake01</task-id>\n<status>completed</status>\n<summary>Background command "Build" completed (exit code 0)</summary>\n</task-notification>' }),
      queued(20000, 'pq-m', { prompt: 'A note for the model.', source_uuid: 'ps-m', isMeta: true }),
      queued(20000, 'pq-c', { prompt: 'Words of a coordinator.', source_uuid: 'ps-c', origin: { kind: 'coordinator' } }),
      queued(20000, 'pq-e', { prompt: [{ type: 'text', text: '  ' }], source_uuid: 'ps-e', origin: human }),
      /* Kept also as the record that begins a later turn. */
      queued(20000, 'pq-k', { prompt: 'Then run the tests.', source_uuid: 'p-2', origin: human }),
      call(21000, 'pa-2', 'tu_p2', 'Read'),
      results(30000, 'pr-2', 'tu_p2'),
      queued(30000, 'pq-2', { source_uuid: 'ps-2', origin: human,
        prompt: [{ type: 'text', text: selection }, { type: 'text', text: 'This part.' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBORw0KGgo=' } }] }),
      say(31000, 'pa-3', 'Fixed.'),
      /* Read once the turn was over. */
      queued(40000, 'pq-3', { prompt: 'One more thing.', source_uuid: 'ps-3', origin: human }),
      say(41000, 'pa-4', 'Sure.'),
      typed(50000, 'p-2', 'Then run the tests.'),
      say(51000, 'pa-5', 'Tests pass.'),
    ].join('\n') + '\n');
    const replay = await H.historyOf(file);
    const buildNotice = '<task-notification>\n<task-id>bfake01</task-id>\n<status>completed</status>\n<summary>Background command "Build" completed (exit code 0)</summary>\n</task-notification>';
    eq(shape(replay), ['start turn-p-1', 'user: Fix the parser.', 'result tu_p1', 'user: Keep the old API.', `task-notification: ${buildNotice}`, 'result tu_p2', 'user: This part.', 'text Fixed.', 'end turn-p-1 endTurn',
      'start turn-ps-3', 'user: One more thing.', 'text Sure.', 'end turn-ps-3 endTurn',
      'start turn-p-2', 'user: Then run the tests.', 'text Tests pass.', 'end turn-p-2 endTurn'],
    'the user\'s messages sent from the panel while a turn ran are in that turn where the model read them, each once; one kept also as a user record is given as that record; '
      + 'an older program\'s task notice is the task\'s notice where the model read it, not the user\'s, and a note for the model, a coordinator\'s words and an empty one are not the user\'s either; '
      + 'one read once the turn was over begins a turn as a typed message does');
    const at = (text) => users(replay).find((e) => e.text === text);
    eq([at('Keep the old API.'), at('This part.'), at('One more thing.')], [
      { type: 'userMessage', text: 'Keep the old API.', at: T0 + 20000, messageId: 'ps-1' },
      { type: 'userMessage', text: 'This part.', at: T0 + 30000, messageId: 'ps-2',
        attachments: [{ kind: 'selection', name: 'parse.js', path: '/w/src/parse.js', startLine: 3, endLine: 4, opened: true, text: selection.replace(/^<ide_selection>|<\/ide_selection>$/g, '').trim() },
          { kind: 'image', name: 'image 1', mediaType: 'image/png', data: 'iVBORw0KGgo=' }] },
      { type: 'userMessage', text: 'One more thing.', at: T0 + 40000, messageId: 'ps-3' },
    ], 'each is the message\'s own id (source_uuid) at the time the program took it up, with the lines selected in the editor and its image as its attachments');
    eq(replay.filter((e) => e.type === 'turnStart' && e.turnId === 'turn-ps-3').map((e) => [e.at, !!e.unsolicited]), [[T0 + 40000, false]],
      'the turn it begins begins when the program took it up, as the user\'s');
  }
};
