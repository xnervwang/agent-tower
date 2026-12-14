// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The end of a Codex sub-agent its parent's turn says nothing of (src/engines/codex/subagent-stop.js), against the
 * stand-in app-server with test/fake-codex/agent-end.js: a sub-agent whose turn is interrupted once the turn that
 * spawned it is over gets its end from the engine, a stopped subagent event that draws no line; one Codex reports the
 * finish of, and one that ends while its parent's turn still runs, get none from it.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'agent-end.js');
  const log = path.join(tmp('codex-subagent-end'), 'requests.jsonl');
  const until = async (test) => { for (let i = 0; i < 200 && !test(); i++) await wait(10); return test(); };
  const lines = [];
  const engine = createEngine({
    log: (l) => lines.push(l),
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: extra } }],
    env: process.env,
  });
  const open = async () => {
    const conv = await engine.createSession('/w', {});
    const events = [];
    conv.on((ev) => events.push(ev));
    return { conv, events };
  };
  const ends = (events) => events.filter((e) => e.type === 'subagent' && e.status !== 'running').map((e) => [e.status, e.title, !!e.noLine]);
  const turnOver = (events) => events.some((e) => e.type === 'turnEnd');
  const settle = async (conv) => { await conv._server.request('thread/read', { threadId: conv.id }).catch(() => null); await wait(50); };
  try {
    /* ── interrupted once the parent's turn is over ── */
    const one = await open();
    await one.conv.send('agent end: spawn');
    await until(() => turnOver(one.events));
    const child = (one.events.find((e) => e.type === 'subagent') || {}).childId;
    await one.conv._server.request('test/childEnd', { threadId: one.conv.id, status: 'interrupted' });
    await until(() => ends(one.events).length > 0);
    await settle(one.conv);
    eq([ends(one.events), one.events.filter((e) => e.type === 'subagent' && e.noLine).map((e) => e.childId)], [[['stopped', 'Verify totals', true]], [child]],
      'a sub-agent whose turn is interrupted after its parent\'s turn is over gets its end from the engine: stopped, with no line of its own, as Codex reports no item of it');
    await one.conv._server.request('test/childEnd', { threadId: one.conv.id, status: 'interrupted' });
    await settle(one.conv);
    eq(ends(one.events).length, 1, 'and only once: a sub-agent already ended gets no second end');

    /* ── one Codex reports the finish of ── */
    const two = await open();
    await two.conv.send('agent end: spawn');
    await until(() => turnOver(two.events));
    await two.conv._server.request('test/childEnd', { threadId: two.conv.id, status: 'completed', item: true });
    await until(() => ends(two.events).length > 0);
    await settle(two.conv);
    eq(ends(two.events), [['done', 'Verify totals', false]], 'a sub-agent Codex reports the finish of gets that end only, a line of its own');

    /* ── one that ends while the parent's turn still runs ── */
    const three = await open();
    const sent = three.conv.send('agent end: hold');
    await until(() => three.events.some((e) => e.type === 'subagent'));
    await three.conv._server.request('test/childEnd', { threadId: three.conv.id, status: 'interrupted' });
    await settle(three.conv);
    const during = ends(three.events);
    await three.conv.abort();
    await Promise.race([sent, wait(3000)]);
    eq(during, [], 'a sub-agent interrupted while its parent\'s turn still runs gets no end from the engine: Codex says so in that turn');

    /* ── another conversation's sub-agent ── */
    const four = await open();
    await four.conv.send('agent end: spawn');
    await until(() => turnOver(four.events));
    const before = ends(one.events).length;
    await four.conv._server.request('test/childEnd', { threadId: four.conv.id, status: 'interrupted' });
    await until(() => ends(four.events).length > 0);
    await settle(one.conv);
    eq([ends(four.events).length, ends(one.events).length - before], [1, 0], 'the end goes to the conversation that started the sub-agent only');
    for (const c of [one.conv, two.conv, three.conv, four.conv]) c.dispose();
    if (!fs.existsSync(log)) bad('the stand-in wrote no request log');
  } catch (e) {
    bad(`the stand-in run failed: ${(e && e.stack) || e}; log: ${lines.slice(-5).join(' | ')}`);
  } finally {
    await engine.dispose();
  }
};
