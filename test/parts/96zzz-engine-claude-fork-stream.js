// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A copy of a Claude Code conversation (src/engines/claude/fork.js writeCopy) reads its transcript in two passes and
 * never whole: the first keeps an index of the records, each message record with only what finding the copy's chain
 * looks at and where its line is; the second reads back the records the copy holds, one at a time, as it writes the
 * copy. A transcript longer than a string can hold is copied so, and one of any size takes memory for its index only.
 *
 * The copy comes out byte for byte as it does from the records read whole, as fork.js once read them (wholeRead below),
 * for the shapes of test/lib/claude-fork-shapes.js at each of their places: the same uuids and plan names (made the
 * same here), the same lines, the same plan files and backups. The transcript is not read as a whole file, a line many
 * times longer than a read is copied whole, and the index of a record with a long tool result holds none of it.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/* The transcript's records as fork.js read them before: the file as one string, each line parsed. */
function wholeRead(file) {
  const out = [];
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const l = line.charCodeAt(0) === 0xfeff ? line.slice(1) : line;
    if (!l.trim()) continue;
    try { const r = JSON.parse(l); if (r && typeof r === 'object' && !Array.isArray(r)) out.push(r); } catch (_) { /* a line cut short */ }
  }
  return out;
}

/* Runs fn() with crypto's uuids and random numbers made the same each time. */
async function sameRandom(fn) {
  const real = { uuid: crypto.randomUUID, int: crypto.randomInt };
  let n = 0;
  crypto.randomUUID = () => `5eed0000-0000-4000-8000-${(++n).toString(16).padStart(12, '0')}`;
  crypto.randomInt = (a, b) => { n += 1; return b === undefined ? n % a : a + (n % (b - a)); };
  try { return await fn(); } finally { crypto.randomUUID = real.uuid; crypto.randomInt = real.int; }
}

/* What a copy made in Claude Code folder `config` came to, with that folder's path made <config>: what writeCopy gave or
   the error it gave, the copy's lines, and the plan files and backups there. */
async function outcome(config, make) {
  const canon = (s) => s.split(JSON.stringify(config).slice(1, -1)).join('<config>').split(config).join('<config>');
  let got;
  try { got = await sameRandom(make); } catch (e) { return { error: canon(String(e && e.message)) }; }
  if (!got) return { got };
  const files = (dir) => { try { return fs.readdirSync(dir).sort(); } catch (_) { return []; } };
  return {
    id: got.id, file: path.basename(got.file), rows: [...got.rows], notice: got.notice, times: [...got.times],
    text: canon(fs.readFileSync(got.file, 'utf8')),
    plans: files(path.join(config, 'plans')).map((p) => [p, fs.readFileSync(path.join(config, 'plans', p), 'utf8')]),
    backups: files(path.join(config, 'file-history', got.id)),
    left: files(path.dirname(got.file)).filter((x) => !x.endsWith('.jsonl')),
  };
}

