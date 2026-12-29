// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On a Claude Code page the working line's word is as wide as Claude Code's widest verb (media/working-room.js,
 * chat.css), so that the time after it stays put as the verb changes:
 *   the room    the widest of the words, rounded up to a pixel, in --st-word-room on the word; none without words
 *   the line    chat.js gives it Claude Code's verbs as it builds the line, and chat.css makes it the word's width,
 *               cutting off a longer word, except while a retry's reason takes its place
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const R = require('../../media/working-room.js');
const { at: pageAt } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();

/* An element with a style of its own. */
function word() {
  const props = new Map();
  return { style: { getPropertyValue: (k) => props.get(k) || '', setProperty: (k, v) => props.set(k, v), removeProperty: (k) => props.delete(k) }, props };
}

test('widest() measures the words and keep() sets --st-word-room', () => {
  const w = word();
  const measure = (t) => t.length * 6.5;
  assert.equal(R.keep(w, ['Baking…', 'Flibbertigibbeting…', 'Doing…'], measure), Math.ceil('Flibbertigibbeting…'.length * 6.5));
  assert.equal(w.style.getPropertyValue('--st-word-room'), `${Math.ceil(19 * 6.5)}px`);
  assert.equal(R.widest(['a', 'bbb'], (t) => t.length), 3);
  assert.equal(R.widest([], (t) => t.length), 0);
  R.keep(w, [], measure);
  assert.equal(w.style.getPropertyValue('--st-word-room'), '', 'no words: no room');
});

test('chat.js and chat.css put the room to use on a Claude Code page', () => {
  assert.match(PAGE, /if \(AGENT === 'Claude Code' && window\.WorkingRoom\) \{\n\s*const room = verbRoomWords\(\);[\s\S]{0,200}window\.WorkingRoom\.keep\(w\.word, room\.map\(\(v\) => `\$\{v\}…`\)\);/,
    'the room of every word the line can show, the settings\' among them');
  assert.match(CSS, /body\[data-agent="Claude Code"\] #status:not\(\[data-retry\]\) > \.st-word \{[^}]*width: var\(--st-word-room, auto\);[^}]*text-overflow: ellipsis;/);
  assert.ok(pageAt('working-room.js') > pageAt('chat.js'), 'the page loads it after chat.js, which calls it only while a turn is working');
});
