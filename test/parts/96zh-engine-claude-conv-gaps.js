// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code conversation sends and shows as Claude Code's own panel does (src/engines/claude/conversation.js
 * and mapper.js): the file open in the editor, or the lines selected in it, as a block of the editor's own that goes
 * only when it changed and is not the user's words; a model switched from the model menu as a line between turns, not
 * as a turn; the effort the menu shows once the program has stopped; the effort a reply names, as the program's level;
 * and whether a WebFetch call got the page. The messages are shaped like those of Claude Code 2.1.346 run with
 * stream-json, with made-up ids; the program is a stand-in in this process (scripted() below).
 */
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '3c2b1a09-8f7e-4d6c-9b5a-0f1e2d3c4b5a';

/*
 * A spawn that starts a stand-in program in this process, which answers initialize and get_settings, takes set_model as
 * the program does (it says so in a replayed local command, and no result follows), and runs each message as a turn
 * that replies "ok". get_settings gives the effort `efforts` names for the model in use. Every line the conversation
 * writes is kept in `seen` of its start.
 */
function scripted({ efforts = { 'claude-fake-1': 'medium', 'claude-fake-2': 'high' } } = {}) {
  const starts = [];
  const spawn = (command, args) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 61000 + starts.length;
    const seen = [];
    let model = 'claude-fake-1';
    const out = (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); };
    const answer = (id, response) => out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        seen.push(m);
        const sub = m.type === 'control_request' ? m.request.subtype : '';
        if (sub === 'initialize') answer(m.request_id, { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1', supportsEffort: true }, { value: 'claude-fake-2', resolvedModel: 'claude-fake-2', supportsEffort: true }], current_permission_mode: 'default' });
        else if (sub === 'get_settings') answer(m.request_id, { applied: { model, effort: efforts[model] || null }, effective: {} });
        else if (sub === 'set_model') {
          model = m.request.model;
          answer(m.request_id, {});
          out({ type: 'user', message: { role: 'user', content: `<local-command-stdout>Set model to \`${model}\`</local-command-stdout>` }, session_id: SID, parent_tool_use_id: null,
            uuid: `lc-${seen.length}`, timestamp: new Date().toISOString(), isReplay: true, local_command_run: { command: 'model', args: model } });
        } else if (sub) answer(m.request_id, {});
        else if (m.type === 'user') {
          out({ type: 'command_lifecycle', command_uuid: m.uuid, state: 'started', session_id: SID });
          out({ type: 'system', subtype: 'init', session_id: SID, model, permissionMode: 'default', tools: [], cwd: '/w' });
          out({ type: 'user', message: m.message, session_id: SID, parent_tool_use_id: null, uuid: m.uuid, isReplay: true });
          out({ type: 'assistant', message: { model, id: `m-${seen.length}`, role: 'assistant', content: [{ type: 'text', text: 'ok' }] }, parent_tool_use_id: null, session_id: SID });
          out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
        }
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    starts.push({ args, seen });
    return c;
  };
  return { spawn, starts };
}