module.exports = async ({ eq, tmp, root }) => {
  const F = require(path.join(root, 'src', 'engines', 'claude', 'fork.js'));
  const { SHAPES, SID, lay, u, at } = require(path.join(root, 'test', 'lib', 'claude-fork-shapes.js'));
  const NOW = Date.parse('2026-12-02T10:00:00.000Z');
  const optsOf = (file, config, place) => ({ file, configDir: config, sourceId: SID, before: place.before || '', at: place.at || '', title: 'Some title',
    custom: place.label.length % 2 === 0, takesPlace: !!place.takesPlace, now: () => NOW });

  /* ---------- the same copy as from the records read whole ---------- */
  for (const shape of SHAPES) {
    const differ = [];
    for (const place of shape.places) {
      const was = tmp(`fork-stream-whole-${shape.name}`), now = tmp(`fork-stream-index-${shape.name}`);
      const wasFile = lay(was, shape), nowFile = lay(now, shape);
      const before = await outcome(was, () => F.copyRecords(wholeRead(wasFile), optsOf(wasFile, was, place)));
      const after = await outcome(now, () => F.writeCopy(optsOf(nowFile, now, place)));
      if (JSON.stringify(after) !== JSON.stringify(before)) differ.push({ place: place.label, before, after });
    }
    eq(differ, [], `${shape.name}: at each of its ${shape.places.length} places the copy, its plan files and backups are byte for byte those of the records read whole`);
  }

  /* ---------- the transcript is not read whole ---------- */
  {
    const config = tmp('fork-stream-no-whole');
    const shape = SHAPES.find((s) => s.name === 'plans');
    const file = lay(config, shape);
    const real = fs.promises.readFile;
    const read = [];
    fs.promises.readFile = function readFile(p, ...rest) { read.push(String(p)); return real.call(this, p, ...rest); };
    let w;
    try { w = await F.writeCopy({ file, configDir: config, sourceId: SID, title: 'x', now: () => NOW }); } finally { fs.promises.readFile = real; }
    eq([read.includes(file), read.some((p) => p.endsWith('.md')), fs.existsSync(w.file)], [false, true, true],
      'a copy reads its transcript by parts: only the plan file is read whole');
  }

  /* ---------- a line many times longer than a read, and what the index keeps of it ---------- */
  {
    const config = tmp('fork-stream-long-line');
    const proj = path.join(config, 'projects', 'p');
    fs.mkdirSync(proj, { recursive: true });
    const file = path.join(proj, `${SID}.jsonl`);
    const big = `${'long result '.repeat(2 << 20)}\u00e9`;
    const base = { isSidechain: false, cwd: '/w', sessionId: SID, userType: 'external' };
    const records = [
      { ...base, type: 'user', uuid: u(1), parentUuid: null, timestamp: at(1), message: { role: 'user', content: 'Read it' } },
      { ...base, type: 'assistant', uuid: u(2), parentUuid: u(1), timestamp: at(2), message: { id: 'm2', role: 'assistant', content: [{ type: 'tool_use', id: 't1', name: 'Read', input: {} }] } },
      { ...base, type: 'user', uuid: u(3), parentUuid: u(2), timestamp: at(3), sourceToolAssistantUUID: u(2), toolUseResult: { file: { content: big } },
        message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: big }] } },
      { ...base, type: 'assistant', uuid: u(4), parentUuid: u(3), timestamp: at(4), message: { id: 'm4', role: 'assistant', content: [{ type: 'text', text: 'Read.' }] } },
    ];
    fs.writeFileSync(file, `${records.map((r) => JSON.stringify(r)).join('\n')}\n`);
    const size = fs.statSync(file).size;
    const index = await F.readIndex(file);
    const third = index.find((r) => r.uuid === u(3));
    const kept = JSON.stringify(index).length;
    eq([index.length, !!third && JSON.stringify(third).length < 1000, kept < size / 1000, size > 10 * (4 << 20)], [4, true, true, true],
      'the index of a transcript with a tool result ten read sizes long keeps its records without the result');
    const w = await F.writeCopy({ file, configDir: config, sourceId: SID, title: 'x', now: () => NOW });
    const copied = fs.readFileSync(w.file, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((r) => r.type === 'user' || r.type === 'assistant');
    eq([copied.map((r) => r.forkedFrom.messageUuid), copied[2].message.content[0].content === big, copied[2].toolUseResult.file.content === big],
      [[u(1), u(2), u(3), u(4)], true, true], 'and its copy holds the result whole, read back from where the index says the line is');
  }

  /* ---------- a copy that fails as it is written leaves nothing ---------- */
  {
    const config = tmp('fork-stream-fails');
    const shape = SHAPES.find((s) => s.name === 'checkpoints');
    const file = lay(config, shape);
    const index = await F.readIndex(file);
    const said = await F.copyRecords(index, { file, configDir: config, sourceId: SID, title: 'x', now: () => NOW }, async () => { throw new Error('The transcript went away.'); })
      .then(() => 'copied', (e) => e.message);
    eq([said, fs.readdirSync(path.dirname(file))], ['The transcript went away.', [`${SID}.jsonl`]], 'a copy whose records cannot be read back fails and leaves no file behind');
  }
};
