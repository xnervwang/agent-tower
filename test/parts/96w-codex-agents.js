// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation shows of the work it leaves to others and of the turns nobody typed, against the stand-in
 * app-server: a notice turn from sendNotice() (src/engines/codex/conversation.js), live and replayed.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const { NOTICE_HEAD, markNotices } = require(path.join(dir, 'conversation.js'));
  const vm = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const log = path.join(tmp('codex-agents'), 'requests.jsonl');
  const engine = createEngine({
    log: () => {},
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log } }],
    env: process.env,
  });
  const drawn = (events) => events.reduce((s, ev) => vm.reduce(s, ev, 1797000100000), vm.initialState()).items
    .filter((it) => it.kind === 'notice' || it.kind === 'aside' || it.kind === 'user').map((it) => [it.kind, it.label || '', String(it.text).slice(0, 40)]);
  try {
    /* ── a notice turn, live ── */
    const conv = await engine.createSession('/w', {});
    const events = [];
    conv.on((ev) => events.push(ev));
    const told = await conv.sendNotice(`${NOTICE_HEAD} a command ended.`);
    const kinds = events.filter((e) => e.type === 'turnStart' || e.type === 'userMessage').map((e) => [e.type, !!e.unsolicited, !!e.synthetic]);
    eq([told && told.type, kinds], ['turnEnd', [['userMessage', false, true], ['turnStart', true, false]]],
      'a notice turn: the notice comes before the turn it starts, which is unsolicited');
    eq(drawn(events), [['aside', 'Agent Tower notice', 'a command ended.']],
      'the page draws the notice folded and no line saying Codex started the turn for its goal');
    fs.writeFileSync(log, '');

    /* ── the same turn replayed ── */
    const replay = markNotices([{ type: 'turnStart', turnId: 'a', at: 1 }, { type: 'userMessage', text: 'Hi', at: 1 }, { type: 'text', delta: 'Hello', at: 2 }, { type: 'turnEnd', turnId: 'a', at: 3 },
      { type: 'turnStart', turnId: 'b', at: 4 }, { type: 'usage', at: 4 }, { type: 'userMessage', text: `${NOTICE_HEAD} a command ended.`, at: 4 }, { type: 'text', delta: 'Noted.', at: 5 }, { type: 'turnEnd', turnId: 'b', at: 6 }]);
    eq(replay.map((e) => `${e.type}${e.unsolicited ? ':unsolicited' : ''}${e.synthetic ? ':synthetic' : ''}`),
      ['turnStart', 'userMessage', 'text', 'turnEnd', 'userMessage:synthetic', 'turnStart:unsolicited', 'usage', 'text', 'turnEnd'],
      'replayed, a notice moves before the turn it started, as it came live');
    eq(drawn(replay), [['user', '', 'Hi'], ['aside', 'Agent Tower notice', 'a command ended.']],
      'and the page draws it the same way, with no line about a goal');
  } finally {
    await engine.dispose();
  }
};
