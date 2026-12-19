// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The latest-reply file of the Codex conversations a person started that Agent Tower does not have open
 * (src/engines/codex/reply-unopened.js, from the session list's reading): one run in Codex's terminal interface or by
 * `codex exec` gets <plans>/<thread id>.reply.json as reply-file.js builds it, a wake-up's message and what nobody typed
 * kept out of what the user said; a sub-agent, a conversation with no turn ended and one open here get none; and a
 * file written after the last turn ended, as a window that has the conversation open writes it, is not written again.
 * Against the stand-in app-server with test/fake-codex/reply-unopened.js.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const { PREFIX } = require(path.join(dir, 'wakeup.js'));
  const { FORMAT } = require(path.join(root, 'chat', 'src', 'host', 'reply-file.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'reply-unopened.js');
  const proj = fs.realpathSync(tmp('codex-reply-unopened-proj'));
  const codexHome = tmp('codex-reply-unopened-home');
  const plans = path.join(codexHome, 'plugins', 'data', 'agent-work-plan-agent-tower');
  const threadsFile = path.join(tmp('codex-reply-unopened-threads'), 'threads.json');
  const T0 = 1797000000;
  const user = (id, text, at) => ({ type: 'userMessage', id, content: [{ type: 'text', text }], startedAtMs: at * 1000 });
  const said = (id, text, at) => ({ type: 'agentMessage', id, text, startedAtMs: at * 1000, completedAtMs: at * 1000 });
  const turn = (id, at, items, status = 'completed') => ({ id, status, startedAt: at, ...(status === 'completed' ? { completedAt: at + 5 } : {}), items });
  const TERMINAL = '01a2b100-0000-7000-8000-000000000001';
  const EXEC = '01a2b100-0000-7000-8000-000000000002';
  const SUB = '01a2b100-0000-7000-8000-000000000003';
  const RUNNING = '01a2b100-0000-7000-8000-000000000004';
  const OPEN = '01a2b100-0000-7000-8000-000000000005';
  const threads = {
    [TERMINAL]: { id: TERMINAL, cwd: proj, source: 'cli', updatedAt: T0 + 30, name: 'Parser', turns: [
      turn('t1', T0, [user('u1', 'Fix the parser', T0), said('a1', 'Done: the parser is fixed.', T0 + 2)]),
      turn('t2', T0 + 10, [user('u2', `${PREFIX}Check the build.`, T0 + 10), said('a2', 'The build passes.', T0 + 12)]),
    ] },
    [EXEC]: { id: EXEC, cwd: proj, source: 'exec', updatedAt: T0 + 40, turns: [turn('e1', T0 + 20, [user('ue', 'Summarise the log', T0 + 20), said('ae', 'Three errors.', T0 + 22)])] },
    [SUB]: { id: SUB, cwd: proj, source: { subAgent: { thread_spawn: { parent_thread_id: TERMINAL, depth: 1 } } }, updatedAt: T0 + 50,
      turns: [turn('s1', T0 + 25, [user('us', 'Look', T0 + 25), said('as', 'Looked.', T0 + 26)])] },
    [RUNNING]: { id: RUNNING, cwd: proj, source: 'cli', updatedAt: T0 + 60, turns: [turn('r1', T0 + 30, [user('ur', 'Go', T0 + 30)], 'inProgress')] },
    [OPEN]: { id: OPEN, cwd: proj, source: 'appServer', updatedAt: T0 + 70, turns: [turn('o1', T0 + 35, [user('uo', 'Hello', T0 + 35), said('ao', 'Hi.', T0 + 36)])] },
  };
  const save = () => fs.writeFileSync(threadsFile, JSON.stringify({ threads: Object.values(threads) }));
  save();
  const fileOf = (id) => path.join(plans, `${id}.reply.json`);
  const read = (id) => { try { return JSON.parse(fs.readFileSync(fileOf(id), 'utf8')); } catch (_) { return null; } };
  const engine = createEngine({ listReuseMs: 0,  channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
    env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_REPLY_THREADS: threadsFile, CODEX_HOME: codexHome } }], env: process.env });
  try {
    const open = await engine.session(OPEN, { cwd: proj });
    await engine.listSessions({ folders: [proj] });
    await engine._unopenedReplies();
    eq(read(TERMINAL), { format: FORMAT, at: (T0 + 15) * 1000, lastUserAt: T0 * 1000, said: [{ text: 'Fix the parser', at: T0 * 1000 }], reply: 'The build passes.',
      turn: 'The build passes.', turnAt: (T0 + 10) * 1000 },
      'a conversation run in the terminal gets its latest reply, a wake-up\'s message kept out of what the user said and starting the reply anew');
    eq([read(EXEC) && read(EXEC).reply, read(SUB), read(RUNNING), read(OPEN)], ['Three errors.', null, null, null],
      'a `codex exec` run gets one; a sub-agent, a conversation with no turn ended yet and one open here get none');

    /* A window that has the exec run open writes its file as its turn ends; the engine does not write it again. */
    threads[EXEC].turns.push(turn('e2', T0 + 100, [user('ue2', 'Again', T0 + 100), said('ae2', 'Two errors.', T0 + 102)]));
    threads[EXEC].updatedAt = T0 + 110;
    /* The terminal conversation goes on with a turn that ends after the file was written. */
    const now = Math.floor(Date.now() / 1000) + 60;
    threads[TERMINAL].turns.push(turn('t3', now, [user('u3', 'And the lexer', now), said('a3', 'The lexer is fixed too.', now + 2)]));
    threads[TERMINAL].updatedAt = now + 10;
    save();
    const byWindow = { format: FORMAT, at: (T0 + 105) * 1000, lastUserAt: (T0 + 100) * 1000, said: [{ text: 'Again', at: (T0 + 100) * 1000 }], reply: 'as the window wrote it' };
    fs.mkdirSync(plans, { recursive: true });
    fs.writeFileSync(fileOf(EXEC), JSON.stringify(byWindow));
    await engine.listSessions({ folders: [proj] });
    await engine._unopenedReplies();
    eq([read(EXEC), read(TERMINAL) && read(TERMINAL).reply, read(TERMINAL) && read(TERMINAL).said.map((s) => s.text)],
      [byWindow, 'The lexer is fixed too.', ['Fix the parser', 'And the lexer']],
      'a file written after the last turn ended is left as it is, and one older than it is written again');
    open.dispose();
  } finally { await engine.dispose(); }
};
