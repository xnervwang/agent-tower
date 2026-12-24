// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host's event ring (src/agent-host/ring.js) over a conversation's journal (src/agent-host/journal.js):
 * once the ring holds more than its limit, the events before its newest ones are kept in the journal only, and read
 * back from there when the whole conversation is asked for. Its memory stays at the limit however long the
 * conversation grows; all() gives what a ring that kept everything gives, event for event, the history the
 * conversation opened with first and each run of deltas joined; since() answers from the events it still holds. The
 * host's own rings work so (host.js): a window attaching gets the whole conversation from one, or the events after the
 * number it saw.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

/* `turns` turns of about 5 KB each, as a Claude Code conversation's turns are: runs of reasoning and text deltas, a
   call and its result; 17 events a turn. */
function eventsOf(turns, from = 0) {
  const out = [];
  for (let i = from; i < from + turns; i++) {
    out.push({ type: 'turnStart', turnId: `t${i}`, at: i });
    out.push({ type: 'userMessage', text: `message ${i}`, at: i });
    for (let k = 0; k < 4; k++) out.push({ type: 'reasoning', delta: `think ${k} `.repeat(20), at: i, replyId: `m${i}` });
    for (let k = 0; k < 8; k++) out.push({ type: 'text', delta: `word ${k} `.repeat(40), at: i, replyId: `m${i}` });
    out.push({ type: 'toolCall', id: `c${i}`, name: 'Bash', input: { command: `ls ${'x'.repeat(200)}` }, at: i });
    out.push({ type: 'toolResult', id: `c${i}`, content: `file ${i}\n`.repeat(200), isError: false, at: i });
    out.push({ type: 'turnEnd', turnId: `t${i}`, reason: 'endTurn', at: i });
  }
  return out;
}

/* Run in a process of its own with --expose-gc: a ring at the default limit over a journal takes `turns` turns, as
   the host's onEvent() gives them, and prints how much the heap grew and what the ring holds. */
function measure(root, dir, turns) {
  const { createRing } = require(path.join(root, 'src', 'agent-host', 'ring.js'));
  const { createJournal } = require(path.join(root, 'src', 'agent-host', 'journal.js'));
  const journal = createJournal({ dir, log: () => {} });
  const base = eventsOf(20, -20);
  const w = journal.start('claude:long', { engine: 'claude', id: 'long', cwd: dir, epoch: 'e1', base });
  const ring = createRing({ base, baseBytes: w.baseBytes, older: typeof w.earlier === 'function' ? (from, upTo) => w.earlier(from, upTo) : null });
  global.gc();
  const before = process.memoryUsage().heapUsed;
  for (let t = 0; t < turns; t++) {
    for (const ev of eventsOf(1, t)) {
      const json = JSON.stringify(ev);
      w.append(ring.push(ev, json.length), ev, json);
    }
  }
  global.gc();
  const grew = process.memoryUsage().heapUsed - before;
  process.stdout.write(JSON.stringify({ grew, seq: ring.seq, held: ring.held, logBytes: w.bytes }));
  w.close();
}