module.exports = async ({ eq, tmp, root }) => {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const T0 = Date.parse('2026-12-12T08:00:00.000Z');
  let seq = 0;
  const mapper = () => M.createMapper({ now: () => T0, durable: () => [], newTurnId: () => `own-${++seq}`, claudeDir: () => '' });
  const feedAll = (m, msgs) => msgs.flatMap((x) => m.feed(x));
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const TAIL = 'This may or may not be related to the current task.';

  /* ---------- the editor's file and selection in a message ---------- */
  {
    const r = C.contentOf('Fix the parser.', { files: [{ path: '/w/src/cli.py', name: 'cli.py', opened: true }, { path: '/w/README.md', name: 'README.md' }] });
    eq(r.blocks.map((b) => b.text), [`<ide_opened_file>The user opened the file /w/src/cli.py in the IDE. ${TAIL}</ide_opened_file>`, 'Fix the parser.\n\n@/w/README.md'],
      'the file open in the editor goes before the text as Claude Code\'s panel words it, and only a file the user added is read (@)');
    eq(r.attachments, [{ kind: 'file', name: 'cli.py', path: '/w/src/cli.py', opened: true }, { kind: 'file', name: 'README.md', path: '/w/README.md' }],
      'each is an attachment, the editor\'s marked opened');
    const s = C.contentOf('Why?', { files: [{ path: '/w/a.js', name: 'a.js', text: 'let x = 1;', startLine: 3, endLine: 4, opened: true }] });
    eq(s.blocks.map((b) => b.text), [`<ide_selection>The user selected the lines 3 to 4 from /w/a.js:\nlet x = 1;\n\n${TAIL}</ide_selection>`, 'Why?'],
      'lines selected in the editor go as Claude Code\'s panel sends a selection');
    eq(s.attachments, [{ kind: 'selection', name: 'a.js', path: '/w/a.js', startLine: 3, endLine: 4, opened: true, text: `The user selected the lines 3 to 4 from /w/a.js:\nlet x = 1;\n\n${TAIL}` }],
      'with the lines on the attachment, and the text inside the <ide_selection> tags of the block sent for them');
    eq(C.contentOf('Look.', { files: [{ path: '/w/a.js', name: 'a.js', text: 'let x = 1;', startLine: 3, endLine: 3 }] }).blocks[0].text,
      'Look.\n\n/w/a.js:3:\n```\nlet x = 1;\n```', 'a selection the user added still goes in the text');
  }
  {
    const content = [{ type: 'text', text: `<ide_opened_file>The user opened the file /w/src/cli.py in the IDE. ${TAIL}</ide_opened_file>` },
      { type: 'text', text: `<ide_selection>The user selected the lines 7 to 9 from /w/b.py:\nprint(1)\n\n${TAIL}</ide_selection>` }, { type: 'text', text: 'What now?' }];
    eq(M.userText(content), 'What now?', 'the editor\'s blocks are not words of the user\'s, in a replay and in a title alike');
    eq(M.ideContextOf(content), [{ kind: 'file', name: 'cli.py', path: '/w/src/cli.py', opened: true },
      { kind: 'selection', name: 'b.py', path: '/w/b.py', startLine: 7, endLine: 9, opened: true, text: `The user selected the lines 7 to 9 from /w/b.py:\nprint(1)\n\n${TAIL}` }],
      'they are the attachments a page draws for them, a selection with the text inside its block\'s <ide_selection> tags');
    eq(M.ideContextOf([{ type: 'text', text: '<ide_opened_file>The user opened file /w/x.ts in editor.</ide_opened_file>' }]).map((a) => a.path), ['/w/x.ts'],
      'an older wording of the opened file is read as well');
    eq([M.userText([{ type: 'text', text: 'I pasted <ide_opened_file>x</ide_opened_file> here' }]), M.ideContextOf([{ type: 'text', text: 'plain' }])],
      ['I pasted <ide_opened_file>x</ide_opened_file> here', []], 'words around such a tag are the user\'s');
  }

  const config = tmp('claude-conv-gaps-config');
  const cwd = tmp('claude-conv-gaps-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  const conversation = (fake, more = {}) => C.createConversation({ ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }] },
    cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null, ...more });
  const listen = (c) => { const evs = []; c.on((ev) => evs.push(ev)); return evs; };
  /* What each message the conversation wrote said of the editor: its first block's tag, or '-'. */
  const ideOf = (fake) => fake.starts.flatMap((s) => s.seen).filter((x) => x.type === 'user').map((x) => {
    const t = x.message.content[0].text;
    const m = /^<(ide_opened_file|ide_selection)>.*?(\/w\/\S+)/s.exec(t);
    return m ? `${m[1]} ${m[2]}` : '-';
  });

  /* The editor's file goes once, again when it changes, not with a slash command, and again after it did not arrive. */
  {
    const fake = scripted();
    const c = conversation(fake);
    const evs = listen(c);
    const opened = (p) => ({ files: [{ path: p, name: path.basename(p), opened: true }] });
    await withTimeout(c.send('One.', opened('/w/cli.py')), 5000, 'the first message');
    await withTimeout(c.send('Two.', opened('/w/cli.py')), 5000, 'the second message');
    await withTimeout(c.send('Three.', opened('/w/README.md')), 5000, 'the third message');
    await withTimeout(c.send('/cost', opened('/w/cli.py')), 5000, 'the slash command');
    await withTimeout(c.send('Four.', opened('/w/cli.py')), 5000, 'the fourth message');
    eq(ideOf(fake), ['ide_opened_file /w/cli.py', '-', 'ide_opened_file /w/README.md', '-', 'ide_opened_file /w/cli.py'],
      'the file open in the editor goes with a message only when it differs from the one sent last, and not with a slash command');
    const shown = evs.filter((e) => e.type === 'userMessage');
    eq(shown.map((e) => [e.text, (e.attachments || []).map((a) => `${a.name}${a.opened ? ' (opened)' : ''}`)]),
      [['One.', ['cli.py (opened)']], ['Two.', []], ['Three.', ['README.md (opened)']], ['/cost', []], ['Four.', ['cli.py (opened)']]],
      'the message shows as typed, the file as an attachment of the message it went with');
    eq(VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], null, () => T0).items.filter((it) => it.kind === 'user').map((it) => it.text),
      ['One.', 'Two.', 'Three.', '/cost', 'Four.'], 'and the page draws no line of the file in the message');
    c.dispose();
  }
  {
    const fake = scripted();
    /* The program cannot start for the first message. */
    let failing = true;
    const c = conversation(fake, { spawn: (...a) => { if (failing) { failing = false; throw new Error('no such program'); } return fake.spawn(...a); } });
    const end = await withTimeout(c.send('One.', { files: [{ path: '/w/cli.py', name: 'cli.py', opened: true }] }), 5000, 'the refused message');
    await withTimeout(c.send('Two.', { files: [{ path: '/w/cli.py', name: 'cli.py', opened: true }] }), 5000, 'the message after it');
    eq([end.reason, ideOf(fake)], ['error', ['ide_opened_file /w/cli.py']], 'a message that never reached the program leaves the file to the next one');
    c.dispose();
  }

  /* While the message that took the file waits in the program's queue, the next one takes it too; taking that message
     back leaves the file to the next. */
  {
    /* A stand-in that holds each turn until release(), queues what comes meanwhile, and takes a queued message back. */
    const queuing = () => {
      const starts = [];
      let release = () => {};
      const spawn = (command, args) => {
        const c = new EventEmitter();
        c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 62000 + starts.length;
        const seen = [], queue = [];
        let busy = false;
        const out = (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); };
        const answer = (id, response) => out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
        const run = (m) => {
          busy = true;
          out({ type: 'command_lifecycle', command_uuid: m.uuid, state: 'started', session_id: SID });
          out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd: '/w', capabilities: ['lifecycle_idle_v1'] });
          out({ type: 'user', message: m.message, session_id: SID, parent_tool_use_id: null, uuid: m.uuid, isReplay: true });
          release = () => {
            out({ type: 'assistant', message: { model: 'claude-fake-1', id: `m-${m.uuid}`, role: 'assistant', content: [{ type: 'text', text: 'ok' }] }, parent_tool_use_id: null, session_id: SID });
            out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
            busy = false;
            if (queue.length) run(queue.shift());
          };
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
            if (sub === 'initialize') answer(m.request_id, { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1', supportsEffort: true }], current_permission_mode: 'default' });
            else if (sub === 'get_settings') answer(m.request_id, { applied: { model: 'claude-fake-1', effort: 'medium' }, effective: {} });
            else if (sub === 'cancel_async_message') {
              const at = queue.findIndex((q) => q.uuid === m.request.message_uuid);
              if (at >= 0) queue.splice(at, 1);
              answer(m.request_id, { cancelled: at >= 0 });
              if (at >= 0) out({ type: 'command_lifecycle', command_uuid: m.request.message_uuid, state: 'cancelled', session_id: SID });
            } else if (sub) answer(m.request_id, {});
            else if (m.type === 'user') {
              if (busy) { queue.push(m); out({ type: 'command_lifecycle', command_uuid: m.uuid, state: 'queued', session_id: SID }); } else run(m);
            }
          }
        });
        c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
        c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
        starts.push({ args, seen });
        return c;
      };
      return { spawn, starts, release: () => release() };
    };
    const until = async (test, what) => { for (let n = 0; n < 200; n++) { if (test()) return; await new Promise((r) => setTimeout(r, 10)); } throw new Error(`${what} did not happen`); };
    const fake = queuing();
    const c = conversation(fake);
    const queuedNow = () => c.queued().map((q) => q.text);
    const cli = { files: [{ path: '/w/cli.py', name: 'cli.py', opened: true }] };
    const readme = { files: [{ path: '/w/README.md', name: 'README.md', opened: true }] };
    const zero = c.send('Zero.');
    await until(() => c.status === 'working' && fake.starts.length, 'the first turn');
    const one = c.send('One.', cli);
    await until(() => queuedNow().includes('One.'), 'queueing One');
    const two = c.send('Two.', cli);
    await until(() => queuedNow().includes('Two.'), 'queueing Two');
    const idOf = (t) => c.queued().find((q) => q.text === t).messageId;
    eq(await c.takeBack(idOf('One.')), true, 'a queued message is taken back');
    fake.release();
    await withTimeout(zero, 5000, 'the first turn');
    await until(() => c.status === 'working', 'the turn of Two');
    fake.release();
    await withTimeout(two, 5000, 'the turn of Two');
    eq(await one, null, 'and the message taken back never runs');
    await withTimeout((async () => { const p = c.send('Three.', cli); await until(() => c.status === 'working', 'the turn of Three'); fake.release(); return p; })(), 5000, 'the turn of Three');
    const four = c.send('Four.');
    await until(() => c.status === 'working', 'the turn of Four');
    const five = c.send('Five.', readme);
    await until(() => queuedNow().includes('Five.'), 'queueing Five');
    eq(await c.takeBack(c.queued().find((q) => q.text === 'Five.').messageId), true, 'the one that took the new file is taken back');
    fake.release();
    await withTimeout(four, 5000, 'the turn of Four');
    eq(await five, null, 'it never runs');
    await withTimeout((async () => { const p = c.send('Six.', readme); await until(() => c.status === 'working', 'the turn of Six'); fake.release(); return p; })(), 5000, 'the turn of Six');
    eq(ideOf(fake), ['-', 'ide_opened_file /w/cli.py', 'ide_opened_file /w/cli.py', '-', '-', 'ide_opened_file /w/README.md', 'ide_opened_file /w/README.md'],
      'a message takes the file again while the one that took it waits to be taken back, not once that one has run; taking back the last one that took it leaves the file to the next');
    c.dispose();
  }

  /* ---------- a model switched from the model menu ---------- */
  {
    const m = mapper();
    const evs = feedAll(m, [
      { type: 'user', message: { role: 'user', content: '<local-command-stdout>Set model to `claude-fake-2`</local-command-stdout>' }, parent_tool_use_id: null, session_id: SID,
        uuid: 'lc-a', isReplay: true, local_command_run: { command: 'model', args: 'claude-fake-2' } },
    ]);
    eq(evs.map((e) => [e.type, e.kind, e.title, e.detail]), [['other', 'localCommand', 'Set model to claude-fake-2', { command: 'model', args: 'claude-fake-2' }]],
      'the program\'s line on a model a set_model request switched to begins no turn: no result comes to end one');
    m.startTurn('t-1');
    const during = feedAll(m, [{ type: 'user', message: { role: 'user', content: '<local-command-stdout>Set model to `claude-fake-1`</local-command-stdout>' }, parent_tool_use_id: null,
      session_id: SID, uuid: 'lc-b', isReplay: true, local_command_run: { command: 'model', args: 'claude-fake-1' } }]);
    eq(during.map((e) => e.type), ['other'], 'one that comes while a turn runs is a line of that turn');
  }
  {
    const fake = scripted();
    const c = conversation(fake);
    const evs = listen(c);
    await withTimeout(c.send('One.'), 5000, 'the first message');
    await withTimeout(c.setModel('claude/claude-fake-2'), 5000, 'the switch');
    const effortAfter = c.options().find((o) => o.id === 'effort').value;
    await withTimeout(c.send('Two.'), 5000, 'the message after the switch');
    const shape = evs.filter((e) => ['turnStart', 'turnEnd', 'userMessage', 'other'].includes(e.type))
      .map((e) => (e.type === 'other' ? `line: ${e.title}` : e.type === 'userMessage' ? `user: ${e.text}` : e.type === 'turnStart' ? `start${e.unsolicited ? ' on its own' : ''}${e.effort ? ` ${e.effort}` : ''}` : 'end'));
    eq(shape, ['start', 'user: One.', 'end', 'line: Set model to claude-fake-2', 'start', 'user: Two.', 'end'],
      'the switch is a line between the turns, and the next message gets a turn of its own; with no effort chosen here, neither turn names the program\'s effort');
    eq(effortAfter, 'high', 'the effort option shows the effort the program applies to the new model');
    const items = VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], null, () => T0).items;
    eq(items.filter((it) => it.kind === 'notice' && it.unsolicited).length, 0, 'the page has no line saying Claude Code began a turn on its own');
    c.dispose();
  }

  /* ---------- the effort once the program has stopped ---------- */
  {
    const fake = scripted();
    const c = conversation(fake);
    const effort = () => { const o = c.options().find((x) => x.id === 'effort'); return [o.value, o.values[0].name]; };
    await withTimeout(c.send('One.'), 5000, 'the first message');
    const running = effort();
    c.stop('the check stops it');
    await withTimeout(c.stopped(), 5000, 'the program\'s exit');
    const stopped = effort();
    await c.setModel('claude/claude-fake-2');
    const other = effort();
    await c.setModel('claude/claude-fake-1');
    const back = effort();
    eq([running, stopped, other, back], [['medium', 'Low'], ['medium', 'Low'], ['', 'Auto'], ['medium', 'Low']],
      'with no program running the effort option shows what a program last applied to the model, and Auto for a model none has run yet');
    await withTimeout(c.send('Two.'), 5000, 'the message after the stop');
    eq(effort(), ['medium', 'Low'], 'the next program says it again');
    c.dispose();
  }

  /* ---------- the effort a reply names ---------- */
  {
    const fake = scripted();
    const c = conversation(fake);
    const evs = listen(c);
    await withTimeout(c.send('One.'), 5000, 'the message');
    eq(evs.filter((e) => e.type === 'turnStart').map((e) => e.effort), [undefined], 'when no effort is chosen here a turn names no effort, whatever the program\'s own level');
    eq(C.EFFORT_NAMES.medium, 'Medium', 'the model menu still names the level as Claude Code\'s panel does');
    c.dispose();
  }

  /* ---------- whether a WebFetch call got the page ---------- */
  {
    const m = mapper();
    m.startTurn('t-f');
    const call = (id, url, parent = null) => ({ type: 'assistant', message: { model: 'claude-fake-1', id: `m-${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name: 'WebFetch', input: { url, prompt: 'Title?' } }] },
      parent_tool_use_id: parent, session_id: SID });
    const got = (id, content, meta, f = {}) => ({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, ...(f.error ? { is_error: true } : {}) }] },
      parent_tool_use_id: f.parent || null, session_id: SID, ...(meta !== undefined ? { tool_use_result: meta } : {}), ...(f.resultMeta ? { tool_result_meta: f.resultMeta } : {}) });
    const evs = feedAll(m, [
      call('w1', 'https://example.com'), got('w1', 'The title is "Example Domain".', { bytes: 577, code: 200, codeText: 'OK', result: 'The title is "Example Domain".', durationMs: 900, url: 'https://example.com' }),
      call('w2', 'https://example.com/missing'), got('w2', 'The server returned HTTP 404 Not Found.\n\nThe response body was not retrieved.', { bytes: 0, code: 404, codeText: 'Not Found', url: 'https://example.com/missing' }),
      call('w3', 'http://127.0.0.1:9/'), got('w3', 'connect ECONNREFUSED 127.0.0.1:9', 'Error: connect ECONNREFUSED 127.0.0.1:9', { error: true }),
      call('w4', 'https://example.org'), got('w4', 'The server returned HTTP 500 Internal Server Error.', { code: 200, mayBeRewritten: true }),
      call('w5', 'https://example.net'), got('w5', 'Not fetched: the address is not allowed.', undefined),
      call('w6', 'https://example.edu'), got('w6', 'A page about schools.', { code: 200 }, { resultMeta: [{ id: 'w6', rewritten_by_plugin: true }] }),
      call('w7', 'https://example.io'), got('w7', '', { code: 204 }, {}),
      { type: 'assistant', message: { model: 'claude-fake-1', id: 'm-ag', role: 'assistant', content: [{ type: 'tool_use', id: 'ag1', name: 'Agent', input: { description: 'Look it up', prompt: 'x' } }] }, parent_tool_use_id: null, session_id: SID },
      call('w8', 'https://example.com', 'ag1'), got('w8', 'Example Domain', { code: 200 }, { parent: 'ag1' }),
    ]);
    const results = evs.map((e) => (e.type === 'subagent' && e.event ? e.event : e)).filter((e) => e.type === 'toolResult');
    eq(results.map((e) => [e.id, e.fetched]), [['w1', true], ['w2', false], ['w3', undefined], ['w4', false], ['w5', false], ['w6', true], ['w7', undefined], ['w8', true]],
      'a WebFetch result says whether it got the page: by its HTTP status, by how its text begins where a 2xx answer may have been rewritten or no status was given, nothing for a failed call or an empty result, and also in a subagent');
  }
};
