// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation gives each message it wrote the time the program recorded it at, as the program's replay
 * of the message says it (src/engines/claude/conversation.js recorded()): the message is given as it is written, and
 * a userMessageTime once its replay gives another time, the one its transcript keeps; a message the replay takes up
 * gets that time with its userMessage, and a replay without a time changes nothing. Against the stand-in program of
 * 96b-engine-claude.js, whose replays carry the time FAKE_REPLAY_AT names, in a Claude Code folder of
 * the check's own. Every wait is for a turn's end or an event.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);

  /* The stand-in, whose replay of a message carries FAKE_REPLAY_AT as its timestamp when that is set. */
  const plain = 'out({ type: \'user\', message: { role: \'user\', content: content || m.message.content }, parent_tool_use_id: null, ...base(), ...(m.uuid ? { uuid: m.uuid } : {}), isReplay: true });';
  const timed = 'out({ type: \'user\', message: { role: \'user\', content: content || m.message.content }, parent_tool_use_id: null, ...base(), ...(m.uuid ? { uuid: m.uuid } : {}), '
    + '...(process.env.FAKE_REPLAY_AT ? { timestamp: process.env.FAKE_REPLAY_AT } : {}), isReplay: true });';
  const original = fakeProgram.toString();
  const source = original.replace(plain, timed);
  eq([original.split(plain).length, source.includes(timed)], [2, true], 'the stand-in replays each message in one place, which can carry the time it recorded it at');
  const dir = tmp('message-time-fake');
  const fake = path.join(dir, 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${source})();\n`);

  const config = tmp('message-time-config');
  fs.mkdirSync(path.join(config, 'sessions'), { recursive: true });
  const cwd = tmp('message-time-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const RECORDED = '2026-12-01T08:00:05.000Z';
  const recordedAt = Date.parse(RECORDED);
  const channels = () => [
    { name: 'Timed', program: process.execPath, args: [fake], env: { FAKE_REPLAY_AT: RECORDED } },
    { name: 'Untimed', program: process.execPath, args: [fake], env: {} },
  ];
  const engine = createEngine({ env, storageDir: tmp('message-time-storage'), channels, log: () => {} });
  /* The events about the user's messages a conversation gives, from now on. */
  const watch = (c) => {
    const seen = [];
    const off = c.on((ev) => { if (ev && /^userMessage/.test(ev.type)) seen.push(ev); });
    return { seen, off };
  };
  /* Each message's time as the events give it, last one standing: a userMessage without `held`, or a userMessageTime. */
  const timesOf = (seen) => {
    const out = {};
    for (const ev of seen) if ((ev.type === 'userMessage' && !ev.held) || ev.type === 'userMessageTime') out[ev.messageId] = ev.at;
    return out;
  };
  try {
    /* A message that begins a turn: given as it is written, then the time its replay gives. */
    {
      const c = await engine.createSession(cwd, { channel: 'Timed' });
      const w = watch(c);
      const before = Date.now();
      await withTimeout(c.send('hello'), 20000, 'a turn');
      w.off();
      const shown = w.seen.filter((ev) => ev.type === 'userMessage' && !ev.held);
      const retimed = w.seen.filter((ev) => ev.type === 'userMessageTime');
      const mid = shown.length ? shown[0].messageId : '';
      eq([shown.length, !!mid, shown.length ? shown[0].at >= before : false], [1, true, true], 'the message is given once, as it is written, at the time it is written');
      eq(retimed.map((ev) => [ev.messageId === mid, ev.at]), [[true, recordedAt]], 'then once more, in a userMessageTime, at the time the program\'s replay of it says it recorded it');
      eq(w.seen.indexOf(retimed[0]) > w.seen.indexOf(shown[0]), true, 'after its userMessage');
      c.dispose();
    }

    /* A message sent while a turn runs: held, then taken up by its replay at the time the replay gives, with nothing
       after it; the one that began the turn gets its recorded time too. */
    {
      const c = await engine.createSession(cwd, { channel: 'Timed' });
      const w = watch(c);
      const first = c.send('pause');
      await withTimeout(new Promise((resolve) => { const off = c.on((ev) => { if (ev.type === 'userMessage' && !ev.held) { off(); resolve(); } }); }), 20000, 'the first message');
      const second = c.send('later');
      await withTimeout(Promise.all([first, second]), 30000, 'both turns');
      w.off();
      const held = w.seen.filter((ev) => ev.type === 'userMessage' && ev.held);
      const heldId = held.length ? held[0].messageId : '';
      const times = timesOf(w.seen);
      eq([held.length, Object.keys(times).length, Object.values(times).every((at) => at === recordedAt)], [1, 2, true],
        'a message held behind the turn and the one that began it both end with the time the program recorded each at');
      eq(w.seen.filter((ev) => ev.type === 'userMessageTime' && ev.messageId === heldId).length, 0,
        'the held one takes that time as its replay takes it up, with no userMessageTime after it');
      c.dispose();
    }

    /* A replay without a time: the message keeps the time it was written. */
    {
      const c = await engine.createSession(cwd, { channel: 'Untimed' });
      const w = watch(c);
      await withTimeout(c.send('hello'), 20000, 'a turn');
      w.off();
      eq([w.seen.filter((ev) => ev.type === 'userMessage' && !ev.held).length, w.seen.filter((ev) => ev.type === 'userMessageTime').length], [1, 0],
        'a replay that gives no time gives no userMessageTime');
      c.dispose();
    }
  } finally {
    await engine.dispose();
  }
};
