// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's Windows sandbox banner on a page that reads it again each time the engine says it may have changed, as the
 * host's side of the banner does (chat/src/host/codex-winsandbox.js), with the engine's part
 * (src/engines/codex/windows-sandbox.js) taking the system to be Windows. A reading that learns nothing new must not
 * say that anything changed: the page would read again, that reading would say so again, and so on. Where the
 * app-server cannot start, its start fails without waiting on anything, so that round never leaves the microtask
 * queue and the extension host does nothing else, timers and other extensions included.
 *
 * Each stand-in app-server counts the calls it gets. Past CAP it answers nothing (a Promise that never settles), which
 * ends such a round where there is one, so that the count can be read.
 */
const path = require('path');

const CAP = 30;

module.exports = async ({ eq, bad, root }) => {
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const SB = require(path.join(root, 'src', 'engines', 'codex', 'windows-sandbox.js'));
  const { createCodexWinSandbox } = require(path.join(root, 'chat', 'src', 'host', 'codex-winsandbox.js'));
  const ASK = { approvalPolicy: 'on-request', approvalsReviewer: 'user',
    sandbox: { type: 'workspaceWrite', writableRoots: ['C:\\proj'], networkAccess: false, excludeSlashTmp: false, excludeTmpdirEnvVar: false } };
  const never = () => new Promise(() => {});
  /* Two turns of the event loop: whatever the engine and the page do on their own has run by then. */
  const settle = async () => { await new Promise((r) => setImmediate(r)); await new Promise((r) => setImmediate(r)); };
  /* `p`, or nothing once the event loop has turned twice: a call left waiting on the stand-in's silence does not hold up
     the sections after it. */
  const within = (p) => Promise.race([p, settle()]);
  const conv = () => {
    const c = { id: 'cv', _channel: 'Codex', cwd: 'C:\\proj', mode: ASK, policy: () => c.mode, on: () => () => {} };
    c.send = async () => ({ type: 'turnEnd', reason: 'completed' });
    return c;
  };
  /* The engine's part with `server` as the channel's app-server, and a page of conversation c over it. */
  const pageOver = (server) => {
    const c = conv();
    const part = SB.create({ ctx: { platform: 'win32' }, log: () => {}, server, open: new Map([[c.id, c]]), pick: () => ({ name: 'Codex' }) });
    part.conversation(c);
    const posts = [];
    const host = createCodexWinSandbox({ conversation: c, engine: () => part.engine, post: (m) => posts.push(m) });
    return { c, part, host, posts, last: () => (posts.length ? posts[posts.length - 1].sandbox : undefined) };
  };
  /* A stand-in app-server whose answers `answer(method, n)` gives, n counting that method's requests from 1. */
  const stub = (answer) => {
    const n = {};
    const h = { n, request: (method) => { n[method] = (n[method] || 0) + 1; return n[method] > CAP ? never() : Promise.resolve().then(() => answer(method, n[method])); } };
    return h;
  };

  await section('a channel whose app-server does not start', async () => {
    let starts = 0;
    const p = pageOver(() => { starts++; return starts > CAP ? never() : Promise.reject(new Error('Codex is not installed')); });
    p.host.ready();
    await settle();
    eq(starts, 1, 'the page that opens asks for the app-server once, and nothing asks again on its own');
    eq(p.last(), null, 'and it shows no banner');
    await within(p.c.send('hi'));
    await settle();
    eq(starts, 2, 'a message asks again once, and then nothing does');
  });

  await section('requirements that cannot be read while the banner shows', async () => {
    const h = stub((method) => {
      if (method === 'windowsSandbox/readiness') return { status: 'notConfigured' };
      if (method === 'configRequirements/read') throw new Error('requirements unavailable');
      throw new Error(`no ${method}`);
    });
    const p = pageOver(async () => h);
    p.host.ready();
    await settle();
    const reads = h.n['configRequirements/read'] || 0;
    if (!(reads >= 1 && reads <= 2)) bad(`the requirements are read once or twice for the page that opens, not again and again: read ${reads} times`);
    else eq(true, true, 'the requirements are read once or twice for the page that opens, not again and again');
    await settle();
    eq(h.n['configRequirements/read'] || 0, reads, 'and nothing reads them again on its own');
    eq(p.last() && { show: p.last().show, requirementsError: p.last().requirementsError, pending: p.last().pending },
      { show: true, requirementsError: true, pending: false }, 'the page shows the banner with the requirements that could not be read');
  });

  await section('a readiness that cannot be read, then no app-server', async () => {
    let starts = 0;
    const h = stub((method) => { throw new Error(`${method}: connection reset`); });
    const p = pageOver(() => { starts++; return starts === 1 ? Promise.resolve(h) : starts > CAP ? never() : Promise.reject(new Error('Codex stopped')); });
    p.host.ready();
    await settle();
    if (!(starts >= 2 && starts <= 4)) bad(`the app-server is asked for a few times, not again and again: asked ${starts} times`);
    else eq(true, true, 'the app-server is asked for a few times, not again and again');
    const asked = starts;
    await settle();
    eq(starts, asked, 'and nothing asks again on its own');
    eq(p.last() && { show: p.last().show, readinessError: p.last().readinessError, pending: p.last().pending },
      { show: true, readinessError: true, pending: false }, 'the page shows that the readiness could not be read');
  });

  await section('× while the requirements are read again', async () => {
    let hold = null;
    const h = stub((method, i) => {
      if (method === 'windowsSandbox/readiness') return { status: 'notConfigured' };
      if (method === 'configRequirements/read') {
        if (hold && !hold.used) { hold.used = true; return hold.promise; }
        throw new Error('requirements unavailable');
      }
      throw new Error(`no ${method} (${i})`);
    });
    const p = pageOver(async () => h);
    p.host.ready();
    await settle();
    hold = {};
    hold.promise = new Promise((_, reject) => { hold.fail = () => reject(new Error('requirements unavailable')); });
    hold.promise.catch(() => {});
    const again = p.part.engine.windowsSandbox({ sessionId: 'cv' });
    await settle();
    eq(!!hold.used, true, 'a page that asks reads the requirements again');
    p.host.onMessage({ type: 'codexWinSandboxDismiss' });
    await settle();
    eq(p.last() && p.last().pending, true, 'the × meanwhile shows them as being read');
    hold.fail();
    await within(again);
    await settle();
    eq(p.last() && { show: p.last().show, requirementsError: p.last().requirementsError, pending: p.last().pending },
      { show: true, requirementsError: true, pending: false }, 'once that reading fails as before, the page is told, and no longer shows them as being read');
  });
};
