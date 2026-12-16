// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex app-server no conversation runs on is stopped once nothing but background reads has used it for a while
 * (serverIdleMs): the conversation host's own parts list in the background (listSessions opts.background), which
 * neither starts an app-server nor keeps one running, so that a host no window is attached to lets Codex go and can end.
 * One that a request sent to it has had no answer from yet is in use, however long Codex takes to answer.
 *
 * Nothing here waits a set time for the idle sweep. A stop is waited for by its line in the log. That an app-server
 * was not stopped is read once a second channel's app-server (the witness), made ready after the one checked was last
 * used, has been stopped: the sweep that stopped it found the one checked idle at least as long, so it would have
 * stopped that one too had it counted as idle. A request is kept on its way for as long as that takes by holding the
 * stand-in's answer to it. That background listings are no use of it is read from when the engine says it was last
 * used (appServers), which none of them may change.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

/* Loaded into the stand-in through FAKE_CODEX_EXTRA: while the file FAKE_HOLD_FILE names a method, the stand-in's own
   answer to each request of it is kept back, and all those kept go once the file is empty. */
const HOLD = `'use strict';
const fs = require('fs');
const named = () => { try { return fs.readFileSync(process.env.FAKE_HOLD_FILE, 'utf8').trim(); } catch (_) { return ''; } };
const write = process.stdout.write.bind(process.stdout);
const held = [];
let next = false;
process.stdout.write = (chunk, ...rest) => {
  if (!next) return write(chunk, ...rest);
  next = false;
  held.push(chunk);
  return true;
};
setInterval(() => { if (held.length && !named()) for (const c of held.splice(0)) write(c); }, 20).unref();
exports.handle = (method) => { if (method === named()) next = true; return false; };
`;

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const dir = tmp('codex-idle-server');
  const logFile = path.join(dir, 'requests.jsonl');
  const holdFile = path.join(dir, 'hold');
  const holder = path.join(dir, 'hold.js');
  fs.writeFileSync(holder, HOLD);
  fs.writeFileSync(holdFile, '');
  const hold = (method) => fs.writeFileSync(holdFile, method);
  const asked = (method) => readJsonLines(logFile).filter((r) => r.method === method).length;
  const starts = () => asked('initialize');
  const lines = [];
  const stopsOf = (channel) => lines.filter((l) => l.startsWith(`stopped the app-server of channel ${channel}:`)).length;
  const stops = () => stopsOf('Test');
  const ids = (rows) => rows.map((r) => r.id).sort();
  /* Polls `cond` until it holds, for at most `ms`; false when it never did. */
  const until = async (cond, ms = 30000) => {
    for (const end = Date.now() + ms; !cond();) { if (Date.now() >= end) return false; await wait(20); }
    return true;
  };
  const engine = createEngine({
    channels: () => [
      { name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: logFile, FAKE_CODEX_EXTRA: holder, FAKE_HOLD_FILE: holdFile } },
      { name: 'Witness', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: path.join(dir, 'witness.jsonl') } },
    ],
    env: process.env, listReuseMs: 0, serverIdleMs: 300, log: (l) => lines.push(l) });
  /* Starts the witness's app-server by asking its Codex for its models, and waits for the sweep to stop it. */
  const witnessed = async () => {
    const had = stopsOf('Witness');
    await engine.persistentModels({ channel: 'Witness' });
    return until(() => stopsOf('Witness') > had);
  };
  try {
    const first = await engine.listSessions({});
    eq(starts(), 1, 'a listing for a window starts the app-server');
    /* Background listings go on every 100 ms until the app-server is stopped, and none of them may change when the
       engine says it was last used: that stays the end of the listing for the window. */
    const usedAt = () => { const a = typeof engine.appServers === 'function' ? engine.appServers().find((x) => x.channel === 'Test') : null; return a ? a.usedAt : null; };
    const used = usedAt();
    /* A use after this has a later time than the listing's. */
    await until(() => Date.now() > used);
    let touched = 0;
    for (const end = Date.now() + 30000; !stops() && !touched && Date.now() < end;) {
      await engine.listSessions({ background: true });
      const now = usedAt();
      if (now !== null && now !== used) touched++;
      await wait(100);
    }
    eq([used !== null, touched, stops(), starts()], [true, 0, 1, 1], 'background listings every 100 ms do not count as a use of the app-server, and it is stopped once idle');
    const kept = await engine.listSessions({ background: true });
    eq([ids(kept), starts()], [ids(first), 1], 'with none running, a background listing gives the rows of the last listing and starts none');
    await engine.listSessions({});
    eq(starts(), 2, 'the next listing for a window starts one again');

    /* A request Codex is slow to answer, outside any listing or conversation. */
    hold('model/list');
    const listed = asked('model/list');
    const models = engine.listModels().then((list) => list.length, (e) => e.message);
    await until(() => asked('model/list') > listed);
    eq([await witnessed(), stops()], [true, 1], 'an app-server that has not answered a request yet is not stopped as idle, however long the answer takes');
    hold('');
    eq(typeof await models, 'number', 'and the request gets its answer');

    /* A conversation being opened, while Codex is slow to start its thread. */
    hold('thread/start');
    const started = asked('thread/start');
    const opening = engine.createSession('/w', {}).then((c) => c, (e) => e);
    await until(() => asked('thread/start') > started);
    eq([await witnessed(), stops()], [true, 1], 'nor is one a conversation is being opened on, while Codex has not started its thread yet');
    hold('');
    const conv = await opening;
    if (conv instanceof Error) { bad(`the conversation is opened: ${conv.message}`); return; }
    eq(stops(), 1, 'the conversation is opened on it');

    eq([await witnessed(), stops()], [true, 1], 'an open conversation keeps its channel\'s app-server running');
    conv.dispose();
    eq([await until(() => stops() === 2), stops()], [true, 2], 'and once it is closed, the app-server is stopped after the idle time');
  } finally {
    await engine.dispose();
  }
};
