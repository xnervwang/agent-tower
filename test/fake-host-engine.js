// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An engine (src/engines/contract.js) for test/parts/98-agent-host.js, whose conversations are scripted by the text
 * sent to them:
 *
 *   "ask"          asks for a permission and ends the turn once it is answered
 *   "stream <n>"   sends n text deltas 20 ms apart
 *   "pend"         ends with a `pending` event of one timer; "unpend" with an empty one
 *   anything else  one reply naming the text
 *
 * Every event a conversation emits goes into its record, which history() gives back when it opens again.
 */

function createFakeEngine({ reportsPending = true } = {}) {
  const records = new Map();
  const live = new Map();
  const answers = [];
  let n = 0;

  function conversation(id, cwd) {
    const subs = new Set();
    const asks = new Map();
    const rec = records.get(id);
    const c = {
      id, cwd, engine: 'opencode', title: rec.title || '', status: 'idle', waitingTool: '', waitingKind: '', lastUserAt: 0, lastReplyAt: 0, disposed: false,
      on(fn) { subs.add(fn); return () => subs.delete(fn); },
      history: async () => rec.events.slice(),
      getModel: () => 'fake/model', options: () => [], commands: () => [], attachments: () => ({ images: false, files: true, selection: true }),
      setModel: async () => {}, checkBackground() {},
      abort() { for (const a of asks.values()) a(false); asks.clear(); },
      respondPermission(requestId, decision) {
        const a = asks.get(requestId);
        if (!a) return false;
        asks.delete(requestId);
        answers.push({ id, requestId, decision });
        emit({ type: 'permissionSettled', requestId, decision });
        a(true);
        return true;
      },
      dispose() { c.disposed = true; live.delete(id); },
      send(text) {
        const turnId = `t${++n}`;
        return (async () => {
          c.status = 'working';
          emit({ type: 'turnStart', turnId, at: Date.now() });
          emit({ type: 'userMessage', text, at: Date.now() });
          if (!c.title) { c.title = text; rec.title = text; emit({ type: 'title', title: text }); }
          const m = /^stream (\d+)$/.exec(text);
          if (text === 'ask') {
            const requestId = `p${n}`;
            c.status = 'waiting'; c.waitingTool = 'bash'; c.waitingKind = 'permission';
            const ok = await new Promise((resolve) => { asks.set(requestId, resolve); emit({ type: 'permission', requestId, request: { kind: 'command', tool: 'bash', summary: 'ls' } }); });
            c.status = 'working'; c.waitingTool = ''; c.waitingKind = '';
            emit({ type: 'text', delta: ok ? 'allowed' : 'stopped' });
          } else if (m) {
            for (let i = 0; i < Number(m[1]); i++) { emit({ type: 'text', delta: `${i},` }); await new Promise((r) => setTimeout(r, 20)); }
          } else if (text === 'pend') {
            emit({ type: 'text', delta: 'waiting on a timer' });
            emit({ type: 'pending', items: [{ kind: 'timer', until: Date.now() + 3600000, label: 'wake up' }] });
          } else if (text === 'unpend') {
            emit({ type: 'pending', items: [] });
          } else {
            emit({ type: 'text', delta: `you said ${text}` });
          }
          c.status = 'idle';
          c.lastReplyAt = Date.now();
          const end = { type: 'turnEnd', turnId, reason: 'endTurn', at: Date.now() };
          emit(end);
          return end;
        })();
      },
    };
    function emit(ev) { if (c.disposed) return; rec.events.push(ev); for (const fn of [...subs]) fn(ev); }
    live.set(id, c);
    return c;
  }

  const engine = {
    id: 'opencode', label: 'OpenCode', loginArgs: ['auth', 'login'], reportsPending,
    owns: () => true,
    program: async () => '/fake/opencode',
    canRename: () => true,
    listSessions: async () => [...records.entries()].map(([id, r]) => ({ id, title: r.title, cwd: r.cwd, status: live.has(id) ? live.get(id).status : 'idle', lastActiveAt: Date.now() })),
    async createSession(cwd) {
      const id = `ses_fake${String(++n).padStart(4, '0')}`;
      records.set(id, { cwd, title: '', events: [] });
      return conversation(id, cwd);
    },
    async session(id) {
      if (live.has(id)) return live.get(id);
      if (!records.has(id)) throw new Error(`no conversation ${id}`);
      return conversation(id, records.get(id).cwd);
    },
    listModels: async () => [{ id: 'fake/model', providerId: 'fake' }],
    isChild: (id) => id.startsWith('child_'),
    info: () => ({ path: '/fake/opencode', pid: 1 }),
    renameSession: async (id, title) => { records.get(id).title = title; },
    dispose: async () => { for (const c of [...live.values()]) c.dispose(); },
  };
  return { engine, records, live, answers };
}

module.exports = { createFakeEngine };
