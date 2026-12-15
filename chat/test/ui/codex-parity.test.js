// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the parts of a Codex conversation's page that the shared page draws as Codex Plus or Codex's own page
 * does: keys on an approval card, a form's fields and the sentences that say what is wrong with them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');

test('no number key answers a Codex approval card; Enter and Esc still do', () => {
  assert.match(PAGE, /const entry = openPermission\(\);\n\s*\/\*[^*]*\*\/\n\s*if \(entry && AGENT === 'Codex'\) return;\n\s*\/\* The button the key is written on/);
});

test('a Codex form says what is wrong in Codex\'s words, checks a format and a least length, and needs Yes or No picked', () => {
  const fields = vm.formFields({
    properties: {
      name: { type: 'string', title: 'Name', minLength: 3 },
      mail: { type: 'string', title: 'Mail', format: 'email' },
      sure: { type: 'boolean', title: 'Sure' },
      n: { type: 'integer', title: 'Count', minimum: 1, maximum: 9 },
      tags: { type: 'array', title: 'Tags', items: { enum: ['x', 'y', 'z'] }, minItems: 2 },
      note: { type: 'string', title: 'Note', maxLength: 1 },
    },
    required: ['name', 'sure', 'n'],
  });
  assert.equal(fields.find((f) => f.key === 'mail').format, 'email');
  const values = { name: 'ab', mail: 'x', sure: '', n: '12', tags: ['x'], note: 'ab' };
  assert.deepEqual(vm.formContent(fields, values, { codex: true }).errors, ['Name: Use at least 3 characters', 'Mail: Use a valid email address',
    'Sure: Check this answer and try again', 'Count: Enter a whole number from 1 to 9', 'Tags: Choose at least 2 items', 'Note: Use up to 1 character']);
  assert.deepEqual(vm.formContent(fields, values).errors, ['Name: at least 3 characters.', 'Mail: not a valid email address.',
    'Count: at most 9.', 'Tags: pick at least 2.', 'Note: at most 1 characters.'], 'the other agents\' forms keep their words, a yes-or-no counts as No');
  const fine = vm.formContent(fields, { name: 'abc', mail: 'a@b.co', sure: 'false', n: '3', tags: ['x', 'y'] }, { codex: true });
  assert.deepEqual(fine, { content: { name: 'abc', mail: 'a@b.co', sure: false, n: 3, tags: ['x', 'y'] }, errors: [] });
  assert.match(PANEL, /vm\.formContent\(item\.fields, msg\.values, \{ codex: !!this\.conversation && this\.conversation\.engine === 'codex' \}\)/);
});

test('on a Codex form a yes-or-no that must be answered is Yes and No, and an email, URL or date box is of its own kind', () => {
  assert.match(PAGE, /f\.type === 'boolean' && f\.required && AGENT === 'Codex'\) \{[\s\S]{0,200}for \(const \[word, value\] of \[\['Yes', 'true'\], \['No', 'false'\]\]\)/);
  assert.match(PAGE, /i\.type = 'radio';\n\s*i\.name = name\(f\.key\);\n\s*i\.value = value;/);
  assert.match(PAGE, /const kind = AGENT === 'Codex' && \{ email: 'email', uri: 'url', date: 'date' \}\[f\.format\];/);
});
