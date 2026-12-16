// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code subagent run in the background asks for permission while the turns of its conversation begin and end,
 * and the program waits for the answer whatever turns end meanwhile. Through the conversation host and a window's view
 * of it (src/agent-host/host.js, remote.js, journal.js), the way a chat tab reaches a Claude Code conversation: a
 * request that came before its turn's result, one that came between turns, a question, and one a window that opens the
 * conversation later finds, are each answered after a turn has ended, and the answer reaches the program. The host's
 * record of the open requests keeps them over a turn's end for Claude Code and drops them there for the other engines.
 * The program is a stand-in in this process (scripted() below), its messages shaped like those of Claude Code 2.1.347
 * run with stream-json, with made-up ids; each step waits for what the conversation writes or the window hears.
 */
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = 'fa4efa4e-0000-4000-8000-000000000001';

/* A spawn that starts a stand-in program in this process: api.next(pred) resolves with the next line the conversation
   writes that `pred` accepts, api.out(msg) writes a line to it. Control requests are answered with success. started
   resolves with the api of the first start. */
function scripted() {
  const starts = [];
  let first = null;
  const started = new Promise((resolve) => { first = resolve; });
  const spawn = (command, args) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 47100 + starts.length;
    const seen = [], waiting = [];
    const api = {
      args,
      out: (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); },
      next: (pred) => new Promise((resolve) => {
        const i = seen.findIndex(pred);
        if (i >= 0) { resolve(seen.splice(i, 1)[0]); return; }
        waiting.push({ pred, resolve });
      }),
    };
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        const sub = m.type === 'control_request' ? m.request.subtype : '';
        if (sub) {
          const r = sub === 'initialize' ? { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1' }], current_permission_mode: 'default' }
            : sub === 'get_settings' ? { applied: { model: 'claude-fake-1', effort: 'medium' }, effective: {} } : {};
          api.out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: r } });
        }
        const w = waiting.find((x) => x.pred(m));
        if (w) { waiting.splice(waiting.indexOf(w), 1); w.resolve(m); } else seen.push(m);
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    starts.push(api);
    first(api);
    return c;
  };
  return { spawn, starts, started };
}

