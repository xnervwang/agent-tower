// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code ReportFindings call is the Claude Code panel's Code review card: its row is named Code review, and its
 * findings are put in words, most severe first, when the call's result is the program's answer for them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const call = (findings, result, extra = {}) => ({ name: 'ReportFindings', state: 'done', input: JSON.stringify({ findings }, null, 2), result, ...extra });

test('the findings in the words of the Code review card', () => {
  const two = [
    { file: 'README.md', summary: 'Typo in the install step' },
    { file: 'src/a.js', line: 12, summary: 'Off-by-one in the loop', failure_scenario: 'an empty list reads index -1', severity: 'Important' },
  ];
  assert.equal(P.reviewFindingsText(two), '2 findings (1 \u{1F534} Important, 1 with no severity):\n\n'
    + '1. \u{1F534} Important `src/a.js:12`: Off-by-one in the loop\n\n   Failure scenario: an empty list reads index -1\n\n'
    + '2. `README.md`: Typo in the install step');
  assert.equal(P.reviewFindingsText([]), 'Code review found no issues.');
  assert.equal(P.reviewFindingsText([{ file: 'a.js', line: 0, summary: 'x', severity: 'nit' }]), '1 finding:\n\n1. \u{1F7E1} Nit `a.js`: x', 'one finding, and line 0 names the file alone');
  assert.equal(P.reviewFindingsText([{ file: 'a', summary: 'x' }, { file: 'b', summary: 'y', severity: 'bogus' }]), '2 findings, most severe first:\n\n1. `a`: x\n\n2. `b`: y',
    'a severity the card does not know counts as none');
  assert.equal(P.reviewFindingsText([{ file: 'a', summary: 'x', severity: ' pre-existing ' }, { file: 'b', summary: 'y', severity: 'Nit' }, { file: 'c', summary: 'z', severity: 'pre existing' }]),
    '3 findings (2 \u{1F7E3} Pre-existing, 1 \u{1F7E1} Nit):\n\n1. \u{1F7E3} Pre-existing `a`: x\n\n2. \u{1F7E3} Pre-existing `c`: z\n\n3. \u{1F7E1} Nit `b`: y',
    'severities read as the card reads them, in its order');
  assert.equal(P.reviewFindingsText([{ file: 'a', summary: 'line one\nline two' }]), '1 finding:\n\n1. `a`: line one\n   line two', 'a line after the first is set under the words');
  assert.equal(P.reviewFindingsText([{ file: 'a', summary: 'ring\u0007​' }]), '1 finding:\n\n1. `a`: ring␇\\u{200B}', 'hidden characters are made visible');
  assert.equal(P.reviewFindingsText([{ file: 7, summary: 'x' }]), undefined, 'a finding the card does not read');
  assert.equal(P.reviewFindingsText([{ file: 'a', summary: 'x', line: {} }]), undefined);
});

test('a ReportFindings row is Code review, in words only when the result is the answer for its findings', () => {
  const one = [{ file: 'a.js', line: 3, summary: 'x', severity: 'important' }];
  assert.deepEqual(P.codeReview(call(one, '1 finding reported.')), { head: { name: 'Code review', summary: '' }, text: '1 finding:\n\n1. \u{1F534} Important `a.js:3`: x' });
  assert.deepEqual(P.codeReview(call([], 'No findings reported.')).text, 'Code review found no issues.');
  assert.equal(P.codeReview(call(one, '2 findings reported.')).text, null, 'a result that does not count them');
  assert.equal(P.codeReview(call([{ ...one[0], outcome: 'fixed' }], '1 finding reported.')).text, null, 'a report after fixes');
  assert.equal(P.codeReview(call(one, '1 finding reported.', { state: 'error' })).text, null, 'a call that failed');
  assert.equal(P.codeReview(call(one, '1 finding reported.', { state: 'running' })).head.name, 'Code review', 'named so while it runs');
  assert.equal(P.codeReview({ name: 'Read', state: 'done' }), null);
});

test('the page draws it on the row in place of the call\'s input and result', () => {
  assert.match(PAGE, /const review = AGENT === 'Claude Code' \? P\.codeReview\(item\) : null;\n\s*const named = own \|\| \(review && review\.head\)/);
  assert.match(PAGE, /if \(reviewed && entry\.reviewText !== review\.text\) \{ entry\.reviewText = review\.text; renderMarkdown\(entry\.reviewBox, review\.text\); \}/);
  assert.match(PAGE, /!!\(own && own\.entered\) \|\| reviewed;/);
  assert.match(PAGE, /\(!!own && !!own\.entered && item\.state === 'done'\) \|\| reviewed;/);
});
