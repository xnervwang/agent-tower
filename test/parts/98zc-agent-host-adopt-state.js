// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a conversation host takes on from the one before it is what that host had, and the work it does for that is
 * small. The journal (src/agent-host/journal.js) gives each event it reads back with the length of its JSON, read off
 * its line; a log cut before a turn told again keeps its lines byte for byte, serializing none of them; a ring
 * (ring.js) counts an event as the size it is given and is the same ring as one that works the sizes out. A host
 * serializes each event of a conversation once, for its ring and its journal. Then two hosts in this process on one
 * set of folders, with two engines that leave their conversations running when a host hands over: the next host gives
 * a window, from any number on, what the first one gave, its conversation list and its journals are the same, also for
 * a conversation whose engine tells its waiting turn again, but for the host each journal's meta.json names: the first
 * host's, handed over, once it has handed over, and the next host's once it took the journal on; it serializes none of
 * the events it reads back; and each engine takes its conversations on without waiting for another engine to finish.
 */
const fs = require('fs');
const path = require('path');

/*
 * An engine (src/engines/contract.js) whose conversations go on when a host hands over (suspend()) and come back to the
 * next host with adopt(), as Claude Code's and OpenCode's do with their programs. A check gives each conversation its
 * events with emit(). With `replays`, adopt() says that the turn a waiting conversation runs is running, and start()
 * tells that turn again from its first event, as Claude Code's engine does; `adoptWaits` is awaited before adopt()
 * answers, and `onStart` is called as start() begins.
 */
function adoptable(id, { replays = false } = {}) {
  const convs = new Map();
  let n = 0;
  const fake = { convs, suspended: 0, adoptWaits: null, onStart: null, adoptCalls: 0 };
  const conversation = (cid, cwd) => {
    const subs = new Set();
    const c = {
      id: cid, cwd, engine: id, title: '', status: 'idle', waitingTool: '', waitingKind: '', lastUserAt: 0, lastReplyAt: 0, turnRunning: false,
      /* The events of the turn that runs, from its turnStart on. */
      turn: [],
      on(fn) { subs.add(fn); return () => subs.delete(fn); },
      history: async () => [],
      getModel: () => `${id}/model`, options: () => [], commands: () => [], attachments: () => ({ images: false, files: true, selection: true }),
      setModel: async () => {}, checkBackground() {}, abort() {}, dispose() { convs.delete(cid); },
      send: async () => null,
      emit(ev) {
        if (ev.type === 'turnStart') { c.turn = []; c.status = 'working'; c.turnRunning = true; }
        if (c.turnRunning) c.turn.push(ev);
        if (ev.type === 'permission') { c.status = 'waiting'; c.waitingKind = 'permission'; c.waitingTool = 'bash'; }
        if (ev.type === 'turnEnd') { c.status = 'idle'; c.turnRunning = false; c.waitingKind = ''; c.waitingTool = ''; c.turn = []; }
        if (ev.type === 'title') c.title = ev.title;
        for (const fn of [...subs]) fn(ev);
      },
    };
    convs.set(cid, c);
    return c;
  };
  fake.engine = {
    id, label: id, reportsPending: false,
    owns: (cid) => convs.has(cid) || String(cid).startsWith(`${id}-`),
    program: async () => `/fake/${id}`,
    listSessions: async () => [...convs.values()].map((c) => ({ id: c.id, title: c.title, cwd: c.cwd, status: c.status, lastActiveAt: 1 })),
    async createSession(cwd) { return conversation(`${id}-${String(++n).padStart(3, '0')}`, cwd); },
    async session(cid) { if (convs.has(cid)) return convs.get(cid); throw new Error(`no conversation ${cid}`); },
    listModels: async () => [],
    async suspend() { fake.suspended += 1; },
    async adopt() {
      fake.adoptCalls += 1;
      if (fake.adoptWaits) await fake.adoptWaits;
      const list = [...convs.values()];
      return {
        conversations: list.map((conv) => ({ conv, replaysTurn: replays && conv.turnRunning && conv.turn.length ? String(conv.turn[0].turnId) : '' })),
        start() {
          if (fake.onStart) fake.onStart();
          if (!replays) return;
          for (const conv of list) {
            if (!conv.turnRunning) continue;
            const again = conv.turn.slice();
            conv.turn = [];
            for (const ev of again) conv.emit(ev);
          }
        },
      };
    },
    dispose: async () => {},
  };
  return fake;
}

