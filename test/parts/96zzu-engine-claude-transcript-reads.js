// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the Claude engine reads a long transcript as a conversation is opened: the first screen of history, what follows
 * the last compaction, from the transcript's end (history.js historyOf), the turns before its earlierHistory event when
 * the page asks for them, and
 * the files the conversation changed (session-changes.js) from the whole transcript, a piece of at most PIECE bytes at a
 * time and from where the count before stopped. What the page is given for the history is pinned: the same events,
 * earlierHistory place and earlier turns whatever the other reads at the same time. Against a made-up transcript of
 * some tens of MB with made-up ids.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PIECE = 4 << 20;
const SID = '5e55c0de-0000-4000-8000-0000000000aa';
const BASE = Date.parse('2026-11-02T08:00:00.000Z');
const TURNS = 600;
const FILES = 30;
/* The turn whose Write carries content longer than a piece. */
const LONG_AT = 45;
/* The turn after which the conversation was compacted; the turns after it are the first screen. */
const COMPACTED_AT = TURNS - 20;
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const iso = (ms) => new Date(ms).toISOString();

/* Counts what is read of file `target` through every read the engine uses, until stop(): { bytes, biggest, calls },
   `biggest` the largest single read. */
async function watchReads(target) {
  const want = path.resolve(target);
  const is = (p) => typeof p === 'string' && path.resolve(p) === want;
  const fds = new Set();
  const got = { bytes: 0, biggest: 0, calls: 0 };
  const add = (n) => { got.bytes += n; got.calls += 1; got.biggest = Math.max(got.biggest, n); };
  const h = await fs.promises.open(__filename, 'r');
  const proto = Object.getPrototypeOf(h);
  await h.close();
  const was = { openSync: fs.openSync, closeSync: fs.closeSync, readSync: fs.readSync, read: fs.read, readFileSync: fs.readFileSync,
    readFile: fs.promises.readFile, open: fs.promises.open, fhRead: proto.read };
  fs.openSync = function (p, ...a) { const fd = was.openSync.call(this, p, ...a); if (is(p)) fds.add(fd); return fd; };
  fs.closeSync = function (fd) { fds.delete(fd); return was.closeSync.call(this, fd); };
  fs.readSync = function (fd, ...a) { const n = was.readSync.call(this, fd, ...a); if (fds.has(fd)) add(n); return n; };
  fs.read = function (fd, ...a) {
    const cb = a[a.length - 1];
    if (fds.has(fd) && typeof cb === 'function') a[a.length - 1] = (e, n, b) => { if (!e) add(n); cb(e, n, b); };
    return was.read.call(this, fd, ...a);
  };
  fs.readFileSync = function (p, ...a) { const r = was.readFileSync.call(this, p, ...a); if (is(p)) add(Buffer.byteLength(r)); return r; };
  fs.promises.readFile = async function (p, ...a) { const r = await was.readFile.call(this, p, ...a); if (is(p)) add(Buffer.byteLength(r)); return r; };
  fs.promises.open = async function (p, ...a) { const fh = await was.open.call(this, p, ...a); if (is(p)) fh.__watched = true; return fh; };
  proto.read = async function (...a) { const r = await was.fhRead.apply(this, a); if (this.__watched) add(r.bytesRead); return r; };
  return {
    peek: () => ({ ...got }),
    stop() {
      Object.assign(fs, { openSync: was.openSync, closeSync: was.closeSync, readSync: was.readSync, read: was.read, readFileSync: was.readFileSync });
      fs.promises.readFile = was.readFile; fs.promises.open = was.open; proto.read = was.fhRead;
      return { ...got };
    },
  };
}

/* Text of about `n` bytes for turn `i`, with characters of three bytes in UTF-8 among it, so that pieces end inside one. */
const filler = (i, n) => {
  const unit = `turn ${i} 回合的文字 lorem ipsum dolor `;
  return unit.repeat(Math.ceil(n / Buffer.byteLength(unit))).slice(0, n);
};

/* The transcript's lines: a typed message each turn, an Edit of one of FILES files (the first of each file's records
   holds the text before), its result, a reply, a cost-state record every ten turns, and a rename near the end. The
   files are named relative to the folder the conversation works in, and no record names that folder, so that the
   transcript's bytes are the same wherever the check runs. */
