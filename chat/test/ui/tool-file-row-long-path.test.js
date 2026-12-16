// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A file's call row names the file and then its folder only while the row's words start with the file's path
 * (media/chat.js, media/tool-file-row.js). The words of a call whose input is a path are that path whole up to the
 * longest path a call's file may have (view-model FILE_PATH_MAX), so that a file deep in a long folder, or under a long
 * temporary folder, still gets its name and its folder rather than a path cut at its end.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('../../src/ui/view-model');

const MAX = 1024;
const call = (s) => s.items.find((i) => i.kind === 'tool');
const after = (engine, name, input) => vm.reduceAll([
  { type: 'ui.agent', engine },
  { type: 'turnStart', turnId: 't1', at: 1000 },
  { type: 'toolCall', id: 'c1', name, input, at: 1001 },
], vm.initialState(), 1001);

/* An absolute path of exactly `n` characters, its folders 40 characters long, ending in notes.toml. */
function pathOf(n) {
  const name = '/notes.toml';
  let p = '';
  while (p.length + name.length < n) p += `/${'d'.repeat(Math.min(39, n - name.length - p.length - 1))}`;
  return `${p}${name}`.slice(-n);
}

test('a Read of a file whose path is longer than 200 characters keeps the whole path as its words', () => {
  for (const n of [201, 206, 400, MAX]) {
    const file = pathOf(n);
    assert.equal(file.length, n);
    const it = call(after('claude', 'Read', { file_path: file }));
    assert.equal(it.summary, file, `a path of ${n} characters`);
    assert.deepEqual(it.file, { path: file }, `its file, ${n} characters`);
    assert.ok(it.summary.startsWith(it.file.path), 'the row finds its file at the start of its words');
  }
});

test('an Edit and a Write under a long folder keep the whole path too, on Claude Code and OpenCode pages', () => {
  const file = pathOf(300);
  for (const [engine, name, input] of [
    ['claude', 'Edit', { file_path: file, old_string: 'a', new_string: 'b' }],
    ['claude', 'Write', { file_path: file, content: 'x\n' }],
    ['opencode', 'edit', { filePath: file, oldString: 'a', newString: 'b' }],
    ['opencode', 'read', { filePath: file }],
  ]) {
    const it = call(after(engine, name, input));
    assert.equal(it.summary, file, `${engine} ${name}`);
    assert.equal(it.file.path, file, `${engine} ${name}'s file`);
  }
});

test('a patch that names a file under a long folder keeps the whole path as its words', () => {
  const file = pathOf(260);
  const it = call(after('opencode', 'apply_patch', { patchText: `*** Begin Patch\n*** Update File: ${file}\n@@\n-a\n+b\n*** End Patch` }));
  assert.equal(it.summary, file);
  assert.equal(it.file.path, file);
});

test('past the longest path a call\'s file may have, the words are cut and the call names no file', () => {
  const file = pathOf(MAX + 1);
  const it = call(after('claude', 'Read', { file_path: file }));
  assert.equal(it.file, undefined, 'no file');
  assert.equal(it.summary, `${file.slice(0, MAX)}…`, 'its first characters, then an ellipsis');
});

test('words that are not a path keep their cut at 200 characters', () => {
  const long = 'x'.repeat(250);
  assert.equal(vm.summarizeInput('Bash', { command: long }), `${'x'.repeat(200)}…`, 'a command');
  assert.equal(vm.summarizeInput('Grep', { pattern: long }), `${'x'.repeat(200)}…`, 'a pattern');
  assert.equal(vm.summarizeInput('WebFetch', { url: `https://example.com/${long}` }).length, 201, 'an address');
});
