// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * media/keep-drawn.js: a part drawn afresh put in place of what it showed. A node drawn the same is kept and never
 * taken out of the page; one drawn with other words, attributes or properties is kept and takes them; a card with a
 * key keeps its node when cards come or go before it; a node of another kind takes the place of the old one; a child
 * passed back as it is stays as it is. On a stand-in DOM (kept-dom.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const KD = require(path.join(__dirname, '..', '..', 'media', 'keep-drawn.js'));
const { Document, watch, detached } = require('./kept-dom');

/* A list drawn from `cards` ([key, words]): a card per key with its words and a Stop. */
function drawer(doc) {
  return (cards, extra = {}) => cards.map(([key, words]) => {
    const card = doc.createElement('div');
    card.className = `card${extra.cls ? ` ${extra.cls}` : ''}`;
    card.dataset.key = key;
    card.title = `${key}: ${words}`;
    const line = doc.createElement('span');
    line.className = 'line';
    line.textContent = words;
    line.lead = [words];
    const stop = doc.createElement('button');
    stop.className = 'stop';
    stop.dataset.key = key;
    stop.textContent = 'Stop';
    card.append(line, stop);
    return card;
  });
}
function list(cards) {
  const doc = new Document();
  const box = doc.createElement('div');
  doc.body.append(box);
  const draw = drawer(doc);
  box.append(...draw(cards));
  return { doc, box, draw };
}
const stops = (box) => box.querySelectorAll('.stop');

test('a part drawn the same keeps every node, and says nothing changed', () => {
  const { box, draw } = list([['a', 'one'], ['b', 'two']]);
  const before = stops(box).map(watch);
  assert.equal(KD.keep(box, draw([['a', 'one'], ['b', 'two']])), false);
  stops(box).forEach((s, i) => assert.equal(s, before[i], `Stop ${i} is the same node`));
  for (const s of before) assert.equal(detached(s), false, 'and never left the page');
});

test('new words, attributes and properties are taken by the nodes in place', () => {
  const { box, draw } = list([['a', 'one']]);
  const card = watch(box.firstChild);
  const line = watch(card.querySelector('.line'));
  const words = line.firstChild;
  card.setAttribute('data-gone', '');
  line.stale = true;
  assert.equal(KD.keep(box, draw([['a', 'eleven']], { cls: 'busy' })), true);
  assert.equal(box.firstChild, card, 'the card is the same node');
  assert.equal(card.querySelector('.line'), line, 'so is its line');
  assert.equal(line.firstChild, words, 'and the line\'s text node');
  assert.equal(line.textContent, 'eleven', 'which says the new words');
  assert.equal(card.title, 'a: eleven', 'the card has its new hover');
  assert.equal(card.className, 'card busy', 'and its new class');
  assert.equal(card.hasAttribute('data-gone'), false, 'an attribute the new drawing has not is gone');
  assert.deepEqual(line.lead, ['eleven'], 'the line has the new drawing\'s own property');
  assert.equal('stale' in line, false, 'and not one the new drawing has not');
  assert.equal(detached(card), false, 'the card never left the page');
});

test('cards with a key keep their nodes as a card comes before them or one goes', () => {
  const { box, draw } = list([['a', 'one'], ['b', 'two']]);
  const [a, b] = stops(box).map(watch);
  KD.keep(box, draw([['z', 'new'], ['a', 'one'], ['b', 'two']]));
  assert.deepEqual(box.children.map((c) => c.dataset.key), ['z', 'a', 'b']);
  assert.equal(stops(box)[1], a, 'a\'s Stop is the same node');
  assert.equal(stops(box)[2], b, 'b\'s Stop is the same node');
  KD.keep(box, draw([['z', 'new'], ['b', 'two']]));
  assert.deepEqual(box.children.map((c) => c.dataset.key), ['z', 'b']);
  assert.equal(stops(box)[1], b, 'b\'s Stop is still the same node once a goes');
  assert.equal(detached(b), false, 'and never left the page');
  assert.equal(detached(a), true, 'a\'s went with its card');
});

test('a node of another kind takes the place of the old one', () => {
  const doc = new Document();
  const box = doc.createElement('div');
  doc.body.append(box);
  const old = doc.createElement('span');
  old.textContent = 'x';
  box.append(old);
  const b = doc.createElement('button');
  b.textContent = 'x';
  assert.equal(KD.keep(box, [b]), true);
  assert.equal(box.firstChild, b, 'the button is in the box');
  assert.equal(old.parentNode, null, 'the span is gone');
});

test('a child passed back as it is stays as it is, the nodes after it kept around it', () => {
  const doc = new Document();
  const box = doc.createElement('div');
  doc.body.append(box);
  const head = doc.createElement('span');
  head.textContent = 'head';
  const row = doc.createElement('span');
  row.className = 'row';
  row.dataset.mine = 'kept';
  const tail = doc.createElement('span');
  tail.textContent = 'tail';
  box.append(head, row, tail);
  watch(row);
  const fresh = (t) => { const s = doc.createElement('span'); s.textContent = t; return s; };
  KD.keep(box, [fresh('head 2'), row, fresh('tail 2')]);
  assert.equal(box.childNodes[1], row, 'the row is where it was');
  assert.equal(row.dataset.mine, 'kept', 'with what it had');
  assert.equal(detached(row), false, 'and never left the page');
  assert.equal(box.textContent, 'head 2tail 2');
});

test('a property that names a node of the new drawing names the node kept in its place', () => {
  const doc = new Document();
  const box = doc.createElement('div');
  doc.body.append(box);
  const draw = () => {
    const b = doc.createElement('button');
    b.className = 'stop-all';
    b.dataset.key = 'all';
    b.glyph = doc.createElement('i');
    b.parts = [b.glyph, 'words'];
    b.append(b.glyph);
    return b;
  };
  const first = draw();
  box.append(first);
  const shown = first.glyph;
  KD.keep(box, [draw()]);
  assert.equal(box.firstChild, first, 'the button is the one drawn first');
  assert.equal(first.glyph, shown, 'its icon property names the icon shown in it');
  assert.equal(first.parts[0], shown, 'so does a list of its parts');
  assert.equal(first.parts[1], 'words', 'and the rest of the list stays as drawn');
});

test('keepNode puts a node in the place of another, keeping that one when it is the same kind', () => {
  const doc = new Document();
  const box = doc.createElement('div');
  doc.body.append(box);
  const card = (key, words) => { const g = doc.createElement('g'); g.dataset.key = key; const t = doc.createElement('text'); t.textContent = words; g.append(t); return g; };
  const old = card('sub:1', '2m');
  const other = card('sub:2', '5m');
  box.append(old, other);
  watch(old);
  watch(other);
  assert.equal(KD.keepNode(old, card('sub:1', '3m')), true, 'something changed');
  assert.equal(box.firstChild, old, 'the card is the one it was');
  assert.equal(old.textContent, '3m', 'with its new words');
  assert.equal(detached(old), false, 'never taken out of the page');
  assert.equal(detached(other), false, 'and the card beside it untouched');
  assert.equal(KD.keepNode(old, card('sub:1', '3m')), false, 'drawn the same, nothing changes');
  const fresh = card('sub:9', 'now');
  KD.keepNode(old, fresh);
  assert.equal(box.firstChild, fresh, 'a card of another key takes the place of the old one');
});
