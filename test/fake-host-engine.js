// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An engine (src/engines/contract.js) for test/parts/98-agent-host.js, whose conversations are scripted by the last
 * line of the text sent to them, so that a message with lines of its own before it still scripts the turn:
 *
 *   "ask"          asks for a permission and ends the turn once it is answered
 *   "askplan"      asks to approve a plan (Claude Code's ExitPlanMode), the same way
 *   "askform"      asks a question with a form, answered through respondQuestion(), and ends the turn then
 *   "stream <n>"   sends n text deltas 20 ms apart
 *   "streamask <n>"  the same, then asks for a permission as "ask" does, as a turn that runs a while before it asks
 *   "hold"         sends one text delta and runs until the check calls release(id) or the turn is aborted
 *   "holdask"      the same, then asks for a permission as "ask" does
 *   "pend"         ends with a `pending` event of one timer; "unpend" with an empty one
 *   "leave"        leaves a detached command running, and a background command that ends in the same turn; "unleave"
 *                  ends the detached command
 *   "askreply"     ends with an empty `pending` event, its reply leaving a question: the turn ends with waitingFor
 *                  'question', and the conversation waits for the answer with turnRunning false
 *   "call <json>"  a toolCall event of { name, input } as the JSON gives them, as an agent reports a call it makes
 *   "emit <json>"  each event of the JSON array as it is, in the turn
 *   anything else  one reply naming the text
 *
 * Every event a conversation emits goes into its record, which history() gives back when it opens again. A
 * conversation made while the engine's `takenSignal` is true has `takenSignal` true, as Claude Code's has.
 * `duringHistory({ id, emit })`, when given, runs in history() after the record is read and before it answers, as an
 * engine that sends events while it reads (Codex asking for the background terminals of a conversation it opens again).
 * Given `processId(id)`, each conversation also has processId(), as a Claude Code conversation does, where it is the
 * pid of the program that runs only that conversation; Codex and OpenCode conversations share a program and have none.
 * emitTo(id, ev) gives event `ev` as conversation `id`'s, for a check that scripts a conversation's events itself.
 * release(id) lets the turn "hold" or "holdask" holds in conversation `id` go on (false when none holds), and
 * holding(id) says whether one holds.
 * `store` ({ records: Map, n: 0 }), when given, is where the conversations' records and the count behind their ids and
 * turn ids are kept, so that two engines, as two hosts each have one, share them as two programs share the files on disk.
 */

function createFakeEngine({ reportsPending = true, duringHistory = null, processId = null, store = null } = {}) {
  const shared = store && typeof store === 'object' ? store : { records: new Map(), n: 0 };
  if (!(shared.records instanceof Map)) shared.records = new Map();
  if (!Number.isInteger(shared.n)) shared.n = 0;
  const records = shared.records;
  const live = new Map();
  const answers = [];
  const emitters = new Map();
  /* The turns "hold" holds, by conversation id: what lets each go on. */
  const holds = new Map();
  const next = () => ++shared.n;

  function conversation(id, cwd) {
    const subs = new Set();
    const asks = new Map();
    const rec = records.get(id);
    const c = {
      id, cwd, engine: 'opencode', title: rec.title || '', status: 'idle', waitingTool: '', waitingKind: '', lastUserAt: 0, lastReplyAt: 0, disposed: false,
      ...(engine.takenSignal === true ? { takenSignal: true } : {}),
      on(fn) { subs.add(fn); return () => subs.delete(fn); },
      history: async () => {
        const read = rec.events.slice();
        if (duringHistory) await duringHistory({ id, emit });
        return read;
      },
      getModel: () => 'fake/model', options: () => [], commands: () => [], attachments: () => ({ images: false, files: true, selection: true }),
      setModel: async () => {}, checkBackground() {}, started: 0, start: async () => { c.started++; },
      abort() { for (const a of asks.values()) a(false); asks.clear(); const h = holds.get(id); if (h) { holds.delete(id); h(); } },
      respondQuestion(requestId, answer) {
        const a = asks.get(requestId);
        if (!a) return false;
        asks.delete(requestId);
        answers.push({ id, requestId, answer });
        emit({ type: 'questionSettled', requestId, action: 'accept', answer: answer && typeof answer === 'object' ? answer : {} });
        a(true);
        return true;
      },
      respondPermission(requestId, decision, opts) {
        const a = asks.get(requestId);
        if (!a) return false;
        asks.delete(requestId);
        answers.push({ id, requestId, decision, ...(opts && typeof opts === 'object' ? { opts } : {}) });
        emit({ type: 'permissionSettled', requestId, decision });
        a(true);
        return true;
      },
      dispose() { c.disposed = true; live.delete(id); },
      send(text) {
        const turnId = `t${next()}`;
        return (async () => {
          c.status = 'working'; c.waitingTool = ''; c.waitingKind = '';
          if (c.turnRunning === false) c.turnRunning = true;
          emit({ type: 'turnStart', turnId, at: Date.now() });
          emit({ type: 'userMessage', text, at: Date.now() });
          if (!c.title) { c.title = text; rec.title = text; emit({ type: 'title', title: text }); }
          const cmd = String(text).split('\n').pop();
          const m = /^stream (\d+)$/.exec(cmd);
          const later = /^streamask (\d+)$/.exec(cmd);
          if (cmd === 'hold' || cmd === 'holdask') {
            emit({ type: 'text', delta: 'working on it', at: Date.now() });
            await new Promise((r) => holds.set(id, r));
          }
          if (cmd === 'holdask') {
            const requestId = `p${shared.n}`;
            c.status = 'waiting'; c.waitingTool = 'bash'; c.waitingKind = 'permission';
            const ok = await new Promise((resolve) => { asks.set(requestId, resolve); emit({ type: 'permission', requestId, request: { kind: 'command', tool: 'bash', summary: 'ls' } }); });
            c.status = 'working'; c.waitingTool = ''; c.waitingKind = '';
            emit({ type: 'text', delta: ok ? 'allowed' : 'stopped' });
          } else if (cmd === 'hold') {
            /* Let go on: the turn ends below. */
          } else if (later) {
            for (let i = 0; i < Number(later[1]); i++) { emit({ type: 'text', delta: `${i},` }); await new Promise((r) => setTimeout(r, 20)); }
            const requestId = `p${shared.n}`;
            c.status = 'waiting'; c.waitingTool = 'bash'; c.waitingKind = 'permission';
            const ok = await new Promise((resolve) => { asks.set(requestId, resolve); emit({ type: 'permission', requestId, request: { kind: 'command', tool: 'bash', summary: 'ls' } }); });
            c.status = 'working'; c.waitingTool = ''; c.waitingKind = '';
            emit({ type: 'text', delta: ok ? 'allowed' : 'stopped' });
          } else if (cmd === 'ask') {
            const requestId = `p${shared.n}`;
            c.status = 'waiting'; c.waitingTool = 'bash'; c.waitingKind = 'permission';
            const ok = await new Promise((resolve) => { asks.set(requestId, resolve); emit({ type: 'permission', requestId, request: { kind: 'command', tool: 'bash', summary: 'ls' } }); });
            c.status = 'working'; c.waitingTool = ''; c.waitingKind = '';
            emit({ type: 'text', delta: ok ? 'allowed' : 'stopped' });
          } else if (cmd === 'askplan') {
            const requestId = `p${shared.n}`;
            c.status = 'waiting'; c.waitingTool = 'ExitPlanMode'; c.waitingKind = 'plan';
            const ok = await new Promise((resolve) => { asks.set(requestId, resolve); emit({ type: 'permission', requestId, request: { kind: 'other', tool: 'ExitPlanMode', summary: 'Accept this plan?', plan: '# Plan' } }); });
            c.status = 'working'; c.waitingTool = ''; c.waitingKind = '';
            emit({ type: 'text', delta: ok ? 'accepted' : 'kept planning' });
          } else if (cmd === 'askform') {
            const requestId = `q${shared.n}`;
            c.status = 'waiting'; c.waitingTool = 'question'; c.waitingKind = 'question';
            const ok = await new Promise((resolve) => {
              asks.set(requestId, resolve);
              emit({ type: 'question', requestId, message: 'Which database?', schema: { type: 'object', properties: { db: { type: 'string', enum: ['postgres', 'sqlite'] } }, required: ['db'] } });
            });
            c.status = 'working'; c.waitingTool = ''; c.waitingKind = '';
            emit({ type: 'text', delta: ok ? 'answered' : 'stopped' });
          } else if (m) {
            for (let i = 0; i < Number(m[1]); i++) { emit({ type: 'text', delta: `${i},` }); await new Promise((r) => setTimeout(r, 20)); }
          } else if (cmd === 'pend') {
            emit({ type: 'text', delta: 'waiting on a timer' });
            emit({ type: 'pending', items: [{ kind: 'timer', until: Date.now() + 3600000, label: 'wake up' }] });
          } else if (cmd === 'unpend') {
            emit({ type: 'pending', items: [] });
          } else if (cmd === 'leave') {
            emit({ type: 'background', id: 'detached:901:1', kind: 'detached', title: 'sleep 900', command: 'sleep 900', pid: 901, startedAt: 1, status: 'running', at: Date.now() });
            emit({ type: 'background', id: 'call_9', kind: 'shell', title: 'npm test', status: 'running', at: Date.now() });
            emit({ type: 'background', id: 'call_9', kind: 'shell', title: 'npm test', status: 'done', at: Date.now() });
          } else if (cmd === 'unleave') {
            emit({ type: 'background', id: 'detached:901:1', kind: 'detached', title: 'sleep 900', pid: 901, status: 'done', outcome: 'ended', at: Date.now() });
          } else if (cmd === 'askreply') {
            emit({ type: 'text', delta: 'Which database?' });
            emit({ type: 'pending', items: [] });
            c.status = 'waiting'; c.waitingTool = 'question'; c.waitingKind = 'question'; c.turnRunning = false;
            c.lastReplyAt = Date.now();
            const ended = { type: 'turnEnd', turnId, reason: 'endTurn', waitingFor: 'question', at: Date.now() };
            emit(ended);
            return ended;
          } else if (cmd.startsWith('emit ')) {
            for (const ev of JSON.parse(cmd.slice(5))) emit({ at: Date.now(), ...ev });
          } else if (cmd.startsWith('call ')) {
            const call = JSON.parse(cmd.slice(5));
            emit({ type: 'toolCall', id: `call${shared.n}`, name: call.name, input: call.input || {}, at: Date.now() });
            emit({ type: 'toolResult', id: `call${shared.n}`, content: 'done', isError: false, at: Date.now() });
          } else if (cmd === 'askinput') {
            /* A permission request whose call says what it is about (waitingInput), as Claude Code's does. */
            const requestId = `p${shared.n}`;
            c.status = 'waiting'; c.waitingTool = 'Bash'; c.waitingKind = 'permission'; c.waitingInput = 'npm test';
            const ok = await new Promise((resolve) => { asks.set(requestId, resolve); emit({ type: 'permission', requestId, request: { kind: 'command', tool: 'Bash', command: 'npm test' } }); });
            c.status = 'working'; c.waitingTool = ''; c.waitingKind = ''; c.waitingInput = '';
            emit({ type: 'text', delta: ok ? 'allowed' : 'stopped' });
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
    if (processId) c.processId = () => processId(id);
    emitters.set(id, emit);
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
      const id = `ses_fake${String(next()).padStart(4, '0')}`;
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
  const release = (id) => { const h = holds.get(id); if (!h) return false; holds.delete(id); h(); return true; };
  return { engine, records, live, answers, emitTo: (id, ev) => { const e = emitters.get(id); if (e) e(ev); }, release, holding: (id) => holds.has(id) };
}

module.exports = { createFakeEngine };
