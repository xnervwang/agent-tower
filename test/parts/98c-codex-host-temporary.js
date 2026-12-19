// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Deleting a temporary Codex conversation through the conversation host (src/agent-host/host.js, unshown.js), with the
 * stand-in app-server (test/fake-codex/temporary.js for thread/delete and the sub-agents thread/list gives,
 * test/fake-codex/subagent-open.js for a sub-agent that names its parent). The host keeps a conversation no window shows
 * for a while; a delete of a temporary one lets go of it and of its sub-agents first, when no window shows any of them,
 * so the engine deletes it rather than refusing it as open; one busy with work it left running has that work stopped
 * first. One a window still shows stays open, and the engine refuses it.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { createRunners } = H('runners.js');
  const { createContexts } = H('context.js');
  const remote = H('remote.js');
  const { createBackend } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 8000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extras = [path.join(root, 'test', 'fake-codex', 'temporary.js'), path.join(root, 'test', 'fake-codex', 'subagent-open.js')].join(path.delimiter);
  /* The parent and the sub-agent of the earlier kind that test/fake-codex/subagent-open.js answers for. */
  const PARENT = '01a2aaaa-0000-7000-8000-000000000001';
  const EARLIER = '01a2aaaa-0000-7000-8000-000000000003';
  const base = tmp('codex-host-temporary');
  const d = dirs(base);
  const log = path.join(base, 'requests.jsonl');
  const deletes = () => { try { return readJsonLines(log).filter((r) => r.method === 'thread/delete').map((r) => r.params.threadId); } catch (_) { return []; } };
  const hostLog = [];
  const runners = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
  const contexts = createContexts({ log: (l) => hostLog.push(l), spawn: runners.spawn, d });
  /* A host that keeps a conversation no window shows for a minute, longer than this check runs. */
  const host = createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, idleConversationMs: 60000, idleHostMs: 60000,
    makeBackend: () => createBackend({ engines: contexts.contexts(), log: (l) => hostLog.push(l) }), onConfigure: (p) => { contexts.update(p); }, onExit: () => {} });
  eq(await host.listen(), { listening: true }, 'a host with the Codex engine listens');
  const window = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000,
    engines: { codex: { channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
      env: { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: extras, FAKE_CODEX_FAMILY: `${PARENT}:${EARLIER}` } }], storageDir: base } } });
  const ran = async (conv) => { const seen = []; conv.on((ev) => seen.push(ev)); await conv.send('hello'); await until(() => seen.some((e) => e.type === 'turnEnd')); };
  try {
    const view = window.engine('codex');

    /* ── One whose tab closed: the host still has it, and deleting it lets go of it first ── */
    const conv = await window.createSession(base, { temporary: true });
    await ran(conv);
    const key = `codex:${conv.id}`;
    conv.dispose();
    await until(() => { const rec = host.records.get(key); return rec && rec.clients.size === 0; });
    eq([host.records.has(key), (host.records.get(key) || { clients: new Set([1]) }).clients.size], [true, 0],
      'after its window lets go of a temporary conversation, the host still has it open, with no window attached');
    const r = await view.deleteTemporary(conv.id);
    eq([r && r.outcome, r && r.reason, host.records.has(key), deletes().includes(conv.id)], ['done', '', false, true],
      'deleting it then closes it in the host and Codex deletes it, rather than the engine refusing it as open');
    eq(hostLog.some((l) => l.includes(`closing ${key}: it is being deleted and no window shows it`)), true, "the host's log says why it closed it");

    /* ── One that left work running: deleting it stops that work, then lets go of it ── */
    const worker = await window.createSession(base, { temporary: true });
    await ran(worker);
    const workerKey = `codex:${worker.id}`;
    worker.dispose();
    await until(() => { const rec = host.records.get(workerKey); return rec && rec.clients.size === 0; });
    /* As the engine reports a command it left running in the background. */
    host.records.get(workerKey).pending = [{ kind: 'command', label: 'sleep 600' }];
    const before = readJsonLines(log).length;
    const rw = await view.deleteTemporary(worker.id);
    const asked = readJsonLines(log).slice(before).filter((x) => x.params && x.params.threadId === worker.id).map((x) => x.method);
    eq([rw && rw.outcome, host.records.has(workerKey), asked.includes('thread/backgroundTerminals/clean'), asked.indexOf('thread/backgroundTerminals/clean') < asked.indexOf('thread/delete')],
      ['done', false, true, true],
      'one still running work it left is not kept open for it: the host stops that work first, then lets go of it, and Codex deletes it');

    /* ── One a window still shows: it stays open and the engine refuses it ── */
    const shown = await window.createSession(base, { temporary: true });
    await ran(shown);
    const shownKey = `codex:${shown.id}`;
    const r2 = await view.deleteTemporary(shown.id);
    eq([r2 && r2.outcome, /is open in this window/.test((r2 && r2.reason) || ''), host.records.has(shownKey), deletes().includes(shown.id)], ['refused', true, true, false],
      'one a window still shows is not let go of: the engine refuses it and Codex deletes nothing');
    shown.dispose();

    /* ── A sub-agent's conversation opened in the host: let go of with the one that started it ── */
    /* A page that shows a conversation reads its history, which attaches the window to it in the host. */
    const parent = await window.session(PARENT, { cwd: base });
    await parent.history();
    const child = await window.session(EARLIER, { cwd: base });
    await child.history();
    eq(child.parent && child.parent() && child.parent().id, PARENT, 'the sub-agent conversation names the one that started it');
    child.dispose();
    const childKey = `codex:${EARLIER}`, parentKey = `codex:${PARENT}`;
    await until(() => { const c = host.records.get(childKey); return c && c.clients.size === 0; });
    const r3 = await view.deleteTemporary(PARENT);
    eq([r3 && r3.outcome, host.records.has(parentKey), host.records.has(childKey), deletes().includes(PARENT)], ['refused', true, true, false],
      'while a window shows the parent, neither it nor its sub-agent is let go of, and nothing is deleted');
    parent.dispose();
    await until(() => { const p = host.records.get(parentKey); return p && p.clients.size === 0; });
    const r4 = await view.deleteTemporary(PARENT);
    eq([r4 && r4.outcome, host.records.has(parentKey), host.records.has(childKey), deletes().filter((x) => x === PARENT || x === EARLIER)],
      ['done', false, false, [EARLIER, PARENT]],
      'once no window shows either, both are let go of and Codex deletes the sub-agent, then the one that started it');
  } finally {
    await window.dispose();
    await host.close({});
  }
};
