// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Opening a sub-agent's conversation, against the stand-in app-server with test/fake-codex/subagent-open.js. Codex
 * loads a multi-agent v2 sub-agent only together with the conversation that started it, and its own panel shows such
 * a sub-agent's conversation without loading it and takes no message for it: so a sub-agent opened with nothing loaded
 * shows its history and says why its message box sends nothing; one opened while the conversation that started it is
 * open here follows its turns as they run; and every sub-agent names the conversation that started it, for the page's
 * way back. A sub-agent of the earlier kind still takes messages of its own.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'subagent-open.js');
  const { PARENT, CHILD, EARLIER, FIRST } = require(extra);
  const OWN = 'Spawn a sub-agent to verify the October totals, then wait f…';
  const { createEngine } = require(path.join(dir, 'index.js'));
  const until = async (fn) => { for (let i = 0; i < 500 && !fn(); i++) await wait(10); return fn(); };
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const watch = (conv) => { const evs = []; conv.on((ev) => evs.push(ev)); return evs; };
  const texts = (evs) => evs.filter((e) => e.type === 'text').map((e) => e.delta).join('');
  /* One engine, and so one stand-in app-server, for each section: what that app-server has loaded is its own. */
  const engineOf = (name) => {
    const log = path.join(tmp(name), 'requests.jsonl');
    const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log } }], env: process.env });
    const sent = (method, id) => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [])
      .filter((r) => r.method === method && (!id || (r.params && r.params.threadId === id)));
    return { engine, sent };
  };

  await section('a v2 sub-agent opened with nothing loaded', async () => {
    const { engine, sent } = engineOf('subagent-unloaded');
    try {
      const conv = await engine.session(CHILD);
      eq(conv.id, CHILD, 'the sub-agent\'s conversation opens although Codex refuses to resume it on its own');
      eq(texts(await conv.history()), 'Totals verified: 46 rows.', 'it shows the sub-agent\'s history, read without loading it');
      eq(sent('thread/resume', PARENT).length, 0, 'the conversation that started it is not loaded behind the user\'s back');
      eq(conv.parent(), { id: PARENT, title: 'Parent with a sub-agent', agentName: 'Verify totals', nickname: 'Laplace', ownTitle: OWN },
        'it names the conversation that started it, with that one\'s title, its own name from its agent path, its nickname, and its own title as Codex\'s page gives it');
      eq([OWN.length, FIRST.startsWith(OWN.slice(0, -1)), OWN.endsWith('…')], [60, true, true],
        'its own title is the first message of the conversation that started it, cut to 60 characters with an ellipsis, as Codex\'s page cuts a title');
      eq([typeof conv.readOnly(), conv.readOnly().length > 0], ['string', true], 'it says why its message box sends nothing');
      eq(['parent', 'readOnly'].every((k) => conv.remoteFields.includes(k)), true, 'and a window reads both through the conversation host');
      const evs = watch(conv);
      const end = await conv.send('Are you done?');
      eq([end && end.type, end && end.reason, end && end.error && end.error.message], ['turnEnd', 'error', conv.readOnly()],
        'a message sent to it ends at once, saying why');
      eq([sent('turn/start', CHILD).length, evs.filter((e) => e.type === 'userMessage').length], [0, 0], 'and reaches neither Codex nor its history');
      eq(await conv.sendNotice('Agent Tower notice, not a message from the user: a command finished.'), null, 'a notice is not sent to it either');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  await section('a v2 sub-agent opened while the conversation that started it is open', async () => {
    const { engine, sent } = engineOf('subagent-live');
    try {
      const parent = await engine.session(PARENT);
      eq([parent.parent(), parent.readOnly()], [null, ''], 'a conversation that is no sub-agent names no parent and takes messages');
      const child = await engine.session(CHILD);
      eq(sent('thread/resume', CHILD).length, 1, 'with its parent loaded here, the sub-agent is resumed');
      eq([child.parent(), child.readOnly().length > 0], [{ id: PARENT, title: 'Parent with a sub-agent', agentName: 'Verify totals', nickname: 'Laplace', ownTitle: OWN }, true],
        'it still names its parent and still takes no message of its own, as in Codex\'s own panel');
      const evs = watch(child);
      await parent.send('run-child');
      await until(() => texts(evs).includes('Checking November too.'));
      eq(texts(evs), 'Checking November too.', 'the sub-agent\'s turn shows in its tab as it runs');
      child.dispose();
      parent.dispose();
    } finally { await engine.dispose(); }
  });

  await section('a sub-agent of the earlier kind', async () => {
    const { engine, sent } = engineOf('subagent-earlier');
    try {
      const conv = await engine.session(EARLIER);
      eq([conv.parent(), conv.readOnly()], [{ id: PARENT, title: 'Parent with a sub-agent', nickname: 'Laplace', ownTitle: OWN }, ''],
        'it names its parent and takes messages of its own; with no agent path its page is headed by its nickname');
      const end = await conv.send('Go on.');
      eq([end && end.reason, sent('turn/start', EARLIER).length], ['endTurn', 1], 'a message goes to it as to any conversation');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  await section('a new conversation', async () => {
    const { engine } = engineOf('subagent-none');
    try {
      const conv = await engine.createSession('/w');
      eq([conv.parent(), conv.readOnly()], [null, ''], 'names no parent and takes messages');
      conv.dispose();
    } finally { await engine.dispose(); }
  });
};