function transcriptLines() {
  const out = [];
  const rec = (r) => out.push(JSON.stringify({ ...r, sessionId: SID }));
  let n = 0, parent = null;
  for (let i = 0; i < TURNS; i++) {
    const t = BASE + i * 60000;
    const k = i % FILES;
    const file = i === LONG_AT ? 'long.txt' : `f${k}.txt`;
    const ask = uuid(++n);
    rec({ type: 'user', message: { role: 'user', content: `Question ${i}` }, uuid: ask, parentUuid: parent, timestamp: iso(t) });
    const call = uuid(++n), tool = `toolu_${String(i).padStart(6, '0')}`;
    const input = i === LONG_AT ? { file_path: file, content: 'x' } : { file_path: file, old_string: 'a', new_string: 'b' };
    rec({ type: 'assistant', message: { id: `msg_${i}_a`, model: 'claude-fake-1', role: 'assistant', type: 'message', content: [{ type: 'tool_use', id: tool, name: i === LONG_AT ? 'Write' : 'Edit', input }],
      stop_reason: 'tool_use', usage: { input_tokens: 10, output_tokens: 5 } }, uuid: call, parentUuid: ask, timestamp: iso(t + 1000) });
    const res = uuid(++n);
    const result = i === LONG_AT
      ? { type: 'update', filePath: file, content: filler(i, PIECE + (1 << 20)), originalFile: 'long before\n', structuredPatch: [] }
      : { filePath: file, oldString: 'a', newString: 'b', originalFile: i < FILES ? `before ${k} 一二三\n` : `later ${i}\n`, structuredPatch: [] };
    rec({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: tool, content: 'ok' }] }, toolUseResult: result, uuid: res, parentUuid: call, timestamp: iso(t + 2000) });
    const reply = uuid(++n);
    rec({ type: 'assistant', message: { id: `msg_${i}_b`, model: 'claude-fake-1', role: 'assistant', type: 'message', content: [{ type: 'text', text: filler(i, 40000 + (i % 7) * 1000) }],
      stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 5 } }, uuid: reply, parentUuid: res, timestamp: iso(t + 3000) });
    parent = reply;
    if (i === COMPACTED_AT) {
      const boundary = uuid(++n);
      rec({ type: 'system', subtype: 'compact_boundary', content: 'Conversation compacted', parentUuid: null, logicalParentUuid: parent, uuid: boundary, timestamp: iso(t + 4000),
        compactMetadata: { trigger: 'auto', preTokens: 150000 } });
      parent = uuid(++n);
      rec({ type: 'user', isCompactSummary: true, message: { role: 'user', content: `Summary of turns 0 to ${i}` }, uuid: parent, parentUuid: boundary, timestamp: iso(t + 5000) });
    }
    if (i % 10 === 9) out.push(JSON.stringify({ type: 'cost-state', totalCostUSD: (i + 1) / 100, modelUsage: { 'claude-fake-1': { inputTokens: 20 * (i + 1), outputTokens: 10 * (i + 1), costUSD: (i + 1) / 100 } } }));
    if (i === TURNS - 5) out.push(JSON.stringify({ type: 'custom-title', customTitle: 'A long one', sessionId: SID }));
  }
  return { lines: out, next: n };
}

/* The rows of a summary by file name: [state, added, removed]. */
const rowsOf = (s) => Object.fromEntries(s.files.map((f) => [path.basename(f.path), [f.state, f.added, f.removed]]));
/* A digest of what the page is given, with the folders of this run left out. */
const digestOf = (events, ...dirs) => {
  let json = JSON.stringify(events);
  for (const d of dirs) json = json.split(JSON.stringify(d).slice(1, -1)).join('<dir>');
  return crypto.createHash('sha256').update(json).digest('hex').slice(0, 16);
};

