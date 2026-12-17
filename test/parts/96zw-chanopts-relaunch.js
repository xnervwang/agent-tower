// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex channel whose settings change how it starts Codex (its program, arguments or variables) while conversations
 * on it are open (src/engines/codex/index.js channelsChanged, relaunch; conversation.js relaunchNow): its app-server
 * takes no new turn, and the next turn of each conversation runs on an app-server started as the settings now say. A
 * turn running at the change is not cut off: the old app-server runs it to its end, and stops once no conversation is
 * loaded in it. A conversation that leaves it while another's turn keeps it running waits for Codex to let go of it,
 * which a toast says.
 *
 * The stand-in app-servers are test/fake-codex-app-server.js with test/fake-codex/channel-move.js, which holds Codex's
 * writer lock as Codex does and lets go of a conversation FAKE_MOVE_LET_GO_MS after thread/unsubscribe, and
 * test/fake-codex/chanopts.js, whose "hold" turn runs until fake/finish. The settings before and after the change log
 * the requests their app-servers get to files of their own, which tell the two apart.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extras = [path.join(root, 'test', 'fake-codex', 'channel-move.js'), path.join(root, 'test', 'fake-codex', 'chanopts.js')].join(path.delimiter);
  const base = tmp('chanopts-relaunch');
  const locks = path.join(base, 'locks');
  fs.mkdirSync(locks, { recursive: true });
  const home = tmp('chanopts-relaunch-home');
  const logs = { before: path.join(base, 'before.jsonl'), after: path.join(base, 'after.jsonl') };
  const sent = (which, method) => { try { return readJsonLines(logs[which]).filter((r) => r.method === method).map((r) => r.params || {}); } catch (_) { return []; } };
  const textOf = (p) => ((p.input || []).find((c) => c && c.type === 'text') || {}).text || '';
  const turnsOf = (which, c) => sent(which, 'turn/start').filter((p) => p.threadId === c.id).map(textOf);
  /* The Work channel as the settings give it before and after the change: the same program, another variable. */
  const work = (which) => ({ name: 'Work', program: process.execPath, args: [fake],
    env: { FAKE_CODEX_EXTRA: extras, FAKE_MOVE_DIR: locks, FAKE_MOVE_LET_GO_MS: '200', FAKE_CODEX_LOG: logs[which], CODEX_HOME: home } });
  const box = { chans: [work('before')], subs: new Set() };
  const engine = createEngine({ home: path.join(base, 'home'), env: process.env, storageDir: tmp('chanopts-relaunch-store'), log: () => {}, moveWaitMs: 20000,
    channels: () => box.chans, onDidChangeChannels: (fn) => { box.subs.add(fn); return { dispose: () => box.subs.delete(fn) }; } });
  const setChannels = (next) => { box.chans = next; for (const fn of [...box.subs]) fn(); };
  const until = async (fn, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end && !fn()) await wait(20); return fn(); };
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  try {
    /* `a` is idle at the change; `b` runs a turn through it. */
    const a = await engine.createSession('/w', {});
    const first = await withTimeout(a.send('hello'), 20000, 'the first message');
    const b = await engine.createSession('/w', {});
    const toasts = [];
    a.on((ev) => { if (ev && ev.type === 'toast') toasts.push(ev.text); });
    const held = b.send('hold: a long turn');
    eq([first.reason, await until(() => b.turnRunning === true)], ['endTurn', true], 'one conversation answered its message, the other runs a turn');
    const old = a._server;
    eq(b._server === old, true, 'both are loaded in the one app-server of the Work channel');

    setChannels([work('after')]);
    eq([!old.exited, b.turnRunning, sent('before', 'turn/interrupt').length], [true, true, 0],
      'with the channel\'s settings changed, the app-server started before goes on, and the turn running there is not stopped');

    const next = await withTimeout(a.send('Run the tests'), 40000, 'the idle conversation\'s next message');
    eq([next.reason, a._server !== old, turnsOf('after', a), turnsOf('before', a)], ['endTurn', true, ['Run the tests'], ['hello']],
      'the idle conversation\'s next message runs on an app-server started as the settings now say, not on the one started before');
    eq(toasts.some((t) => /channel Work/.test(t) && /about a minute/.test(t)), true,
      `and a toast said it waits for the Codex started before to let go of it while another conversation's turn runs there (${JSON.stringify(toasts)})`);
    eq([!old.exited, b.turnRunning], [true, true], 'the app-server started before still runs the other conversation\'s turn');

    /* The held turn ends as Codex ends a turn. */
    const r = await old.request('fake/finish', { threadId: b.id });
    const end = await withTimeout(held, 20000, 'the held turn');
    eq([r.finished, end.reason, sent('before', 'turn/interrupt').length], [1, 'endTurn', 0], 'the turn running at the change ends as it would have, uninterrupted');
    eq(await until(() => !!old.exited), true, 'and the app-server started before stops once no conversation is loaded in it');

    const later = await withTimeout(b.send('Next step'), 40000, 'the other conversation\'s next message');
    eq([later.reason, turnsOf('after', b), turnsOf('before', b), b._server === a._server],
      ['endTurn', ['Next step'], ['hold: a long turn'], true],
      'the other conversation\'s next message runs on the app-server started as the settings now say, the same as the first one\'s');

    /* The channel set again as it is: nothing is started anew. */
    const now = a._server;
    setChannels([work('after')]);
    eq([a._server === now, b._server === now, !now.exited], [true, true, true], 'channels that start Codex as before leave its app-server as it is');
  } catch (e) {
    bad(`the Codex relaunch threw: ${(e && e.stack) || e}`);
  } finally {
    await engine.dispose();
  }
};
