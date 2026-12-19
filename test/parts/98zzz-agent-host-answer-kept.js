// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An answer to a permission request or a question that a window gives while no host can take it (src/agent-host/
 * remote.js respondPermission(), respondQuestion()): the host went away, as when it is killed and the next one waits for
 * the old one's lock, or it is stopping. The request stays open in the window, a second answer to it is turned away, and
 * once the conversation attaches to the next host the answer goes there, once, if that host still has the request open.
 * One the next host no longer has open is not sent, and one a host refused for another reason is not kept. The host
 * here is a stand-in client (remote.js makeClient); ids and words are made up.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const remote = require(path.join(root, 'src', 'agent-host', 'remote.js'));
  const { dirs } = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
  const until = async (f, ms = 2000) => { const end = Date.now() + ms; for (;;) { const v = f(); if (v) return v; if (Date.now() > end) return null; await wait(10); } };

  const id = '7c000000-0000-4000-8000-0000000000f2';
  const rec = { key: `claude:${id}`, id, engine: 'claude', epoch: 1, seq: 0, snap: { cwd: '/w', status: 'waiting' } };
  const ask = (requestId) => ({ type: 'permission', requestId, request: { kind: 'command', tool: 'Bash', command: 'npm test' } });
  const question = { type: 'question', requestId: 'q1', message: 'Which database?', schema: { type: 'object', properties: { db: { type: 'string' } } } };
  /* What the first host has, and what the next one has once it took the conversation on: p2 was settled there. */
  const first = [{ type: 'turnStart', turnId: 't1' }, ask('p1'), ask('p2'), ask('p3'), question];
  const next = [...first, { type: 'permissionSettled', requestId: 'p2', decision: 'allowOnce' }];

  let host = { epoch: 1, events: first, away: false };
  const answers = [];
  const notes = new Set();
  const reconnects = new Set();
  const away = () => Object.assign(new Error('the conversation host went away'), { code: 'disconnected' });
  const client = {
    get connected() { return !host.away; },
    hello: { capabilities: ['yield', 'received'] },
    request: async (method, params) => {
      if (method === 'createSession') return rec;
      if (host.away) throw away();
      if (method === 'attach') return { epoch: host.epoch, seq: host.events.length, snap: rec.snap, full: true, events: host.events, pending: [], work: [] };
      if (method === 'respondPermission' || method === 'respondQuestion') {
        answers.push([host.epoch, method, params.requestId, params.decision || (params.answer && params.answer.db)]);
        if (params.requestId === 'p3') throw Object.assign(new Error('the engine refused the answer'), { code: 'failed' });
        /* As a host's conversation does, it settles the request it took the answer to. */
        host.events = [...host.events, method === 'respondPermission' ? { type: 'permissionSettled', requestId: params.requestId, decision: params.decision }
          : { type: 'questionSettled', requestId: params.requestId, action: 'accept', answer: params.answer }];
        return true;
      }
      return null;
    },
    onNotification: (fn) => { notes.add(fn); return { dispose: () => notes.delete(fn) }; },
    onReconnect: (fn) => { reconnects.add(fn); return { dispose: () => reconnects.delete(fn) }; },
    onDisconnect: () => ({ dispose() {} }),
    ensure: async () => {}, close: () => {}, nudge: () => {},
  };
  const window = remote.createBackend({ dirs: dirs(tmp('answer-kept')), version: 't', start: () => {}, makeClient: () => client,
    engines: { claude: { channels: () => [{ name: 'Claude Code', program: '', args: [], env: {} }], storageDir: tmp('answer-kept-store') } } });
  try {
    const conv = await window.createSession('/w', { engine: 'claude' });
    conv.on(() => {});
    await conv.history();

    /* The host goes away; the user answers the three permission requests and the question. */
    host.away = true;
    const given = [conv.respondPermission('p1', 'allowOnce'), conv.respondPermission('p2', 'allowOnce'), conv.respondQuestion('q1', { db: 'sqlite' })];
    await wait(30);
    eq([given, answers, conv.respondPermission('p1', 'deny'), conv.respondQuestion('q1', { db: 'postgres' })], [[true, true, true], [], false, false],
      'with no host to take them, the answers are taken in the window, nothing reaches a host, and a second answer to the same request is turned away');

    /* A host that is there refuses p3's answer for another reason: it is not kept. */
    host.away = false;
    eq(conv.respondPermission('p3', 'allowOnce'), true, 'an answer to a request a host refuses is taken in the window');
    await until(() => answers.length === 1);
    eq([answers, conv.respondPermission('p3', 'allowOnce')], [[[1, 'respondPermission', 'p3', 'allowOnce']], false],
      'a host refused it, so the request is no longer open in the window');

    /* The next host takes the conversation on and the window attaches to it: p1 and q1 are still open there, p2 is not. */
    host = { epoch: 2, events: next, away: false };
    for (const fn of [...reconnects]) fn({});
    await until(() => answers.length >= 3);
    await wait(50);
    eq(answers.slice(1).sort(), [[2, 'respondPermission', 'p1', 'allowOnce'], [2, 'respondQuestion', 'q1', 'sqlite']],
      'once the window attaches to the next host, it gets the kept answers to the requests it still has open, each once: not p2, which it settled, nor p3, whose answer was not kept');

    /* Another attach sends nothing more, and the requests answered there are no longer open in the window. */
    for (const fn of [...reconnects]) fn({});
    await wait(80);
    eq([answers.length, conv.respondPermission('p1', 'allowOnce'), conv.respondQuestion('q1', { db: 'sqlite' })], [3, false, false],
      'after the next host took them, another attach sends no answer again, and those requests take no further answer');
  } finally { await window.dispose(); }
};
