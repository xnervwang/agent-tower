// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation leaves running after its turn (src/engines/codex/conversation.js and
 * src/engines/codex/background.js), against the stand-in app-server with test/fake-codex/background.js: a command
 * Codex's unified exec still runs, which ends after turn/completed, and the commands that left Codex.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, ok, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const vm = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'background.js');
  const log = path.join(tmp('codex-bg'), 'requests.jsonl');
  const requests = () => fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const until = async (test) => { for (let i = 0; i < 200 && !test(); i++) await wait(10); return test(); };
  const lines = [];
  const engine = createEngine({
    log: (l) => lines.push(l),
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: extra } }],
    env: process.env,
  });
  try {
    /* ── a command left running ends after its turn ── */
    const conv = await engine.createSession('/w', {});
    const events = [];
    conv.on((ev) => events.push(ev));
    const end = await conv.send('leave');
    const atEnd = events.length;
    const page = () => vm.head(events.reduce((s, ev) => vm.reduce(s, ev, 1797000100000), vm.initialState()));
    eq([end.reason, page().status], ['endTurn', 'idle'], 'a turn that leaves a command running ends, and the page is idle');
    const call = events.find((e) => e.type === 'toolCall' && e.name === 'shell');
    const running = events.filter((e) => e.type === 'background');
    eq(running.map((e) => [e.id, e.kind, e.title, e.status]), [[call && call.id, 'shell', 'sleep 20; echo finished', 'running']],
      'the command still running is a background event on its call, titled with the command as Codex lists it');
    await conv._server.request('test/endCommand', { threadId: conv.id, itemId: call.id });
    await until(() => events.some((e) => e.type === 'background' && e.status === 'done'));
    const after = events.slice(atEnd);
    eq(after.map((e) => [e.type, e.id || '', e.status || '']), [['toolResult', call.id, ''], ['background', call.id, 'done']],
      'when it exits after the turn, its result and the end of the background work come, and no new tool call');
    const shown = page();
    const row = events.reduce((s, ev) => vm.reduce(s, ev, 1797000100000), vm.initialState()).items.find((it) => it.kind === 'tool' && it.toolId === call.id);
    eq([shown.status, shown.background.length, row && row.state, row && row.result], ['idle', 0, 'done', 'finished\n'],
      'the page stays idle, nothing is left running, and the command\'s row has its output');

    /* ── listing, stopping and checking what Codex still runs ── */
    events.length = 0;
    await conv.send('leave twice');
    const work = conv.backgroundWork();
    eq(work.map((w) => [w.command, w.processId !== '', w.startedMs > 0]), [['sleep 20; echo finished', true, true], ['sleep 30', true, true]],
      'backgroundWork() lists each command still running, oldest first, with the process Codex names for it');
    const stopped = await conv.stopBackground(work[1].id);
    await until(() => events.some((e) => e.type === 'background' && e.id === work[1].id && e.status === 'done'));
    const killed = events.find((e) => e.type === 'toolResult' && e.id === work[1].id);
    const terminate = requests().filter((r) => r.method === 'thread/backgroundTerminals/terminate').pop();
    eq([stopped, terminate && terminate.params, killed && killed.isError, conv.backgroundWork().map((w) => w.id)],
      [{ ok: true, said: '' }, { threadId: conv.id, processId: work[1].processId }, true, [work[0].id]],
      'stopBackground() has Codex terminate it by its process, and its end comes as a failed result');
    await conv._server.request('test/forgetCommand', { threadId: conv.id, itemId: work[0].id });
    await conv.checkBackground();
    eq([events.filter((e) => e.type === 'background' && e.id === work[0].id).map((e) => e.status), conv.backgroundWork(), await conv.stopBackground(work[0].id)],
      [['running', 'done'], [], { ok: false, said: 'It has already ended.' }],
      'a command Codex no longer lists has ended though Codex said nothing, and one that has ended cannot be stopped');
    eq(events.some((e) => e.type === 'toolCall' && events.indexOf(e) > events.findIndex((x) => x.type === 'turnEnd')), false, 'and no tool call comes after the turn ended');

    /* ── a notice turn ── */
    const { NOTICE_HEAD, markNotices, scriptOf } = require(path.join(dir, 'conversation.js'));
    events.length = 0;
    const userBefore = conv.lastUserAt;
    const told = await conv.sendNotice(`${NOTICE_HEAD} something ended.`);
    const noticeStart = requests().filter((r) => r.method === 'turn/start').pop();
    const seen = events.reduce((s, ev) => vm.reduce(s, ev, 1797000100000), vm.initialState());
    eq([told && told.type, events[0].type, events[0].unsolicited, events[1].type, events[1].synthetic, noticeStart.params.input[0].text,
      seen.items.some((it) => it.kind === 'user'), conv.lastUserAt === userBefore],
    ['turnEnd', 'turnStart', true, 'userMessage', true, `${NOTICE_HEAD} something ended.`, false, true],
    'sendNotice() starts a turn of its own: unsolicited, its text a synthetic message the page does not draw as the user\'s');
    const busy = conv.send('wait');
    await until(() => conv.status === 'working');
    eq(await conv.sendNotice(`${NOTICE_HEAD} again.`), null, 'no notice is sent while a turn runs');
    conv.abort();
    await busy;
    const replayed = markNotices([{ type: 'turnStart', turnId: 'a' }, { type: 'userMessage', text: 'Hi' }, { type: 'turnEnd', turnId: 'a' },
      { type: 'turnStart', turnId: 'b' }, { type: 'userMessage', text: 'hook', synthetic: true }, { type: 'userMessage', text: `${NOTICE_HEAD} x` }, { type: 'turnEnd', turnId: 'b' },
      { type: 'turnStart', turnId: 'c' }, { type: 'userMessage', text: 'Hi' }, { type: 'userMessage', text: `${NOTICE_HEAD} y` }]);
    eq(replayed.map((e) => [e.type, !!e.unsolicited, !!e.synthetic]), [['turnStart', false, false], ['userMessage', false, false], ['turnEnd', false, false],
      ['turnStart', true, false], ['userMessage', false, true], ['userMessage', false, true], ['turnEnd', false, false],
      ['turnStart', false, false], ['userMessage', false, false], ['userMessage', false, true]],
    'replayed, a notice is synthetic, and it makes its turn unsolicited only when no message of the user\'s came first');
    eq([scriptOf("/bin/bash -lc 'echo '\\''hi'\\''; sleep 5'"), scriptOf('/bin/bash -lc "printf \\"%s\\" \\$HOME"'), scriptOf('/usr/bin/env ls -l')],
      ["echo 'hi'; sleep 5", 'printf "%s" $HOME', '/usr/bin/env ls -l'],
      'a command line Codex wraps in a shell is shown as its script, single or double quoted, and any other as it is');

    /* ── a conversation opened again finds what it left running ── */
    events.length = 0;
    await conv.send('leave');
    const still = conv.backgroundWork().map((w) => w.id);
    const id = conv.id;
    conv.dispose();
    const again = await engine.session(id, { cwd: '/w' });
    const later = [];
    again.on((ev) => later.push(ev));
    await again.history();
    await until(() => later.some((e) => e.type === 'background'));
    eq([later.filter((e) => e.type === 'background').map((e) => [e.id, e.status]), again.backgroundWork().map((w) => w.command)],
      [[[still[0], 'running']], ['sleep 20; echo finished']], 'a conversation opened again in the same app-server lists the command it left running');
    await again._server.request('test/endCommand', { threadId: id, itemId: still[0] });
    await until(() => later.some((e) => e.type === 'background' && e.status === 'done'));
    eq([later.filter((e) => e.type === 'toolCall').length, later.filter((e) => e.type === 'toolResult').map((e) => e.id)], [0, [still[0]]],
      'and its end there is a result, not a new call');
    again.dispose();
  } catch (e) {
    bad(`the stand-in run failed: ${(e && e.stack) || e}; log: ${lines.slice(-5).join(' | ')}`);
  } finally {
    await engine.dispose();
  }

  /* ── a Codex without thread/backgroundTerminals ── */
  const older = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_NO_TERMINALS: '1' } }], env: process.env });
  try {
    const conv = await older.createSession('/w', {});
    const events = [];
    conv.on((ev) => events.push(ev));
    await conv.send('leave');
    const [w] = conv.backgroundWork();
    const refused = await conv.stopBackground(w.id);
    await conv.checkBackground();
    await conv._server.request('test/endCommand', { threadId: conv.id, itemId: w.id });
    await until(() => events.some((e) => e.type === 'background' && e.status === 'done'));
    eq([w.command, refused, events.filter((e) => e.type === 'background').map((e) => e.status), conv.backgroundWork()],
      ['sleep 20; echo finished', { ok: false, said: 'This Codex cannot stop a command it left running.' }, ['running', 'done'], []],
      'without Codex\'s list, the items alone say what runs and when it ends, and Stop says it cannot be done');
    conv.dispose();
  } catch (e) {
    bad(`the run without background terminals failed: ${(e && e.stack) || e}`);
  } finally {
    await older.dispose();
  }
};