module.exports = async ({ eq, tmp, root, wait }) => {
  const E = path.join(root, 'src', 'engines', 'claude');
  const S = require(path.join(E, 'session-changes.js'));
  const H = require(path.join(E, 'history.js'));
  const sessions = require(path.join(E, 'sessions.js'));
  const { createEngine } = require(path.join(E, 'index.js'));

  const cwd = tmp('reads-cwd');
  const home = tmp('reads-home');
  const proj = path.join(home, 'projects', sessions.projectName(cwd));
  fs.mkdirSync(proj, { recursive: true });
  const transcript = path.join(proj, `${SID}.jsonl`);
  const { lines, next } = transcriptLines();
  fs.writeFileSync(transcript, lines.join('\n') + '\n');
  const size = fs.statSync(transcript).size;
  for (let k = 0; k < FILES; k++) fs.writeFileSync(path.join(cwd, `f${k}.txt`), `before ${k} 一二三\nafter\n`);
  fs.writeFileSync(path.join(cwd, 'long.txt'), 'long now\n');
  const want = Object.fromEntries([...Array.from({ length: FILES }, (_, k) => [`f${k}.txt`, ['modified', 1, 0]]), ['long.txt', ['modified', 1, 1]]]
    .sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)));

  {
    const sc = S.createSessionChanges({ sessionId: () => SID, transcript: () => transcript, configDir: () => home, cwd });
    sc.dispose();
    let w = await watchReads(transcript);
    const s = await sc.count();
    let r = w.stop();
    eq([size > 6 * PIECE, rowsOf(s)], [true, want],
      'the files a conversation changed are found through the whole of a transcript many pieces long, records across two pieces and one longer than a piece among them');
    eq([r.bytes, r.biggest <= PIECE], [size, true], 'the transcript is read through once, a piece at a time, not into one buffer of its size');
    const t = await sc.text(path.join(cwd, 'f0.txt'));
    eq([t.state, t.before], ['modified', 'before 0 一二三\n'], 'a record\'s text comes out whole, its characters of several bytes too');
    w = await watchReads(transcript);
    await sc.count();
    eq(w.stop().bytes, 0, 'counting again reads nothing while the transcript has not grown');
    /* Another change, and the first part of a record still being written. */
    const added = JSON.stringify({ type: 'user', sessionId: SID, cwd, uuid: uuid(next + 1), timestamp: iso(BASE + TURNS * 60000), message: { role: 'user', content: [] },
      toolUseResult: { type: 'create', filePath: path.join(cwd, 'added.txt'), content: 'new\n', originalFile: null } }) + '\n';
    const tail = JSON.stringify({ type: 'user', sessionId: SID, cwd, uuid: uuid(next + 2), timestamp: iso(BASE + TURNS * 60000 + 1000), message: { role: 'user', content: [] },
      toolUseResult: { type: 'create', filePath: path.join(cwd, 'tail.txt'), content: 'tail 一\n', originalFile: null } });
    const cut = Buffer.from(tail).length - 9;
    fs.writeFileSync(path.join(cwd, 'added.txt'), 'new\n');
    fs.writeFileSync(path.join(cwd, 'tail.txt'), 'tail 一\n');
    fs.appendFileSync(transcript, Buffer.concat([Buffer.from(added), Buffer.from(tail).subarray(0, cut)]));
    w = await watchReads(transcript);
    const more = rowsOf(await sc.count());
    r = w.stop();
    eq([r.bytes, more['added.txt'], more['tail.txt']], [Buffer.byteLength(added) + cut, ['created', 1, 0], undefined],
      'a count reads only what was added since the one before; a record not yet written whole waits');
    fs.appendFileSync(transcript, Buffer.concat([Buffer.from(tail).subarray(cut), Buffer.from('\n')]));
    eq(rowsOf(await sc.count())['tail.txt'], ['created', 1, 0], 'and is taken once the rest of its line is there');
    fs.truncateSync(transcript, size);
  }
  {
    /* A count and a file's two sides asked for at once read the transcript once between them. */
    const sc = S.createSessionChanges({ sessionId: () => SID, transcript: () => transcript, configDir: () => home, cwd });
    sc.dispose();
    const w = await watchReads(transcript);
    const [s, t] = await Promise.all([sc.count(), sc.text(path.join(cwd, 'f1.txt'))]);
    const r = w.stop();
    eq([r.bytes, Object.keys(rowsOf(s)).length, t && t.before], [size, FILES + 1, 'before 1 一二三\n'], 'a count and a file\'s sides asked for together read the transcript through once');
  }
  {
    /* The first screen of history reads the transcript's end only. */
    const w = await watchReads(transcript);
    const ev = await H.historyOf(transcript);
    const r = w.stop();
    const e = ev.find((x) => x.type === 'earlierHistory');
    eq([ev.filter((x) => x.type === 'turnStart').length, !!e, r.bytes <= 2 * PIECE, r.biggest <= PIECE], [TURNS - 1 - COMPACTED_AT, true, true, true],
      'the first screen of a long transcript is the turns after its last compaction, read from its end');
  }
  {
    /* Opening the conversation as a page does: the history it is given, while the engine's other reads of the
       transcript at open (the files it changed, the prompt cache, the `claude --bg` sessions it launched) go on beside
       it. Of those, the last reads a fixed part of the transcript's end at once (background.js LAUNCH_BYTES). */
    const engine = createEngine({ env: { ...process.env, CLAUDE_CONFIG_DIR: home }, storageDir: tmp('reads-store'),
      channels: () => [{ name: 'Fake', program: process.execPath, args: ['-e', 'process.exit(1)'], env: {} }], log: () => {} });
    const w = await watchReads(transcript);
    const d = await engine.session(SID, { cwd });
    const heard = [];
    d.on((ev) => { if (ev.type === 'sessionChanges') heard.push(ev); });
    const first = await d.history();
    for (let i = 0; i < 100 && !heard.length; i++) await wait(50);
    const e = first.find((x) => x.type === 'earlierHistory');
    const earlier = e ? await d.history({ before: e.before }) : [];
    const e2 = earlier.find((x) => x.type === 'earlierHistory');
    const r = w.stop();
    eq([r.biggest <= 2 * PIECE, heard.length ? heard[heard.length - 1].files.length : -1], [true, FILES + 1],
      'opening a conversation reads its transcript a part at a time, none of them its size, the files it changed counted from the whole of it');
    eq([first.length, e && e.before, digestOf(first, cwd, home), earlier.length, e2 && e2.before, digestOf(earlier, cwd, home)], PINNED,
      'the page is given the same first screen, earlierHistory place and earlier turns as before');
    await engine.dispose();
  }
};
/* [first screen's events, its earlierHistory place, their digest, the earlier turns' events, their earlierHistory place,
   their digest], as the replay gives them for the transcript transcriptLines() writes. */
const PINNED = [120, 31169027, '65880a91b68c868f', 303, 28934864, 'b239a58391a49613'];