module.exports = async ({ eq, ok, bad, note, tmp, root }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { createJournal } = H('journal.js');
  const { createRing } = H('ring.js');
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const lineOf = (s, e) => `${JSON.stringify({ s, e })}\n`;
  /* Counts the JSON.stringify calls `pick` takes, while `on` says so. */
  const counting = (pick) => {
    const real = JSON.stringify;
    const c = { n: 0, on: true, stop() { JSON.stringify = real; } };
    JSON.stringify = function (v, ...rest) { if (c.on && pick(v)) c.n += 1; return real.call(JSON, v, ...rest); };
    return c;
  };
  const PROBE = 'b31-probe';
  const isProbe = (v) => !!v && typeof v === 'object' && (v.probe === PROBE || (!!v.e && typeof v.e === 'object' && v.e.probe === PROBE));

  /* ── The journal's lines and sizes ── */
  {
    const dir = tmp('adopt-journal');
    const j = createJournal({ dir });
    const evs = [
      { type: 'turnStart', turnId: 't1', probe: PROBE },
      { type: 'userMessage', text: 'héllo ☃ 😀 and a lone \ud800 "quoted" \\ back\nslash', probe: PROBE },
      { type: 'text', delta: 'x'.repeat(5000), probe: PROBE },
      { type: 'toolCall', id: 'c1', name: 'bash', input: { command: 'ls', n: [1, 2.5, -0, 1e21] }, probe: PROBE },
      { type: 'turnEnd', turnId: 't1', reason: 'endTurn', probe: PROBE },
      { type: 'turnStart', turnId: 't2', probe: PROBE },
      { type: 'permission', requestId: 'p1', request: { kind: 'command', tool: 'bash' }, probe: PROBE },
    ];
    const w = j.start('claude:j1', { engine: 'claude', id: 'j1', cwd: dir, epoch: 'e1', base: [{ type: 'userMessage', text: 'before' }] });
    evs.forEach((ev, i) => w.append(i + 1, ev, i % 2 ? JSON.stringify(ev) : undefined));
    w.close();
    const folder = j.folderOf('claude:j1');
    const logFile = path.join(folder, 'events-e1.jsonl');
    const written = fs.readFileSync(logFile, 'utf8');
    eq(written, evs.map((ev, i) => lineOf(i + 1, ev)).join(''), 'a log line is the same whether the event comes serialized already or not');
    const loaded = j.load(path.basename(folder));
    eq(loaded.events.map((x) => x.size), evs.map((ev) => JSON.stringify(ev).length), 'each event read back comes with the length of its JSON, read off its line');
    eq(loaded.events.map((x) => x.ev), JSON.parse(JSON.stringify(evs)), 'and is the event that was written');
    /* A line in another form than append() writes: its size is not known, and the line is written anew when kept. */
    const odd = '{"e": {"type":"text","delta":"spaced"}, "s": 8}\n';
    fs.appendFileSync(logFile, odd);
    eq(j.load(path.basename(folder)).events.map((x) => x.size === undefined), [false, false, false, false, false, false, false, true], 'a line in another form gives no size');
    /* Cut before turn t2, which the engine tells again: the lines before it stay byte for byte, none serialized. */
    fs.writeFileSync(logFile, written);
    fs.appendFileSync(logFile, odd.replace('"s": 8', '"s": 0'));
    const c = counting((v) => !!v && typeof v === 'object' && Object.keys(v).join() === 's,e');
    let cut;
    try { cut = j.load(path.basename(folder), { cutAt: 't2', epoch: 'e2' }); } finally { c.stop(); }
    const kept = fs.readFileSync(path.join(folder, 'events-e2.jsonl'), 'utf8');
    eq([cut && cut.meta.epoch, cut && cut.events.length, kept === evs.slice(0, 5).map((ev, i) => lineOf(i + 1, ev)).join('')], ['e2', 5, true],
      'a log cut before the turn told again keeps the lines before it as they were');
    eq(c.n, 0, 'and serializes none of them again');
    /* The same cut where a kept line is in another form: that line is written anew, as append() writes it. */
    const j2 = createJournal({ dir: tmp('adopt-journal-odd') });
    const w2 = j2.start('claude:j2', { engine: 'claude', id: 'j2', cwd: dir, epoch: 'f1', base: [] });
    w2.close();
    const f2 = j2.folderOf('claude:j2');
    fs.writeFileSync(path.join(f2, 'events-f1.jsonl'), `${lineOf(1, evs[0])}{"s":2, "e":{"type":"text","delta":"spaced"}}\n${lineOf(3, evs[4])}${lineOf(4, evs[5])}${lineOf(5, evs[6])}`);
    j2.load(path.basename(f2), { cutAt: 't2', epoch: 'f2' });
    eq(fs.readFileSync(path.join(f2, 'events-f2.jsonl'), 'utf8'), `${lineOf(1, evs[0])}${lineOf(2, { type: 'text', delta: 'spaced' })}${lineOf(3, evs[4])}`,
      'a kept line in another form is written anew as append() writes it, the others as they were');
  }

  /* ── A ring given the sizes ── */
  {
    const ring = createRing({ maxBytes: 1000 });
    ring.push({ type: 'userMessage', text: 'a' }, 70);
    ring.push({ type: 'userMessage', text: 'b' });
    eq([ring.bytes, ring.length], [70 + JSON.stringify({ type: 'userMessage', text: 'b' }).length, 2], 'a ring counts an event as the size given with it, and works it out when none is');
    /* With every size given as the event's JSON length, the ring is the one that works them out: the same entries fold. */
    const events = [];
    for (let i = 0; i < 40; i++) {
      events.push({ type: 'turnStart', turnId: `t${i}` });
      for (let k = 0; k < 3; k++) events.push({ type: 'text', delta: `${i}-${k} `.repeat(i % 7), replyId: `m${i}` });
      events.push({ type: 'toolCall', id: `c${i}`, name: 'bash', input: { command: 'x'.repeat(i * 3) } });
      events.push({ type: 'turnEnd', turnId: `t${i}`, reason: 'endTurn' });
    }
    const a = createRing({ maxBytes: 900, base: [{ type: 'userMessage', text: 'old' }] });
    const b = createRing({ maxBytes: 900, base: [{ type: 'userMessage', text: 'old' }] });
    for (const ev of events) { a.push(ev); b.push(ev, JSON.stringify(ev).length); }
    const since = (r) => Array.from({ length: r.seq + 1 }, (_, k) => r.since(k));
    eq([b.seq, b.bytes, b.length, b.all(), since(b)], [a.seq, a.bytes, a.length, a.all(), since(a)], 'a ring given each event\'s JSON length is the ring that works the lengths out, read whole or from any number on');
  }

  /* ── Two hosts, two engines ── */
  const base = tmp('adopt-state');
  const d = dirs(base);
  const fakes = { opencode: adoptable('opencode'), claude: adoptable('claude', { replays: true }) };
  const logs = [];
  const makeHost = () => createHost({ d, version: 't', log: (l) => logs.push(l), idleConversationMs: 600000, idleHostMs: 600000, ringBytes: 3000,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] }, claude: { channels: () => [] } }, loadEngine: (id) => ({ createEngine: () => fakes[id].engine }) }) });
  const ask = (method, params) => remote.askHost(method, { d, params });
  let hostA = makeHost();
  let hostB = null;
  try {
    eq(await hostA.listen(), { listening: true }, 'the first host listens');
    await ask('configure', { engines: {} });
    const cwd = tmp('adopt-cwd');
    const made = [];
    for (const engine of ['opencode', 'opencode', 'claude', 'claude']) made.push(await ask('createSession', { cwd, opts: { engine } }));
    const convOf = (r) => fakes[r.engine].convs.get(r.id);
    /* Each conversation's events: turns with runs of deltas, a large call, background work; the last turn of the second
       of each engine waits for a permission. */
    let t = 0;
    made.forEach((r, i) => {
      const c = convOf(r);
      const ev = (o) => c.emit({ ...o, probe: PROBE, at: 1000 + (++t) });
      ev({ type: 'title', title: `conversation ${i}` });
      for (let turn = 0; turn < 6; turn++) {
        const turnId = `${r.id}-t${turn}`;
        ev({ type: 'turnStart', turnId });
        ev({ type: 'userMessage', text: `message ${turn} of ${i} ${'é'.repeat(turn * 20)}` });
        for (let k = 0; k < 5; k++) ev({ type: 'reasoning', delta: `think ${k} `, replyId: `${turnId}-r` });
        for (let k = 0; k < 8; k++) ev({ type: 'text', delta: `word${k} `.repeat(turn + 1), replyId: `${turnId}-r` });
        ev({ type: 'toolCall', id: `${turnId}-c`, name: 'bash', input: { command: 'y'.repeat(300 * turn) } });
        ev({ type: 'toolResult', id: `${turnId}-c`, content: 'done', isError: false });
        if (turn === 2) ev({ type: 'background', id: `${turnId}-bg`, kind: 'shell', title: 'npm test', status: 'running' });
        if (turn === 5 && i % 2) { ev({ type: 'permission', requestId: `${turnId}-p`, request: { kind: 'command', tool: 'bash', summary: 'ls' } }); continue; }
        ev({ type: 'turnEnd', turnId, reason: 'endTurn' });
      }
    });
    /* A live event is serialized once, for the ring's count and the journal's line. */
    let serialized = 0;
    convOf(made[0]).emit({ type: 'note', probe: PROBE, at: 1, payload: { toJSON() { serialized += 1; return { v: 1 }; } } });
    eq(serialized, 1, 'the host serializes an event once, for its ring and its journal');
    /* What a window reads of each conversation, whole and from every number on, and the host's list. */
    const readAll = async (r, epochOf = null) => {
      const whole = await ask('attach', { key: r.key, since: 0 });
      const from = [];
      for (let k = 0; k <= whole.seq; k++) from.push(await ask('attach', { key: r.key, since: k, epoch: epochOf ? epochOf(whole) : whole.epoch }));
      return { whole, from };
    };
    const rowsOf = async () => (await ask('conversations')).map(({ attached, ...rest }) => rest).sort((x, y) => x.key.localeCompare(y.key));
    const ringOf = (h, key) => { const rec = h.records.get(key); return rec ? { seq: rec.ring.seq, bytes: rec.ring.bytes, length: rec.ring.length } : null; };
    const before = [];
    for (const r of made) before.push({ ...(await readAll(r)), ring: ringOf(hostA, r.key) });
    const rowsBefore = await rowsOf();
    eq(before.map((b) => b.ring.length < b.whole.events.length), [true, true, true, true], 'each ring has moved older events into its history, so that reading from a number before them gives everything');

    await hostA.close({ handoff: true });
    eq([fakes.opencode.suspended, fakes.claude.suspended], [1, 1], 'handing over, both engines leave their conversations running');
    const filesOf = () => {
      const out = {};
      for (const f of fs.readdirSync(d.conversations).sort()) for (const n of fs.readdirSync(path.join(d.conversations, f)).sort()) {
        /* The epoch, in a file's name, meta.json and pending.json, is a new one where the turn was told again; the host
           meta.json names is checked by stampsOf(). */
        const text = fs.readFileSync(path.join(d.conversations, f, n), 'utf8');
        out[`${f}/${n.replace(/-[^-]+\.jsonl$/, '-<epoch>.jsonl')}`] = n === 'meta.json' ? (({ epoch, at, writer, handedOver, ...m }) => m)(JSON.parse(text))
          : n === 'pending.json' ? (({ epoch, ...m }) => m)(JSON.parse(text)) : text;
      }
      return out;
    };
    /* The host each journal's meta.json names, and whether that host handed it over. */
    const stampsOf = () => fs.readdirSync(d.conversations).sort().map((f) => {
      const m = JSON.parse(fs.readFileSync(path.join(d.conversations, f, 'meta.json'), 'utf8'));
      return [(m.writer && m.writer.instance) || '', m.handedOver === true];
    });
    const filesBefore = filesOf();
    eq(stampsOf(), made.map(() => [hostA.instanceId, true]), 'each journal the first host leaves names it, handed over');

    /* The next host: OpenCode's adopt() answers only once Claude Code's engine started on its conversations (or after a
       while), so that a host that takes the engines one after another shows it. The while only ends a host that never
       starts Claude Code's engine; one that does starts it well before. */
    let release = () => {};
    fakes.opencode.adoptWaits = new Promise((r) => { release = r; });
    const fallback = setTimeout(() => release(), 30000);
    let claudeFirst = null;
    const probes = counting(isProbe);
    fakes.claude.onStart = () => {
      claudeFirst = { opencodeAnswered: fakes.opencode.adoptCalls > 0 && !released, claudeRecords: made.filter((r) => r.engine === 'claude' && hostB.records.has(r.key)).length };
      /* The events the engine tells again are new events of this host's, serialized as they come. */
      probes.on = false;
      setImmediate(() => { probes.on = true; release(); });
    };
    let released = false;
    fakes.opencode.adoptWaits.then(() => { released = true; });
    hostB = makeHost();
    try {
      eq(await hostB.listen(), { listening: true }, 'the next host listens');
      await ask('configure', { engines: {} });
      await hostB.leftStopped;
    } finally { probes.stop(); clearTimeout(fallback); }
    eq(claudeFirst, { opencodeAnswered: true, claudeRecords: 2 },
      'the next host has Claude Code take its conversations on while OpenCode\'s adopt() has not answered: one engine does not wait for another');
    eq(probes.n, 0, 'the next host serializes none of the events it reads back from the journals');
    const after = [];
    for (const r of made) after.push({ ...(await readAll(r)), ring: ringOf(hostB, r.key) });
    const replayed = (i) => i % 2 === 1 && made[i].engine === 'claude';
    /* A window gets the same answers; for the conversation whose turn the engine told again, under the next epoch. */
    const strip = (x, i) => (replayed(i) ? JSON.parse(JSON.stringify(x, (k, v) => (k === 'epoch' ? '' : v))) : x);
    made.forEach((r, i) => {
      eq(strip(after[i].whole, i), strip(before[i].whole, i), `${r.engine} conversation ${i}${replayed(i) ? ', its turn told again,' : ''}: a window reading it whole gets what it got from the first host`);
      eq(strip(after[i].from, i), strip(before[i].from, i), `${r.engine} conversation ${i}: and reading from each number on`);
      eq(after[i].ring, before[i].ring, `${r.engine} conversation ${i}: its ring holds as much as it did`);
    });
    eq([after[3].whole.epoch !== before[3].whole.epoch, after[1].whole.epoch === before[1].whole.epoch], [true, true], 'only the conversation whose turn was told again goes on under a new epoch');
    eq(await rowsOf(), rowsBefore, 'the next host lists the conversations as the first did');
    /* The files that differ, each with its first line that does. */
    const filesAfter = filesOf();
    const differ = [...new Set([...Object.keys(filesBefore), ...Object.keys(filesAfter)])].sort().filter((k) => JSON.stringify(filesBefore[k]) !== JSON.stringify(filesAfter[k])).map((k) => {
      const a = String(typeof filesBefore[k] === 'string' ? filesBefore[k] : JSON.stringify(filesBefore[k])).split('\n');
      const b = String(typeof filesAfter[k] === 'string' ? filesAfter[k] : JSON.stringify(filesAfter[k])).split('\n');
      const i = a.findIndex((l, n) => l !== b[n]);
      return `${k} line ${i}: ${String(a[i]).slice(0, 160)} / ${String(b[i]).slice(0, 160)} (${a.length} / ${b.length} lines)`;
    });
    eq(differ, [], 'the journals are as the first host left them, the one cut and told again too');
    eq(stampsOf(), made.map(() => [hostB.instanceId, false]), 'each journal the next host took on names it, and is not handed over');
  } catch (e) {
    bad(`taking on what an earlier host left: ${(e && e.stack) || e}; host log: ${logs.slice(-12).join(' | ').slice(0, 2000)}`);
  } finally {
    if (hostB) await hostB.close({});
    else if (hostA) await hostA.close({});
  }
  ok('the hosts stopped');
  void note;
};
