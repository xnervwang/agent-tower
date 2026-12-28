// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A change of the window's Codex channels gives every open conversation's page its options again
 * (src/engines/codex/index.js channelsChanged, conversation.js _channelsChanged), so that its channel button follows
 * the list without the tab being opened again: one channel becoming two puts the button up, on the channel the
 * conversation runs on, whose app-server goes on; the list changed to two other channels lists those, on the channel
 * that starts Codex with the same Codex home when its own is gone, else on the first; one channel left takes the button
 * away. A conversation sent no message yet gets them too. A conversation whose channel is gone goes on in the
 * app-server of the channel it reads as, and the old app-server stops once no conversation is loaded in it.
 *
 * The stand-in app-servers are test/fake-codex-app-server.js with test/fake-codex/channel-move.js, which holds Codex's
 * writer lock and its record on disk as Codex does. The options are emitted while the change is told, so each check
 * reads them right after it.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extras = [path.join(root, 'test', 'fake-codex', 'channel-move.js'), path.join(root, 'test', 'fake-codex', 'chanopts.js'),
    path.join(root, 'test', 'fake-codex', 'linger-exit.js')].join(path.delimiter);
  const base = tmp('chanopts-options');
  const locks = path.join(base, 'locks');
  fs.mkdirSync(locks, { recursive: true });
  const logOf = (name) => path.join(base, `${name.toLowerCase()}.jsonl`);
  const sent = (name, method) => { try { return readJsonLines(logOf(name)).filter((r) => r.method === method).map((r) => r.params || {}); } catch (_) { return []; } };
  const textOf = (p) => ((p.input || []).find((c) => c && c.type === 'text') || {}).text || '';
  /* Work and Other start Codex with one Codex home; Bare and Far each with another. Work's Codex goes on for a second
     after it is stopped, as Codex does (linger-exit.js), holding the conversations' locks: Other's resume of the one
     moved first, which does not wait for Work to stop, is refused and tried again, as on a machine too busy for Work
     to have ended first. */
  const signed = tmp('chanopts-home-signed'), apart = tmp('chanopts-home-apart'), farHome = tmp('chanopts-home-far');
  const channel = (name, home, more = {}) => ({ name, program: process.execPath, args: [fake],
    env: { FAKE_CODEX_EXTRA: extras, FAKE_MOVE_DIR: locks, FAKE_MOVE_LET_GO_MS: '200', FAKE_CODEX_LOG: logOf(name), CODEX_HOME: home, ...more } });
  const work = channel('Work', signed, { FAKE_LINGER_EXIT_MS: '1000' }), other = channel('Other', signed), bare = channel('Bare', apart), far = channel('Far', farHome);
  const box = { chans: [work], subs: new Set() };
  const engine = createEngine({ home: path.join(base, 'home'), env: process.env, storageDir: tmp('chanopts-store'), log: () => {}, channels: () => box.chans,
    onDidChangeChannels: (fn) => { box.subs.add(fn); return { dispose: () => box.subs.delete(fn) }; } });
  const setChannels = (next) => { box.chans = next; for (const fn of [...box.subs]) fn(); };
  const until = async (fn, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end && !fn()) await wait(20); return fn(); };
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  /* The options events a conversation emits from now on, and its channel option as the last of them gives it: its
     value and its channels' names, or null when it has none. */
  const watch = (c) => {
    const seen = [];
    c.on((ev) => { if (ev && ev.type === 'options') seen.push(ev.options); });
    return {
      count: () => seen.length,
      channel: () => {
        const o = (seen[seen.length - 1] || []).find((x) => x && x.id === 'channel');
        return o ? { value: o.value, values: o.values.map((v) => v.value) } : null;
      },
    };
  };
  const channelOption = (c) => { const o = c.options().find((x) => x.id === 'channel'); return o ? o.value : null; };
  /* Whether the conversation has left app-server `h` for a live one. */
  const leftFrom = (c, h) => c._server !== h && !c._server.exited;
  try {
    const c = await engine.createSession('/w', {});
    const first = await withTimeout(c.send('hello'), 20000, 'the first message');
    eq([first.reason, c._channel, channelOption(c)], ['endTurn', 'Work', null],
      'a conversation started while Work is the only channel runs on it, and its options have no channel button');
    const page = watch(c);
    /* A conversation opened and sent no message. */
    const idle = await engine.createSession('/w', {});
    const idlePage = watch(idle);
    const workServer = c._server;

    /* ---------- one channel becomes two ---------- */
    let n = page.count();
    setChannels([work, other]);
    eq([page.count() > n, page.channel(), c._server === workServer, !workServer.exited, sent('Other', 'initialize').length],
      [true, { value: 'Work', values: ['Work', 'Other'] }, true, true, 0],
      'with a second channel added, the open conversation\'s page gets its options at once: a channel button with both channels, on Work, whose app-server goes on, and none is started for Other');
    eq(idlePage.channel(), { value: 'Work', values: ['Work', 'Other'] }, 'a conversation sent no message yet gets the channel button too, on Work');

    /* ---------- the list changed to two other channels ---------- */
    n = page.count();
    setChannels([bare, other]);
    eq([page.count() > n, page.channel(), idlePage.channel()], [true, { value: 'Other', values: ['Bare', 'Other'] }, { value: 'Other', values: ['Bare', 'Other'] }],
      'with Work gone, the button lists the channels now set and stands on Other, which starts Codex with the same Codex home, for both conversations');
    eq(await until(() => leftFrom(c, workServer) && leftFrom(idle, workServer) && !!workServer.exited), true,
      'both conversations go on in the app-server of Other, and Work\'s stops once neither is loaded in it');
    /* The conversations Other resumed, each once however often it was asked: a resume Codex refused while Work still
       held the conversation is tried again (index.js resume()). */
    eq([[...new Set(sent('Other', 'thread/resume').map((p) => p.threadId))].sort(), sent('Work', 'thread/name/set').filter((p) => p.threadId === idle.id).map((p) => p.name)],
      [[c.id, idle.id].sort(), ['New conversation']],
      'Other\'s app-server resumes both, also one refused at first while Work still held it, the one sent no message yet once Work\'s has named it so that Codex keeps it');
    const otherServer = c._server;
    n = page.count();
    setChannels([bare, far]);
    eq([page.count() > n, page.channel()], [true, { value: 'Bare', values: ['Bare', 'Far'] }],
      'with no channel of that Codex home left, the button lists the channels now set and stands on the first');
    eq(await until(() => leftFrom(c, otherServer) && leftFrom(idle, otherServer) && !!otherServer.exited), true,
      'and the conversations go on in Bare\'s app-server');

    /* ---------- one channel left ---------- */
    n = page.count();
    setChannels([other]);
    eq([page.count() > n, page.channel(), idlePage.channel(), channelOption(c)], [true, null, null, null],
      'with one channel left, the options the pages get have no channel button');
    const again = await withTimeout(c.send('again'), 30000, 'a message after the change');
    eq([again.reason, c._channel, sent('Other', 'turn/start').filter((p) => p.threadId === c.id).map(textOf),
      ['Work', 'Bare', 'Far'].map((x) => sent(x, 'turn/start').filter((p) => textOf(p) === 'again').length)],
    ['endTurn', 'Other', ['again'], [0, 0, 0]],
    'the next message runs on the app-server of that channel, none going to Work, Bare or Far');
  } catch (e) {
    bad(`the Codex channel options threw: ${(e && e.stack) || e}`);
  } finally {
    await engine.dispose();
  }
};
