// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The messages between conversations carried out in the conversation host (src/agent-host/host-messages.js), with the
 * fake engine of test/fake-host-engine.js in a host started in this process and no window connected: a message from one
 * conversation that made the call reaches the other; one to a conversation waiting for an approval is not received; a
 * request with no call behind it is refused; a list request lists the other conversation; and no request is taken
 * between stop() and start().
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ ok, eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createChecks } = H('checks.js');
  const { createHostMessages } = H('host-messages.js');
  const messages = require(path.join(root, 'src', 'messages.js'));
  const line = require(path.join(root, 'src', 'message-line.js'));
  const sourceIds = require(path.join(root, 'src', 'source-ids.js'));
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 8000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  const base = tmp('host-messages');
  const home = tmp('host-messages-home');
  const d = dirs(base);
  const fake = createFakeEngine();
  let api = null, checks = null, mail = null;
  const host = createHost({ d, version: 't', log: () => {}, idleHostMs: 60000, runsUnasked: () => false,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
    modules: [(a) => {
      api = a;
      checks = createChecks(api, { confirmMs: 1500, pollMs: 50 });
      mail = createHostMessages(api, { checks, home, claimLaterMs: 0, verifyMs: 3000, pollMs: 100 });
      return { dispose() { mail.dispose(); checks.dispose(); } };
    }] });
  eq(await host.listen(), { listening: true }, 'the host listens');
  /* A window configures the engines and goes: from then on no window is connected. */
  const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: base } } });
  await w.listSessions();
  await w.dispose();
  await until(() => api.windows() === 0);
  eq(api.windows(), 0, 'no window is connected');

  const sid = sourceIds.opencodeId();
  const A = (await api.create(base, {})).id;
  const B = (await api.create(base, {})).id;
  await api.send(`opencode:${A}`, 'first');
  const seenB = [];
  api.onEvent((e) => { if (e.id === B) seenB.push(e.ev); });
  mail.start();
  mail.start();
  ok('start() twice is the same as once');

  const resultOf = (key) => until(() => { try { return JSON.parse(fs.readFileSync(path.join(home, messages.DIR, `${key}.result.json`), 'utf8')); } catch (_) { return null; } });
  /* A conversation's own call, then the request its tool writes. */
  const call = (from, to, text) => api.send(`opencode:${from}`, `call ${JSON.stringify({ name: 'message_conversation', input: { to, text } })}`);
  const request = (from, to, text, kind = 'send') => messages.writeRequest(home, { kind, from: { sourceId: sid, sessionId: from }, to, text, via: 'tool' });

  /* B's engine counts every message in its lastUserAt, as Codex's does. */
  const convB = host.records.get(`opencode:${B}`).conv;
  const sendB = convB.send;
  convB.send = function (...args) { convB.lastUserAt = Date.now(); return sendB.apply(this, args); };
  const userAtB = () => { const r = (api.sessions() || []).find((x) => x.sessionId === B); return r ? r.lastUserAt : -1; };

  await call(A, `${sid}:${B}`, 'hello B');
  const k1 = request(A, `${sid}:${B}`, 'hello B');
  const r1 = await resultOf(k1);
  eq(r1 && [r1.outcome, r1.to], ['submitted', `${sid}:${B}`], 'a message whose sender made the call is delivered with no window connected');
  await until(() => seenB.some((e) => e.type === 'turnEnd'));
  const got = seenB.filter((e) => e.type === 'userMessage').map((e) => e.text);
  const want = line.compose({ title: line.cleanTitle('first', A), sourceId: sid, sessionId: A, text: 'hello B' });
  eq(got, [want], 'the other conversation takes it as its next message, after the line that names the sender');
  eq(line.isMessage(got[0] || ''), true, 'which reads as a message from another conversation');
  eq([convB.lastUserAt > 0, userAtB()], [true, 0],
    "the host's list does not count another conversation's message as the user writing in the conversation that received it");
  /* state.json says whose turn each last was, so that a window does not tell the user of a reply to that message. */
  const rowOf = (id) => { try { const dir = fs.readdirSync(d.instances).map((n) => path.join(d.instances, n, 'state.json')).find((f) => fs.existsSync(f)); return JSON.parse(fs.readFileSync(dir, 'utf8')).conversations[`opencode:${id}`] || null; } catch (_) { return null; } };
  const rowB = await until(() => { const r = rowOf(B); return r && r.lastTurnByUser === false ? r : null; });
  eq(rowB && rowB.lastTurnByUser, false, "state.json gives the conversation whose turn the message started lastTurnByUser false");
  eq((rowOf(A) || {}).lastTurnByUser, undefined, "and the one whose turn its user's message started none");

  /* B waits for an approval. */
  const askAt = Date.now();
  const asking = api.send(`opencode:${B}`, 'ask');
  await until(() => api.record(`opencode:${B}`).status === 'waiting');
  await call(A, `${sid}:${B}`, 'are you there');
  const k2 = request(A, `${sid}:${B}`, 'are you there');
  const r2 = await resultOf(k2);
  eq(r2 && [r2.outcome, /waiting/.test(r2.reason)], ['notReceived', true], 'a message to a conversation waiting for an approval is not received, saying it waits');
  for (const ev of host.records.get(`opencode:${B}`).ring.all()) if (ev.type === 'permission') host.records.get(`opencode:${B}`).conv.respondPermission(ev.requestId, 'allowOnce');
  await asking;
  eq(userAtB() >= askAt, true, 'and a message the user wrote in it counts');
  const after = await until(() => { const r = rowOf(B); return r && r.lastTurnByUser === undefined ? r : null; });
  eq(after && after.lastTurnByUser, undefined, 'after a turn its user started, the row says nothing of whose turn it was');

  /* No call behind the request. */
  const k3 = request(A, `${sid}:${B}`, 'not asked for');
  const r3 = await resultOf(k3);
  eq(r3 && r3.outcome, 'refused', 'a request its sender made no call for is refused');
  eq(seenB.filter((e) => e.type === 'userMessage').some((e) => e.text.includes('not asked for')), false, 'and nothing reaches the other conversation');

  /* A list. */
  const k4 = request(A, '', '', 'list');
  const r4 = await resultOf(k4);
  eq(r4 && [r4.outcome, (r4.conversations || []).map((c) => c.key)], ['listed', [`${sid}:${B}`]], 'a list request lists the other conversation the host runs');
  eq(r4 && (r4.conversations || []).map((c) => [c.open, c.background]), [[false, true]],
    'which no window shows: it is listed as running in the background, not as open in a window');

  /* B let go of, as the host does once it has nothing pending and no window shows it: listed as not running, and a
     message opens it again in the host and reaches it. */
  api.close(`opencode:${B}`, {});
  await until(() => !api.record(`opencode:${B}`));
  const k6 = request(A, '', '', 'list');
  const r6 = await resultOf(k6);
  eq(r6 && (r6.conversations || []).map((c) => [c.key, c.open, c.background, c.stopped === true]), [[`${sid}:${B}`, false, false, true]],
    'a conversation the host let go of is listed as not running');
  const before = seenB.length;
  await call(A, `${sid}:${B}`, 'wake up B');
  const k7 = request(A, `${sid}:${B}`, 'wake up B');
  const r7 = await resultOf(k7);
  eq([r7 && r7.outcome, !!api.record(`opencode:${B}`)], ['submitted', true], 'a message for it opens it in the host again and is delivered');
  await until(() => seenB.slice(before).some((e) => e.type === 'userMessage'));
  eq(seenB.slice(before).filter((e) => e.type === 'userMessage').map((e) => e.text),
    [line.compose({ title: line.cleanTitle('first', A), sourceId: sid, sessionId: A, text: 'wake up B' })], 'and it takes the message');

  /* What keeps a message from opening a conversation the host does not have open. */
  {
    const src = { protocol: 1, id: 's', label: 'S', features: ['messages'], messaging: { generic: true, channels: [] }, madeRequest: async () => true,
      canDeliver: () => false, deliverAnswer: async () => ({ outcome: 'notReceived' }) };
    const reg = { entry: (id) => (id === 's' ? { id: 's', source: src } : null), get: (id) => (id === 's' ? src : null), all: () => [src] };
    const engineSource = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
    const tempWords = require(path.join(root, 'src', 'temp-words.js'));
    const sessionStore = require(path.join(root, 'src', 'session-store.js'));
    /* Archived, or no longer, in a window's session list: a project's record in the shared folder, which the host reads
       for every project (session-store.js archivedIn). */
    const markArchived = async (pairs, on) => {
      const st = sessionStore.createStore({ key: '98c0a7c0a7c0a7c0' });
      st.archive(pairs, on);
      const want = (p) => sessionStore.archivedIn().has(sessionStore.storeKey(p[0], p[1])) === on;
      await until(() => { st.flush(); return pairs.every(want); }, 5000);
      st.dispose();
    };
    const outcome = async (name, { temp = false, inbound = '', openError = null } = {}) => {
      const mhome = tmp(`host-messages-wake-${name}`);
      const recs = new Set();
      const opened = [];
      const stub = {
        hostKeyOf: (s, id) => `claude:${id}`,
        record: (k) => (recs.has(k) ? { key: k } : null),
        sessions: () => [{ sourceId: 's', sessionId: 'me', open: true, shown: true, running: true, lastActiveAt: Date.now() },
          { sourceId: 's', sessionId: 'off', open: false, shown: false, running: false, cwd: '/w', lastActiveAt: Date.now() - 60e3 },
          { sourceId: 's', sessionId: 'old', open: false, shown: false, running: false, cwd: '/w', lastActiveAt: Date.now() - 48 * 3600e3 }],
        inbound: () => inbound,
        open: async (id, o) => { opened.push([id, o.engine]); if (openError) throw openError; recs.add(`claude:${id}`); return { key: `claude:${id}` }; },
        deliver: async (k) => (recs.has(k) ? { outcome: 'submitted' } : { outcome: 'notReceived', reason: 'it is not running in the conversation host' }),
      };
      const hm = createHostMessages(stub, { checks: { registry: reg }, home: mhome, claimLaterMs: 0, verifyMs: 500, pollMs: 50,
        closedTemp: () => temp });
      hm.start();
      const read = (key) => until(() => { try { return JSON.parse(fs.readFileSync(path.join(mhome, messages.DIR, `${key}.result.json`), 'utf8')); } catch (_) { return null; } });
      const list = await read(messages.writeRequest(mhome, { kind: 'list', from: { sourceId: 's', sessionId: 'me' } }));
      const sent = await read(messages.writeRequest(mhome, { kind: 'send', from: { sourceId: 's', sessionId: 'me' }, to: 's:off', text: 'hi', via: 'tool' }));
      await hm.stop();
      hm.dispose();
      return { listed: (list && list.conversations || []).map((c) => [c.key, c.stopped === true]), sent: sent && [sent.outcome, sent.reason || ''], opened };
    };
    const plain = await outcome('plain');
    eq(plain, { listed: [['s:off', true]], sent: ['submitted', ''], opened: [['off', 'claude']] },
      'the list names one active in the last day that does not run, not one idle for two days; a message to it opens it, then reaches it');
    /* Archiving changes only a conversation's place in the session list and when the list deletes it: one archived is
       opened and reached as the others are. */
    await markArchived([['s', 'off']], true);
    let archivedOne = null;
    try { archivedOne = await outcome('archived'); } finally { await markArchived([['s', 'off']], false); }
    eq([archivedOne.sent, archivedOne.opened], [['submitted', ''], [['off', 'claude']]],
      'a message to an archived conversation the host does not have open opens it there, then reaches it, as for one not archived');
    const elsewhere = Object.assign(new Error('it is open in a terminal, which has to let it go first'), { code: 'elsewhere' });
    const kept = await Promise.all([outcome('temp', { temp: true }), outcome('refuse', { inbound: 'refuse' }),
      outcome('hold', { inbound: 'hold' }), outcome('elsewhere', { openError: elsewhere })]);
    eq(kept.map((o) => [o.sent, o.opened.length]), [
      [['notReceived', tempWords.REFUSED], 0],
      [['notReceived', engineSource.REFUSED], 0],
      [['notReceived', engineSource.HELD], 0],
      [['notReceived', 'it is open in a terminal, which has to let it go first'], 1]],
    'it is not opened when it is a temporary conversation whose tab closed, or when its user set Claude Code to refuse or hold '
      + 'messages from other conversations; when another process has it open, the message is not received with that reason');

    /* For a supervisor's message (host-supervisors.js send()): Claude Code's setting for other conversations' messages
       does not apply, as deliver() does not apply it to one; an archived conversation is opened as any other. */
    const { wakeOf } = H('host-messages.js');
    const up = [];
    const stub2 = { hostKeyOf: (s, id) => `claude:${id}`, record: (k) => (up.includes(k) ? { key: k } : null), sessions: () => [], inbound: () => 'refuse',
      open: async (id) => { up.push(`claude:${id}`); return { key: `claude:${id}` }; } };
    const forLead = wakeOf(stub2, { inbound: false, closedTemp: () => false });
    await markArchived([['s', 'shelved']], true);
    let woke, shelved;
    try {
      woke = await forLead({ sourceId: 's', sessionId: 'off' });
      shelved = await forLead({ sourceId: 's', sessionId: 'shelved' });
    } finally { await markArchived([['s', 'shelved']], false); }
    eq([woke, shelved, up], [null, null, ['claude:off', 'claude:shelved']],
      'for a supervisor\'s message a stopped conversation is opened though its user set Claude Code to refuse other conversations\' messages, an archived one too');
  }

  /* The session table's rows as the list takes them, and a Codex conversation with no message yet left out. */
  {
    const { indexOf } = H('host-messages.js');
    const rows = [
      { sourceId: 's', sessionId: 'bg', open: true, shown: false, running: true },
      { sourceId: 's', sessionId: 'win', open: true, shown: true, running: true },
      { sourceId: 's', sessionId: 'listed', open: false, shown: false, running: true },
      { sourceId: 's', sessionId: 'new', open: true, shown: true, running: true, unstarted: true },
    ];
    eq(indexOf(rows).map((c) => [c.sessionId, c.open, c.background, c.unstarted]),
      [['bg', false, true, false], ['win', true, false, false], ['listed', false, false, false], ['new', true, false, true]],
      'a row the host runs and no window shows is in the background; one a window shows is open; unstarted is kept');
    const src = { protocol: 1, id: 's', label: 'S', features: ['messages'], messaging: { generic: true, channels: [] }, madeRequest: async () => true };
    const reg = { entry: (id) => (id === 's' ? { id: 's', source: src } : null), get: (id) => (id === 's' ? src : null) };
    const mhome = tmp('host-messages-index');
    const m = messages.createMessages({ home: mhome, registry: reg, deliver: async () => ({ outcome: 'submitted' }), claimLaterMs: 0,
      index: () => indexOf([{ sourceId: 's', sessionId: 'me', open: true, shown: true, running: true }].concat(rows)) });
    const k = messages.writeRequest(mhome, { kind: 'list', from: { sourceId: 's', sessionId: 'me' } });
    m.pump();
    const got = await until(() => { try { return JSON.parse(fs.readFileSync(path.join(mhome, messages.DIR, `${k}.result.json`), 'utf8')); } catch (_) { return null; } });
    eq(got && (got.conversations || []).map((c) => [c.key, c.open, c.background]),
      [['s:win', true, false], ['s:bg', false, true], ['s:listed', false, false]],
      'the list puts the one a window shows first, says which runs in the background, and leaves out the Codex one that has had no message yet');
    m.dispose();
  }

  /* A Claude Code conversation the host does not run, as a claude --bg session is: its Claude Code source confirms a
     send from the conversation's transcript. */
  {
    const BG = 'f1bc76a3-0000-4000-8000-0000000000b9';
    const to = 'claude-code:c4b50f40-0000-4000-8000-000000000001';
    const at = Date.now();
    const file = path.join(tmp('host-messages-bg'), `${BG}.jsonl`);
    const command = `python3 /home/u/hooks/message.py send --to ${to} <<'EOF'\nThe job is done.\nEOF`;
    fs.writeFileSync(file, `${JSON.stringify({ type: 'assistant', timestamp: new Date(at - 300).toISOString(), sessionId: BG,
      message: { role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_bg1', name: 'Bash', input: { command } }] } })}\n`);
    const fakeApi = { conversations: () => [], onEvent: () => ({ dispose() {} }), sourceIdOf: (e) => (e === 'claude' ? 'claude-code' : e),
      engineOfSource: (s) => (s === 'claude-code' ? 'claude' : ''), record: () => null, deliver: async () => ({ outcome: 'submitted' }) };
    const bg = createChecks(fakeApi, { engines: ['claude'], confirmMs: 300, pollMs: 20, transcriptOf: (id) => (id === BG ? file : '') });
    const cc = bg.registry.get('claude-code');
    const details = { to, at, via: 'command' };
    eq([await cc.madeRequest(BG, 'send', 'The job is done.', details), await cc.madeRequest(BG, 'send', 'The job is done.', details),
      await cc.madeRequest(BG, 'send', 'Push the tag.', details)], [true, false, false],
    'in the host, a send from a Claude Code conversation it does not run is confirmed once from that conversation\'s transcript, and one its transcript does not hold is refused');
    bg.dispose();
  }

  /* Between stop() and start() nothing is taken. */
  await mail.stop();
  const k5 = request(A, '', '', 'list');
  mail.pump();
  await wait(400);
  eq([fs.existsSync(path.join(home, messages.DIR, `${k5}.json`)), fs.existsSync(path.join(home, messages.DIR, `${k5}.result.json`))], [true, false],
    'after stop() a request stays where it was written');
  mail.start();
  const r5 = await resultOf(k5);
  eq(r5 && r5.outcome, 'listed', 'and start() takes it');

  await mail.stop();
  await host.close({});
  ok('the host closed');
};
