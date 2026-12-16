// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A change of the window's Claude Code channels gives every open conversation's page its options again
 * (src/engines/claude/index.js relaunchOpen, conversation.js channelsChanged), so that its channel button follows the
 * list without a restart: one channel becoming two puts the button up, on the channel the conversation runs on; the
 * list changed to two other channels lists those, on the channel of the same Claude Code folder when its own is gone,
 * else on the first; one channel left takes the button away, and the next message starts the program on that channel.
 * A conversation whose program has not started gets them too. Which channel a conversation reads as is
 * channel-pin.js current(), as 96zzz-engine-claude-channel-pin.js checks it.
 *
 * The stand-in program is 96b's fake program. The options are emitted while the change is told, so each check reads
 * them right after it.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, wait, root }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const fake = path.join(tmp('chanopt-fake'), 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
  const log = path.join(tmp('chanopt-log'), 'starts.jsonl');
  const signed = tmp('chanopt-config-signed'), apart = tmp('chanopt-config-apart');
  const channel = (name, config) => ({ name, program: process.execPath, args: [fake], env: { CLAUDE_CONFIG_DIR: config, FAKE_CLAUDE_LOG: log, FAKE_CHANNEL: name } });
  /* Work and Other keep their conversations in the same Claude Code folder; Bare and Far each in another one. */
  const work = channel('Work', signed), other = channel('Other', signed), bare = channel('Bare', apart), far = channel('Far', tmp('chanopt-config-far'));
  const base = { ...process.env, PATH: '/nowhere' };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CONFIG_DIR']) delete base[k];
  const box = { chans: [work], subs: new Set() };
  const engine = createEngine({ env: base, storageDir: tmp('chanopt-store'), log: () => {}, channels: () => box.chans,
    onDidChangeChannels: (fn) => { box.subs.add(fn); return { dispose: () => box.subs.delete(fn) }; } });
  const setChannels = (next) => { box.chans = next; for (const fn of [...box.subs]) fn(); };
  const starts = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => Array.isArray(r.args)) : []);
  const until = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end && !fn()) await wait(20); return fn(); };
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
  try {
    const c = await engine.createSession(tmp('chanopt-cwd'), {});
    const first = await withTimeout(c.send('hello'), 20000, 'the first message');
    eq([first.reason, c.running(), c.channel(), (c.options().find((o) => o.id === 'channel') || null)], ['endTurn', true, 'Work', null],
      'a conversation started while Work is the only channel runs on it, and its options have no channel button');
    const page = watch(c);
    /* A conversation opened and not sent to, whose program has not started. */
    const idle = await engine.createSession(tmp('chanopt-cwd-idle'), {});
    const idlePage = watch(idle);

    /* ---------- one channel becomes two ---------- */
    let n = page.count();
    setChannels([work, other]);
    eq([page.count() > n, page.channel(), c.running(), starts().length], [true, { value: 'Work', values: ['Work', 'Other'] }, true, 1],
      'with a second channel added, the open conversation\'s page gets its options at once: a channel button with both channels, on Work, which its program goes on running on');
    eq(idlePage.channel(), { value: 'Work', values: ['Work', 'Other'] },
      'a conversation whose program has not started gets the channel button too, on the first channel, which it follows');

    /* ---------- the list changed to two other channels ---------- */
    n = page.count();
    setChannels([bare, other]);
    eq([page.count() > n, page.channel()], [true, { value: 'Other', values: ['Bare', 'Other'] }],
      'with its channel removed, the button lists the channels now set and stands on Other, the one that keeps its conversations in the same Claude Code folder');
    eq(await until(() => !c.running()), true, 'and its program, which Other would start otherwise, is let go');
    eq(idlePage.channel(), { value: 'Bare', values: ['Bare', 'Other'] }, 'the conversation not started stands on the first channel now set');
    n = page.count();
    setChannels([bare, far]);
    eq([page.count() > n, page.channel()], [true, { value: 'Bare', values: ['Bare', 'Far'] }],
      'with no channel of its Claude Code folder left, the button lists the channels now set and stands on the first');

    /* ---------- one channel left ---------- */
    n = page.count();
    setChannels([other]);
    eq([page.count() > n, page.channel(), idlePage.channel()], [true, null, null],
      'with one channel left, the options the pages get have no channel button');
    const again = await withTimeout(c.send('again'), 20000, 'a message after the change');
    const last = starts().pop() || { env: {} };
    eq([again.reason, last.env.FAKE_CHANNEL, c.channel(), (c.options().find((o) => o.id === 'channel') || null)], ['endTurn', 'Other', 'Other', null],
      'the next message starts the program on that channel, and the options still have no channel button');
  } finally {
    await engine.dispose();
  }
};
