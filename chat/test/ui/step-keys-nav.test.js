// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for where the , and . keys and the rail's arrows step to, as both Plus extensions do: nowhere while the
 * conversation's navigation is turned off, and onto your last message, not past it, on a step after it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');

const PAGE = fs.readFileSync(path.join(__dirname, '../../media/chat.js'), 'utf8');

const key = (k) => ({ key: k, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false });
const body = { tagName: 'BODY', isContentEditable: false, closest: () => null };

test(', and . do nothing while the setting turns the conversation navigation off', () => {
  assert.equal(P.stepKey(key('.'), body, ['conversationNavigation']), 0);
  assert.equal(P.stepKey(key(','), body, ['timestamps', 'conversationNavigation']), 0);
  assert.equal(P.stepKey(key('.'), body, ['timestamps']), 1, 'another part turned off leaves them on');
  assert.equal(P.stepKey(key(','), body, []), -1);
  assert.equal(P.stepKey(key(','), body), -1, 'with nothing turned off');
  assert.match(PAGE, /const step = P\.stepKey\(e, document\.activeElement, partsOff\(\)\);/, 'the page passes the parts turned off');
});

test('a step after your last message stays on it, and Next Prompt scrolls to the end', () => {
  const step = /function stepTo\(dir, toEnd\) \{([\s\S]*?)\n  \}/.exec(PAGE);
  assert.ok(step, 'stepTo takes whether to go to the end');
  assert.match(step[1], /: users\.find\(\(e\) => off\(e\) > 4\) \|\| \(toEnd \? null : users\[users\.length - 1\]\);\n\s*if \(target\) jumpTo\(target\);\n\s*else scrollEnd\(\);/);
  assert.match(PAGE, /\$\('railNext'\)\.addEventListener\('click', \(\) => stepTo\(1\)\);/, 'the rail arrow stops on the last');
  assert.match(PAGE, /if \(step\) \{ e\.preventDefault\(\); stepTo\(step\); return; \}/, 'and so does the key');
  assert.match(PAGE, /stepTo\(m\.dir < 0 \? -1 : 1, true\);/, 'the command goes to the end');
});
