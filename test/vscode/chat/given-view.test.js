// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests that a picture of a chat tab whose log the step gave the page itself says so in its expect (lib/given-view.js):
 * run.js adds GIVEN to the expect of a shot taken with `given: true`, and each picture GIVEN_STEPS names is shot so in
 * its step's file. Such a page's tab keeps the title and icon of the conversation Agent Tower has open there, which
 * reads as a page whose header and tab do not follow its conversation when the expect does not say why.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { GIVEN, givenExpect, GIVEN_STEPS } = require('./lib/given-view');

const LIB = path.join(__dirname, 'lib');
const RUN = fs.readFileSync(path.join(__dirname, 'run.js'), 'utf8');

test('givenExpect adds the words on the tab and the header after the expect', () => {
  assert.equal(givenExpect('A Codex tab.'), `A Codex tab. ${GIVEN}`);
  assert.equal(givenExpect(''), GIVEN);
  assert.equal(givenExpect(undefined), GIVEN);
  assert.match(GIVEN, /tab's title and its icon/);
  assert.match(GIVEN, /header's title/);
});

test('run.js adds those words to the expect of a shot taken with given: true', () => {
  const head = /const shot = async \(name, \{([^}]*)\} = \{\}\) => \{/.exec(RUN);
  assert.ok(head, 'run.js defines shot(name, { ... })');
  assert.match(head[1], /\bgiven = false\b/, 'shot takes `given`');
  assert.match(RUN, /expect: given \? givenExpect\(expect\) : expect/, 'shot records givenExpect(expect) as the expect of such a shot');
  assert.match(RUN, /require\('\.\/lib\/given-view'\)/, 'run.js reads givenExpect from lib/given-view.js');
});

test('each picture of a log its step gave the page is shot with given: true', () => {
  for (const [file, names] of Object.entries(GIVEN_STEPS)) {
    const src = fs.readFileSync(path.join(LIB, `${file}.js`), 'utf8');
    for (const name of names) {
      const at = src.indexOf(`shot('${name}'`);
      assert.ok(at >= 0, `${file}.js shoots ${name}`);
      const line = src.slice(at, src.indexOf('\n', at));
      assert.match(line, /^shot\('[^']+', \{ (?:\.\.\.\w+, )?given: true\b/, `${file}.js shoots ${name} with given: true`);
    }
  }
});
