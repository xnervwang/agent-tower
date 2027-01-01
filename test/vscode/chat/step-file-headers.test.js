// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/* Checks the license header the two step-file writers give a file (test/lib/license-header.js): the core window test's
   (test/vscode/lib/step-code.js stepFile, which test/vscode/convert-steps.js calls) and the chat window test's
   (test/vscode/chat/convert-steps.js stepFile): a file made this year has this year, one written again the year it was
   made and this one, and the comment read back from a file leaves its header out, whichever years it has. This year
   is the clock's, set here to a day of 2026 and of 2027. */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const LICENSE = require(path.join(ROOT, 'test', 'lib', 'license-header.js'));
const core = require(path.join(ROOT, 'test', 'vscode', 'lib', 'step-code.js'));
const chat = require(path.join(ROOT, 'test', 'vscode', 'chat', 'convert-steps.js'));

/* `fn` with the clock on 1 June of `year`. */
function inYear(year, fn) {
  const real = Date.now;
  Date.now = () => new Date(year, 5, 1, 12).getTime();
  try { return fn(); } finally { Date.now = real; }
}
const yearsLine = (text) => text.split('\n')[1];
const coreFile = (was) => core.stepFile({ comment: '/* A step. */', order: 10, window: 'main', needs: [], body: '    answer = 1;', was });
const chatFile = (was) => chat.stepFile({ order: 10, needs: [], inline: true, comment: '/* A step. */', was });

test('a step file made this year has this year; one written again, the year it was made and this one', () => {
  for (const [name, make] of [['core', coreFile], ['chat', chatFile]]) {
    const made2026 = inYear(2026, () => make(''));
    const made2027 = inYear(2027, () => make(''));
    assert.deepEqual([yearsLine(made2026), yearsLine(made2027)], ['// Copyright (c) 2026, Xnerv Wang', '// Copyright (c) 2027, Xnerv Wang'], name);
    assert.deepEqual([
      yearsLine(inYear(2027, () => make(made2026))),
      yearsLine(inYear(2027, () => make(made2027))),
      yearsLine(inYear(2028, () => make(inYear(2027, () => make(made2026))))),
      yearsLine(inYear(2027, () => make('no header here'))),
    ], ['// Copyright (c) 2026-2027, Xnerv Wang', '// Copyright (c) 2027, Xnerv Wang', '// Copyright (c) 2026-2028, Xnerv Wang', '// Copyright (c) 2027, Xnerv Wang'],
    `${name}: written again in a later year it keeps the year it was made; a text with no header counts as made now`);
    assert.ok(LICENSE.read(inYear(2027, () => make(made2026)), 2027), `${name}: what it writes is a header the source check takes`);
  }
});

test("the chat writer's comment of a file leaves its header out, of one year or two", () => {
  const one = inYear(2026, () => chatFile(''));
  const two = inYear(2027, () => chatFile(one));
  assert.deepEqual([chat.commentOf(one), chat.commentOf(two)], ['/* A step. */\n', '/* A step. */\n']);
});

test('the chat writer gives a file its needs again with the years of a file changed this year', () => {
  const had = inYear(2026, () => chatFile(''));
  const again = inYear(2027, () => LICENSE.restamp(had.replace(/^ {2}needs: .*,$/m, "  needs: ['first'],")));
  assert.deepEqual([yearsLine(again), /^ {2}needs: \['first'\],$/m.test(again), again.slice(LICENSE.read(again, 2027).length) === had.slice(LICENSE.read(had, 2026).length).replace(/^ {2}needs: .*,$/m, "  needs: ['first'],")],
    ['// Copyright (c) 2026-2027, Xnerv Wang', true, true]);
});
