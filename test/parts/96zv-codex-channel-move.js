// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation moving to another channel between turns (src/engines/codex/index.js moveTo), against stand-in
 * app-servers that hold Codex's writer lock as Codex does (test/fake-codex/channel-move.js):
 *
 * - one sent no message yet moves: it is named so that Codex writes it down, the other channel resumes it, the name is
 *   not taken for its title, and its first message runs there and names it; one with no folder moves too;
 * - while another conversation of its channel keeps that app-server running, the move waits for Codex to let go and a
 *   toast says so; a message sent meanwhile waits for the move and runs on the new channel;
 * - when Codex does not let go in time, the move fails with words that name both channels, and the conversation goes on
 *   in its channel, which takes it back;
 * - when the other channel's program does not answer or is not there, the move fails at once with words that say so,
 *   and the conversation's app-server is left as it was.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'channel-move.js');
  const { createEngine } = require(path.join(dir, 'index.js'));
  let n = 0;
  /* An engine with channels One and Two, each its own stand-in app-server sharing one lock folder; `two` replaces the
     second channel's program, `more` adds to the engine's context. */
  const engineWith = ({ letGoMs = 200, two = null, more = {} } = {}) => {
    const base = tmp(`codex-move-${++n}`);
    const shared = path.join(base, 'locks');
    fs.mkdirSync(shared, { recursive: true });
    const logs = { One: path.join(base, 'one.jsonl'), Two: path.join(base, 'two.jsonl') };
    const env = (name) => ({ FAKE_CODEX_EXTRA: extra, FAKE_MOVE_DIR: shared, FAKE_MOVE_LET_GO_MS: String(letGoMs), FAKE_CODEX_LOG: logs[name] });
    const engine = createEngine({ home: path.join(base, 'home'), env: process.env, ...more,
      channels: () => [{ name: 'One', program: process.execPath, args: [fake], env: env('One') },
        two ? { name: 'Two', ...two } : { name: 'Two', program: process.execPath, args: [fake], env: env('Two') }] });
    const sent = (name, method) => { try { return readJsonLines(logs[name]).filter((r) => r.method === method).map((r) => r.params); } catch (_) { return []; } };
    return { engine, sent, logs };
  };
  const watch = (conv) => { const evs = []; conv.on((ev) => evs.push(ev)); return evs; };
  const textOf = (p) => ((p.input || []).find((c) => c && c.type === 'text') || {}).text || '';
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };

  await section('a conversation sent no message yet', async () => {
    const { engine, sent } = engineWith();
    try {
      const c = await engine.createSession('/w', { channel: 'One' });
      const evs = watch(c);
      const moved = await c.setOption('channel', 'Two').then(() => 'moved', (e) => e.message);
      const names = sent('One', 'thread/name/set');
      eq([moved, c._channel, c.options().find((o) => o.id === 'channel').value, names.map((p) => [p.threadId === c.id, p.name]),
        sent('Two', 'thread/resume').some((p) => p.threadId === c.id), evs.some((e) => e.type === 'title')],
      ['moved', 'Two', 'Two', [[true, 'New conversation']], true, false],
      'a conversation sent no message yet moves to another channel: it is named so that Codex writes it down, the other channel resumes it, and the name is not its title');
      const end = await c.send('Sort the imports');
      eq([end.reason, sent('Two', 'turn/start').some((p) => p.threadId === c.id), sent('One', 'turn/start').length,
        sent('Two', 'thread/name/set').map((p) => p.name)], ['endTurn', true, 0, ['Sort the imports']],
      'its first message runs on the new channel and names the conversation as any first message does');
      c.dispose();
    } finally { await engine.dispose(); }
  });

  await section('a conversation with no folder', async () => {
    const { engine, sent } = engineWith();
    try {
      const c = await engine.createSession('', { channel: 'One' });
      const moved = await c.setOption('channel', 'Two').then(() => 'moved', (e) => e.message);
      eq([moved, c._channel, sent('One', 'thread/name/set').length, sent('Two', 'thread/resume').length], ['moved', 'Two', 0, 0],
        'one with no folder, which has no thread, moves without asking Codex anything about it');
      c.dispose();
    } finally { await engine.dispose(); }
  });

  await section('a message sent while it moves', async () => {
    const { engine, sent } = engineWith({ letGoMs: 600 });
    try {
      const c = await engine.createSession('/w', { channel: 'One' });
      await c.send('hello');
      const other = await engine.createSession('/w', { channel: 'One' });
      const evs = watch(c);
      const move = c.setOption('channel', 'Two').then(() => 'moved', (e) => e.message);
      const during = c.send('Run the tests');
      const [moved, end] = await Promise.all([move, during]);
      const toast = evs.find((e) => e.type === 'toast');
      eq([moved, end.reason, c._channel], ['moved', 'endTurn', 'Two'], 'with another conversation of its channel open, the move waits for Codex to let go of it and succeeds');
      eq([sent('Two', 'turn/start').filter((p) => p.threadId === c.id).map(textOf), sent('One', 'turn/start').filter((p) => p.threadId === c.id).map(textOf)],
        [['Run the tests'], ['hello']], 'a message sent while it moves waits for the move and runs on the new channel, not on the app-server that let it go');
      eq(!!toast && /channel Two/.test(toast.text) && /channel One/.test(toast.text) && /about a minute/.test(toast.text), true,
        'a toast says the move waits for Codex on the first channel to let go of the conversation');
      other.dispose();
      c.dispose();
    } finally { await engine.dispose(); }
  });

  await section('Codex does not let go in time', async () => {
    const { engine, sent } = engineWith({ letGoMs: -1, more: { moveWaitMs: 1500 } });
    try {
      const c = await engine.createSession('/w', { channel: 'One' });
      await c.send('hello');
      const other = await engine.createSession('/w', { channel: 'One' });
      const pid = c._server.pid;
      const err = await c.setOption('channel', 'Two').then(() => null, (e) => e);
      eq([err && err.message, c._channel, c.options().find((o) => o.id === 'channel').value],
        ['Not moved to channel Two: Codex on channel One did not let go of it within 2 seconds. The conversation stays on channel One; try again in a minute.', 'One', 'One'],
        'when Codex does not let go of it in time, the move fails with words that name both channels, and the conversation stays on its channel');
      const resumedBack = sent('One', 'thread/resume').filter((p) => p.threadId === c.id).length;
      const end = await c.send('Run the tests');
      eq([resumedBack, end.reason, c._server.pid === pid, sent('One', 'turn/start').filter((p) => p.threadId === c.id).map(textOf)],
        [1, 'endTurn', true, ['hello', 'Run the tests']], 'its channel takes it back, and its next message runs there');
      other.dispose();
      c.dispose();
    } finally { await engine.dispose(); }
  });

  await section('the other channel\'s program does not answer', async () => {
    const { engine, sent } = engineWith({ two: { program: process.execPath, args: ['-e', 'process.stdin.resume()'], env: {} }, more: { initTimeoutMs: 1000 } });
    try {
      const c = await engine.createSession('/w', { channel: 'One' });
      await c.send('hello');
      const pid = c._server.pid;
      const err = await c.setOption('channel', 'Two').then(() => null, (e) => e);
      eq([err && err.message, c._channel, c._server.pid === pid, !c._server.exited, sent('One', 'thread/unsubscribe').length],
        ['Not moved to channel Two: its Codex program did not answer within 1 second. The conversation stays on channel One.', 'One', true, true, 0],
        'when the other channel\'s program does not answer, the move fails with words that say so, and the conversation\'s app-server is left as it was');
      const end = await c.send('Run the tests');
      eq(end.reason, 'endTurn', 'and its next message runs on its channel');
      c.dispose();
    } finally { await engine.dispose(); }
  });

  await section('the other channel\'s program is not there', async () => {
    const missing = path.join(tmp('codex-move-missing'), 'no-such-codex');
    const { engine, sent } = engineWith({ two: { program: missing, args: [], env: {} } });
    try {
      const c = await engine.createSession('/w', { channel: 'One' });
      await c.send('hello');
      const pid = c._server.pid;
      const err = await c.setOption('channel', 'Two').then(() => null, (e) => e);
      eq(!!err && /^Not moved to channel Two: its Codex program did not start \(/.test(err.message) && /The conversation stays on channel One\.$/.test(err.message)
        && c._channel === 'One' && c._server.pid === pid && sent('One', 'thread/unsubscribe').length === 0, true,
      `when the other channel's program is not there, the move fails with words that say so and the conversation stays where it was (${err && err.message})`);
      c.dispose();
    } finally { await engine.dispose(); }
  });
};