module.exports = async ({ eq, ok, bad, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { createRing, MAX_BYTES } = H('ring.js');
  const { createJournal } = H('journal.js');

  /* ── Memory: a conversation of more than 20 MB of events does not grow the heap past the ring's limit ── */
  {
    const dir = tmp('ring-journal-heap');
    const turns = 4000;
    const script = `const path = require('path');\n${eventsOf.toString()}\n(${measure.toString()})(${JSON.stringify(root)}, ${JSON.stringify(dir)}, ${turns});`;
    const r = cp.spawnSync(process.execPath, ['--expose-gc', '-e', script], { encoding: 'utf8', timeout: 120000 });
    let got = null;
    try { got = JSON.parse(r.stdout); } catch (_) { got = null; }
    if (!got) bad(`measuring the heap: exit ${r.status} ${r.signal || ''} ${String(r.stderr || '').slice(-800)}`);
    else {
      eq([got.seq, got.logBytes > 20 * 1024 * 1024], [turns * 17, true], 'the conversation logged more than 20 MB of events');
      eq(got.held <= MAX_BYTES, true, `the ring holds no more than its limit of ${MAX_BYTES} bytes in memory (it holds ${got.held})`);
      /* Room for the heap's own slack; a ring that kept every event would hold all of them, over 20 MB of JSON. */
      eq(got.grew < 8 * 1024 * 1024, true, `the heap grew by less than 8 MB over ${turns} turns (it grew by ${Math.round(got.grew / 1024)} KB)`);
    }
  }

  /* ── What the ring gives: what a ring that keeps everything in memory gives ── */
  {
    const dir = tmp('ring-journal-same');
    const journal = createJournal({ dir, log: () => {} });
    const base = eventsOf(3, -3);
    const w = journal.start('claude:same', { engine: 'claude', id: 'same', cwd: dir, epoch: 'e1', base });
    const small = createRing({ maxBytes: 20000, base, baseBytes: w.baseBytes, older: (from, upTo) => w.earlier(from, upTo) });
    const whole = createRing({ maxBytes: Number.MAX_SAFE_INTEGER, base });
    const events = eventsOf(40);
    for (const ev of events) { const json = JSON.stringify(ev); w.append(small.push(ev, json.length), ev, json); whole.push(ev, json.length); }
    eq([small.seq, small.length < whole.length, small.held <= 20000], [whole.seq, true, true], 'the small ring numbers every event and holds only its newest');
    eq(small.all(), whole.all(), 'all() reads the earlier events back from the journal: the history first, then each event or run of deltas as a ring that keeps everything gives it');
    const lost = [];
    for (let n = 0; n <= whole.seq; n++) {
      const a = small.since(n);
      if (a !== null && JSON.stringify(a) !== JSON.stringify(whole.since(n))) lost.push(n);
    }
    eq(lost, [], 'since() gives what the whole ring gives from every number it still holds');
    eq([small.since(0), small.since(small.seq - 1).length], [null, 1], 'and null from a number before them, so that the reader reads everything again');
    eq([small.has('toolResult'), small.has('userMessage'), small.has('queue')], [true, true, false], 'has() tells the types of the whole conversation, those of events only in the journal too');
    /* The log trimmed into the history file (journal.js trim()) reads back the same. */
    const w2 = createJournal({ dir: tmp('ring-journal-trim'), log: () => {}, maxBytes: 60000 }).start('claude:trim', { engine: 'claude', id: 'trim', cwd: dir, epoch: 'e2', base });
    const trimmed = createRing({ maxBytes: 20000, base, baseBytes: w2.baseBytes, older: (from, upTo) => w2.earlier(from, upTo) });
    for (const ev of events) { const json = JSON.stringify(ev); w2.append(trimmed.push(ev, json.length), ev, json); }
    eq(trimmed.all(), whole.all(), 'and so it does when the journal has moved older turns into its history file');
    /* A log that lost a line gives the events the ring holds, rather than a history with a hole in it. */
    const f = path.join(journal.folderOf('claude:same'), 'events-e1.jsonl');
    const lines = fs.readFileSync(f, 'utf8').split('\n');
    fs.writeFileSync(f, [...lines.slice(0, 5), ...lines.slice(6)].join('\n'));
    eq(small.all(), whole.all().slice(-small.length), 'a journal missing an event gives the events the ring holds');
    w.close();
    w2.close();
  }

  /* ── A ring whose history fits keeps it in memory ── */
  {
    const dir = tmp('ring-journal-fits');
    const w = createJournal({ dir, log: () => {} }).start('claude:fits', { engine: 'claude', id: 'fits', cwd: dir, epoch: 'e1', base: [] });
    let read = 0;
    const r = createRing({ maxBytes: 200000, base: [{ type: 'userMessage', text: 'old' }], older: (from, upTo) => { read += 1; return w.earlier(from, upTo); } });
    for (const ev of eventsOf(5)) r.push(ev);
    eq([r.all()[0], read], [{ type: 'userMessage', text: 'old' }, 0], 'a conversation within the limit is given from memory, the journal not read');
    w.close();
  }

  /* ── The host: a long conversation read by windows ── */
  {
    const { dirs } = H('dirs.js');
    const { createHost } = H('host.js');
    const remote = H('remote.js');
    const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
    const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
    const base = tmp('ring-journal-host');
    const d = dirs(base);
    const fake = createFakeEngine();
    const host = createHost({ d, version: 't', log: () => {}, idleConversationMs: 600000, idleHostMs: 600000, ringBytes: 6000,
      makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }) });
    await host.listen();
    const w = remote.createBackend({ dirs: d, version: 't', build: '', reconnectMs: 100, connectMs: 5000, start: () => {},
      engines: { opencode: { channels: () => [], storageDir: base } } });
    const ask = (method, params) => remote.askHost(method, { d, params });
    try {
      const c = await w.createSession(base, {});
      await c.history();
      const turn = (i) => eventsOf(1, i).filter((e) => e.type !== 'turnStart' && e.type !== 'turnEnd').map((e) => (e.content ? { ...e, content: e.content.slice(0, 400) } : e));
      for (let i = 0; i < 30; i++) await c.send(`emit ${JSON.stringify(turn(i))}`);
      const key = `opencode:${c.id}`;
      const rec = host.records.get(key);
      const engineEvents = fake.records.get(c.id).events;
      eq([rec.ring.held <= 6000, rec.ring.length < engineEvents.length], [true, true], 'the host\'s ring holds only its newest events');
      /* The engine's events with each run of deltas joined, as a ring gives them. */
      const joined = createRing({ maxBytes: Number.MAX_SAFE_INTEGER });
      for (const ev of engineEvents) joined.push(ev);
      const whole = await ask('attach', { key, since: 0 });
      eq([whole.full, whole.seq, whole.events], [true, joined.seq, joined.all()], 'a window attaching gets every event, those only in the journal too');
      const tail = await ask('attach', { key, since: whole.seq - 3, epoch: whole.epoch });
      eq([tail.full, tail.events], [false, joined.since(whole.seq - 3)], 'and one that saw all but the last few gets those from the ring');
      ok('the host read the long conversation back');
      c.dispose();
      await wait(50);
    } finally {
      await w.dispose();
      await host.close();
    }
  }

  /* ── The host: whether a queue event came is the ring's to tell ── */
  {
    /* queueOf() only asks whether a conversation's queue event has come, as a newer host takes conversations over; it
       asks the ring's types (has()), so that a conversation over the ring's limit is not read back from its journal. */
    const src = fs.readFileSync(path.join(root, 'src', 'agent-host', 'host.js'), 'utf8');
    const at = src.indexOf('async function queueOf(');
    const body = at < 0 ? '' : src.slice(at, src.indexOf('\n  }\n', at));
    eq([at >= 0, /\.ring\.all\(/.test(body), /\.ring\.has\(\s*'queue'\s*\)/.test(body)], [true, false, true],
      'the host asks its ring whether a queue event came, without reading the conversation back');
  }
};