module.exports = async ({ eq, bad, tmp, root }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const J = H('journal.js');
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);

  /* ---------- which engines' requests outlive their turn, as the host and its windows keep them ---------- */
  {
    const fold = (engine, events) => {
      const into = { open: new Map(), background: new Map() };
      for (const ev of events) J.foldPending(into, ev, engine);
      return [...into.open.keys()];
    };
    const evs = [{ type: 'permission', requestId: 'p-1' }, { type: 'question', requestId: 'q-1' }, { type: 'turnEnd', turnId: 't-1', reason: 'endTurn' }];
    eq([fold('claude', evs), fold('claude', [...evs, { type: 'permissionSettled', requestId: 'p-1', decision: 'allowOnce' }, { type: 'questionSettled', requestId: 'q-1', action: 'cancel' }])],
      [['p-1', 'q-1'], []], "a Claude Code conversation's open requests outlive the turn's end, until each is settled");
    eq([fold('opencode', evs), fold('codex', evs), fold('', evs)], [[], [], []], "another engine's requests end with their turn, as before");
    const outlive = typeof J.requestsOutliveTurns === 'function' ? J.requestsOutliveTurns : () => 'not exported';
    eq(['claude', 'opencode', 'codex'].map((e) => outlive(e)), [true, false, false], 'only Claude Code\'s requests outlive their turn');
  }

  /* ---------- through the host and a window: requests answered after a turn has ended ---------- */
  const fake = scripted();
  const chan = { name: 'Claude Code', program: process.execPath, args: [], env: {} };
  const base = tmp('async-ask-host');
  const d = dirs(base);
  const host = createHost({ d, version: 't', log: () => {}, idleConversationMs: 600000, idleHostMs: 600000,
    makeBackend: () => createRouter({ engines: { claude: { channels: () => [chan], env: { PATH: '/nowhere', CLAUDE_CONFIG_DIR: tmp('async-ask-config') },
      storageDir: tmp('async-ask-store'), spawn: fake.spawn, log: () => {} } } }) });
  await host.listen();
  const window = () => remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { claude: { channels: () => [chan], storageDir: base } } });
  const w1 = window();
  const w2 = window();
  try {
    const c = await w1.createSession(tmp('async-ask-work'), {});
    await c.history();
    /* The window's events, and a wait for the next one `pred` accepts after those already looked at. */
    const heard = [];
    let looked = 0;
    const waits = [];
    c.on((ev) => {
      heard.push(ev);
      for (const w of [...waits]) if (w.pred(ev)) { waits.splice(waits.indexOf(w), 1); w.resolve(ev); }
    });
    const hear = (pred, what) => {
      const i = heard.findIndex((ev, k) => k >= looked && pred(ev));
      if (i >= 0) { looked = i + 1; return Promise.resolve(heard[i]); }
      return withTimeout(new Promise((resolve) => waits.push({ pred, resolve: (ev) => { looked = heard.indexOf(ev) + 1; resolve(ev); } })), 5000, what);
    };
    const start = c.send('Edit alpha.txt and beta.txt with two subagents in the background.');
    const api = await withTimeout(fake.started, 5000, 'the start of the program');
    const user = await withTimeout(api.next((m) => m.type === 'user'), 5000, 'the first message');
    const reply = (id) => withTimeout(api.next((m) => m.type === 'control_response' && m.response.request_id === id), 5000, `the answer to ${id}`);
    const asst = (content, parent = null) => ({ type: 'assistant', message: { model: 'claude-fake-1', id: `m-${content[0].id || 'text'}`, role: 'assistant', content }, parent_tool_use_id: parent, session_id: SID });
    const result = () => api.out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
    const editAsk = (requestId, toolId, agentId, file) => {
      api.out(asst([{ type: 'tool_use', id: toolId, name: 'Edit', input: { file_path: `/w/${file}`, old_string: 'version = 1', new_string: 'version = 2', replace_all: false } }], 'tu-agents'));
      api.out({ type: 'control_request', request_id: requestId, request: { subtype: 'can_use_tool', tool_name: 'Edit', display_name: 'Edit',
        input: { file_path: `/w/${file}`, old_string: 'version = 1', new_string: 'version = 2', replace_all: false }, description: file,
        permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }], tool_use_id: toolId, agent_id: agentId } });
    };
    /* A turn of a message sent from the window, which the program runs and ends. */
    const anotherTurn = async (text) => {
      const sending = c.send(text);
      const u = await withTimeout(api.next((m) => m.type === 'user'), 5000, `the message ${text}`);
      api.out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd: '/w' });
      api.out({ type: 'user', message: u.message, session_id: SID, uuid: u.uuid, isReplay: true });
      api.out(asst([{ type: 'text', text: 'Hi.' }]));
      result();
      return withTimeout(sending, 5000, `the turn of ${text}`);
    };

    /* The turn launches the subagent in the background; its request comes before the turn's result. */
    api.out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd: '/w' });
    api.out({ type: 'user', message: user.message, session_id: SID, uuid: user.uuid, isReplay: true });
    api.out(asst([{ type: 'tool_use', id: 'tu-agents', name: 'Agent', input: { description: 'Edit the files', prompt: 'Edit them', subagent_type: 'general-purpose', run_in_background: true } }]));
    api.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-agents', content: 'Async agent launched successfully.' }] }, parent_tool_use_id: null, session_id: SID });
    editAsk('cr-before', 'tu-edit-1', 'a5e1c0d2b3f4a6e7', 'alpha.txt');
    const before = await hear((ev) => ev.type === 'permission' && ev.requestId === 'cr-before', 'the request before the result');
    result();
    const end = await withTimeout(start, 5000, 'the first turn');
    eq([before.request.tool, end && end.type, end && end.reason], ['Edit', 'turnEnd', 'endTurn'], "a background subagent's request comes to the window before the turn's result, and the turn ends");
    eq(c.respondPermission('cr-before', 'allowOnce'), true, 'the window takes the answer to it after the turn has ended');
    const r1 = await reply('cr-before').catch((e) => { bad(e.message); return null; });
    eq(r1 && [r1.response.response.behavior, r1.response.response.updatedInput.new_string], ['allow', 'version = 2'], 'and the program gets the allow, with the call\'s input');
    const s1 = await hear((ev) => ev.type === 'permissionSettled' && ev.requestId === 'cr-before', 'the first request settled');
    eq([s1.decision, c.respondPermission('cr-before', 'deny')], ['allowOnce', false], 'its end reaches the window, and a second answer is not taken');

    /* A request that comes between turns, answered after the turn of another message has ended. */
    editAsk('cr-after', 'tu-edit-2', 'b6f2d1e3c4a5b7f8', 'beta.txt');
    await hear((ev) => ev.type === 'permission' && ev.requestId === 'cr-after', 'the request between turns');
    const end2 = await anotherTurn('Anything new?');
    eq(end2 && end2.reason, 'endTurn', 'another turn begins and ends while the request waits');
    eq(c.respondPermission('cr-after', 'deny', { message: 'Leave beta.txt as it is.' }), true, 'the window takes the answer to the request after that turn has ended');
    const r2 = await reply('cr-after').catch((e) => { bad(e.message); return null; });
    eq(r2 && [r2.response.response.behavior, /Leave beta\.txt as it is\./.test(r2.response.response.message)], ['deny', true], 'and the program gets the denial with the user\'s words');

    /* A subagent's question, answered after a turn has ended. */
    api.out({ type: 'control_request', request_id: 'cr-question', request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion',
      input: { questions: [{ question: 'Which version?', header: 'Version', options: [{ label: '2', description: '' }, { label: '3', description: '' }], multiSelect: false }] },
      tool_use_id: 'tu-ask-1', agent_id: 'a5e1c0d2b3f4a6e7' } });
    await hear((ev) => ev.type === 'question' && ev.requestId === 'cr-question', 'the question');
    await anotherTurn('Still there?');
    eq(c.respondQuestion('cr-question', { action: 'accept', content: { q0: '3' } }), true, 'the window takes the answer to a subagent\'s question after a turn has ended');
    const r3 = await reply('cr-question').catch((e) => { bad(e.message); return null; });
    eq(r3 && r3.response.response.updatedInput.answers, { 'Which version?': '3' }, 'and the program gets the answer');

    /* A window that opens the conversation once a turn has ended after the request came finds it open and answers it. */
    editAsk('cr-late', 'tu-edit-3', 'c7a3e2f4d5b6c8a9', 'gamma.txt');
    await hear((ev) => ev.type === 'permission' && ev.requestId === 'cr-late', 'the late request');
    await anotherTurn('One more?');
    const rec = host.records.get(`claude:${c.id}`);
    eq(rec ? rec.journal.pending().open.map((ev) => ev.requestId) : 'no record', ['cr-late'], "the host's record of the open requests keeps it over the turn's end");
    const c2 = await w2.session(c.id);
    await c2.history();
    eq(c2.respondPermission('cr-late', 'allowOnce'), true, 'a window that opens the conversation later answers it');
    const r4 = await reply('cr-late').catch((e) => { bad(e.message); return null; });
    eq(r4 && r4.response.response.behavior, 'allow', 'and the program gets the answer from that window');
    await hear((ev) => ev.type === 'permissionSettled' && ev.requestId === 'cr-late', 'the late request settled');
    eq([c.respondPermission('cr-late', 'deny'), rec ? rec.journal.pending().open.length : -1], [false, 0], 'answered there, the first window no longer answers it, and the host keeps no request open');
    c2.dispose();
    c.dispose();
  } catch (e) {
    bad(`a background subagent's requests through the host: ${(e && e.stack) || e}`);
  } finally {
    await w1.dispose();
    await w2.dispose();
    host.close({});
  }
};
