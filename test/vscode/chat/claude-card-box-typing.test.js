// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* How the window step lib/claude-card-box-typing.js judges words typed into a request card's box for other words from
   what the page saw of each key (keysLanded), and that it reads where the keyboard is only once the diff that opens
   by itself has drawn its change, when a diff that takes the focus has taken it. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, 'lib', 'claude-card-box-typing.js');
const { keysLanded, WORDS } = require(FILE);
const SRC = fs.readFileSync(FILE, 'utf8');

/* What the page records for `words` typed into the box, each key landing, with `after(i, rec)` to change the record
   of key i. */
function typed(words, after = () => {}) {
  const out = [];
  [...words].forEach((ch, i) => {
    const key = { kind: 'keydown', key: ch, value: words.slice(0, i), inBox: true, page: true, target: 'box' };
    const input = { kind: 'input', key: '', value: words.slice(0, i + 1), inBox: true, page: true, target: 'box' };
    after(i, key, input);
    out.push(key, input);
  });
  return out;
}

test('every key going into the box, the box keeping the focus, is words that landed', () => {
  assert.deepStrictEqual(keysLanded(typed(WORDS), WORDS), { ok: true, at: -1, why: '' });
});

test('the first letter in the box and the focus gone with it: the second key is the one that did not land', () => {
  /* The page sees "u" go in, then the window's focus leaves for the diff: no more keys reach the page. */
  const records = typed(WORDS).slice(0, 2);
  records[1].page = false;
  const r = keysLanded(records, WORDS);
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.at, 0, 'the box lost the focus after its first letter');
  assert.match(r.why, /lost the focus after "u"/);
  const gone = keysLanded(typed(WORDS).slice(0, 2), WORDS);
  assert.deepStrictEqual([gone.ok, gone.at], [false, 1]);
  assert.match(gone.why, /"s" did not reach the page/);
});

test('a key that came with the focus out of the box, or left the box short, is not landed', () => {
  const out = keysLanded(typed(WORDS, (i, key) => { if (i === 4) { key.target = 'TEXTAREA'; key.inBox = false; } }), WORDS);
  assert.deepStrictEqual([out.ok, out.at], [false, 4]);
  const short = keysLanded(typed(WORDS, (i, key, input) => { if (i === 5) input.value = 'use t'; }), WORDS);
  assert.deepStrictEqual([short.ok, short.at], [false, 5]);
  assert.match(short.why, /held "use t" after "2"/);
});

test('a key the page got that was not typed, or more keys than were typed, is not landed', () => {
  const other = keysLanded(typed(WORDS, (i, key) => { if (i === 2) key.key = 'x'; }), WORDS);
  assert.deepStrictEqual([other.ok, other.at], [false, 2]);
  const more = typed(WORDS).concat([{ kind: 'keydown', key: 'd', value: WORDS, inBox: true, page: true, target: 'box' }]);
  assert.deepStrictEqual([keysLanded(more, WORDS).ok, keysLanded(more, WORDS).at], [false, WORDS.length]);
  assert.deepStrictEqual(keysLanded(null, WORDS).at, 0);
});

test('the words have a digit among them, a key the page answers a card with while the focus is out of a text field', () => {
  assert.match(WORDS, /\d/);
});

test('the step reads where the keyboard is only after the diff opened by itself in front and drew its change', () => {
  const drawn = SRC.indexOf('return w.drawn ?');
  const read = SRC.indexOf('const kept = await f.evaluate(readFocus)');
  const box = SRC.indexOf('await page.keyboard.type(WORDS)');
  assert.ok(drawn > 0 && read > drawn && box > read, 'the wait for the drawn change comes before the read, and the read before the box is typed in');
  assert.match(SRC, /readWindow, \[C\.MODIFIED, changed\]/);
  assert.doesNotMatch(SRC, /\bsleep\(/, 'no fixed wait stands in for the diff having opened');
});
