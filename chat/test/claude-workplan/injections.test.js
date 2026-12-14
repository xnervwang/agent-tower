// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const inj = require('../../src/claude-workplan/injections');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'na-claude-wp-inj-')));
let n = 0;
/* Transcript records as Claude Code 2.1 writes them. */
const hook = (event, ...content) => ({ type: 'attachment', uuid: `u-${++n}`, attachment: { type: 'hook_additional_context', hookEvent: event, hookName: event, toolUseID: `t-${n}`, content } });
const plan = (text = 'one row doing') => `${inj.MARK} (1 doing). Only open rows are shown; the file is /x/p.json.\n${text}`;
const compaction = () => ({ type: 'system', subtype: 'compact_boundary', uuid: `c-${++n}`, compactMetadata: { trigger: 'auto' } });
const reply = () => ({ type: 'assistant', uuid: `a-${++n}`, message: { role: 'assistant', content: [{ type: 'text', text: 'ok' }], usage: { input_tokens: 10 } } });
const lines = (...records) => records.map((r) => JSON.stringify(r) + '\n').join('');

test('counts the plan\'s notes since the last compaction, leaving out the other hooks\' notes and other events', async () => {
  const dir = tmp(), file = path.join(dir, 's.jsonl');
  const before = plan('before the compaction');
  const a = plan('first'), b = plan('second, longer than the first');
  const preview = `<persisted-output>\nOutput too large. Preview:\n${inj.MARK} (2 doing) ...`;
  fs.writeFileSync(file, lines(hook('UserPromptSubmit', before), reply(), compaction(),
    hook('UserPromptSubmit', 'The user is in UTC, where it is now ...', a), reply(),
    hook('Stop', plan('a Stop hook is not the plan note')), hook('UserPromptSubmit', b), hook('UserPromptSubmit', preview), reply()));
  const m = await inj.measure(file);
  assert.deepEqual(m, { count: 3, chars: a.length + b.length + preview.length, since: 'compaction' });
  assert.deepEqual(inj.category(m), { id: 'work_plan', name: 'Work plan', tokens: Math.round(m.chars / 4), kind: 'part', count: 3, chars: m.chars, since: 'since the last compaction' });
});

test('with no compaction the count goes back to the start; nothing put in is no category', async () => {
  const dir = tmp(), file = path.join(dir, 's.jsonl');
  fs.writeFileSync(file, lines(hook('UserPromptSubmit', 'no plan here'), reply()));
  const none = await inj.measure(file);
  assert.deepEqual(none, { count: 0, chars: 0, since: 'start' });
  assert.equal(inj.category(none), null);
  fs.appendFileSync(file, lines(hook('UserPromptSubmit', plan())));
  const m = await inj.measure(file);
  assert.deepEqual([m.count, inj.category(m).since], [1, 'since the conversation began']);
  assert.equal(await inj.measure(path.join(dir, 'missing.jsonl')), null);
  assert.equal(await inj.planCategory(''), null);
});

test('asked again, it goes on from what it read: new notes add, a new compaction starts the count again, a shorter file is read anew', async () => {
  const dir = tmp(), file = path.join(dir, 's.jsonl');
  const a = plan('a');
  fs.writeFileSync(file, lines(hook('UserPromptSubmit', a)));
  assert.equal((await inj.measure(file)).count, 1);
  const b = plan('b');
  fs.appendFileSync(file, lines(reply(), hook('UserPromptSubmit', b)));
  assert.deepEqual(await inj.measure(file), { count: 2, chars: a.length + b.length, since: 'start' });
  const c = plan('c');
  fs.appendFileSync(file, lines(compaction(), hook('UserPromptSubmit', c)));
  assert.deepEqual(await inj.measure(file), { count: 1, chars: c.length, since: 'compaction' });
  fs.writeFileSync(file, lines(hook('UserPromptSubmit', a)));
  assert.deepEqual(await inj.measure(file), { count: 1, chars: a.length, since: 'start' });
});

test('a line still being written is counted when it parses, and not twice once it ends', async () => {
  const dir = tmp(), file = path.join(dir, 's.jsonl');
  const a = plan('a');
  const record = hook('UserPromptSubmit', a);
  fs.writeFileSync(file, lines(reply()) + JSON.stringify(record));
  assert.equal((await inj.measure(file)).count, 1);
  fs.appendFileSync(file, '\n');
  assert.equal((await inj.measure(file)).count, 1);
  fs.appendFileSync(file, lines(record));
  assert.equal((await inj.measure(file)).count, 1, 'the same record twice (same uuid) is one note');
});

test('no more than maxBytes is read back, and the count then says so', async () => {
  const dir = tmp(), file = path.join(dir, 's.jsonl');
  const filler = lines(...Array.from({ length: 40 }, () => ({ type: 'user', uuid: `f-${++n}`, message: { content: 'x'.repeat(200) } })));
  fs.writeFileSync(file, lines(hook('UserPromptSubmit', plan('early'))) + filler + lines(hook('UserPromptSubmit', plan('late'))));
  const m = await inj.measure(file, 4096);
  assert.deepEqual([m.count, m.since], [1, 'limit']);
  assert.equal(inj.category(m, 4096).since, 'in the last 4 KB of the transcript');
  assert.equal(inj.category(m, 64 << 20).since, 'in the last 64 MB of the transcript');
});
