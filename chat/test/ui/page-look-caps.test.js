// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The page's look and abilities as the page reads them (media/chat.js LOOK and CAPS): the look from the body's
 * data-look, 'codex' for a page drawn as Codex's own panel and 'panel' for one drawn as the Claude Code panel; the
 * abilities from the words of its data-caps, written again from each caps message. What differs only by the look follows
 * data-look, what the program can or cannot do follows the caps, whatever the agent's name on the body says; and no
 * condition lists every agent's name, which a page of another agent would fail.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vmod = require('vm');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const PAGE = chatText.script();

/* The statement of chat.js that starts with `head`, up to its end at `tail`. */
function statement(head, tail = ';\n') {
  const at = PAGE.indexOf(head);
  assert.ok(at >= 0, `chat.js has ${head.trim()}`);
  return PAGE.slice(at, PAGE.indexOf(tail, at) + tail.length);
}
const LOOK_LINE = () => statement('  const LOOK = ');
const CAPS_LINE = () => statement('  const CAPS = ');

test('the page reads its look from data-look and its abilities from data-caps', () => {
  assert.match(LOOK_LINE(), /^ {2}const LOOK = document\.body\.dataset\.look === 'codex' \? 'codex' : 'panel';\n$/);
  assert.match(CAPS_LINE(), /^ {2}const CAPS = new Set\(String\(document\.body\.dataset\.caps \|\| ''\)\.split\(' '\)\.filter\(Boolean\)\);\n$/);
  const look = (dataset) => vmod.runInNewContext(`${LOOK_LINE()} LOOK`, { document: { body: { dataset } } });
  assert.equal(look({ agent: 'Codex', look: 'codex' }), 'codex');
  assert.equal(look({ agent: 'Codex', look: 'panel' }), 'panel', 'the look, not the agent');
  assert.equal(look({ agent: 'Claude Code' }), 'panel', 'a page that does not say: the panel look');
});

test('no condition of a page script lists every agent by name', () => {
  const NAMES = ['Claude Code', 'OpenCode', 'Codex'];
  const said = /(?:\bAGENT|\bagent|dataset\.agent)\s*[!=]==\s*'(Claude Code|OpenCode|Codex)'/g;
  for (const file of fs.readdirSync(MEDIA).filter((f) => f.endsWith('.js'))) {
    fs.readFileSync(path.join(MEDIA, file), 'utf8').split('\n').forEach((line, i) => {
      const named = new Set([...line.matchAll(said)].map((m) => m[1]));
      assert.ok(!NAMES.every((n) => named.has(n)), `${file}:${i + 1} lists every agent: ${line.trim().slice(0, 120)}`);
    });
  }
});

/* keepQueuedLast as chat.js has it, on a page whose body is `dataset`, with a message waiting in the queue: the order
   the queue and the working line end the log in. */
function queueOrder(dataset) {
  const fn = statement('  function keepQueuedLast() {', '\n  }\n');
  const order = [];
  const log = { lastElementChild: null, append: (...k) => { order.splice(0, order.length, ...k.map((x) => x.id)); } };
  const queuedEl = { id: 'queue', childElementCount: 1, previousElementSibling: null };
  const statusEl = { id: 'status', previousElementSibling: null };
  vmod.runInNewContext(`${LOOK_LINE()}${fn} keepQueuedLast();`, { document: { body: { dataset } }, log, queuedEl, statusEl });
  return order.join(' ');
}

test('the queue goes under the working line by the look of the page, not by its agent', () => {
  assert.equal(queueOrder({ agent: 'Codex', look: 'panel' }), 'queue status', 'the panel look: the line under the queue, whoever the agent');
  assert.equal(queueOrder({ agent: 'Claude Code', look: 'codex' }), 'status queue', "Codex's look: the queue under the line");
});

test('the pickers of the row and the dot by a row\'s name follow the look on the body, not the agent', () => {
  const R = require('../../media/pick-room.js');
  const doc = (dataset) => ({ body: { dataset }, querySelectorAll: () => [] });
  assert.notEqual(R.watch(doc({ agent: 'Codex', look: 'panel' }), () => 10), null, 'the panel look watches its pickers');
  assert.equal(R.watch(doc({ agent: 'Claude Code', look: 'codex' }), () => 10), null, "Codex's look draws its own");
  const DM = require('../../media/claude-dot-meta.js');
  const win = (dataset) => ({ document: { body: { dataset }, getElementById: () => null }, ResizeObserver: class {}, MutationObserver: class {}, CSS: { supports: () => false } });
  assert.equal(DM.needed(win({ agent: 'Codex', look: 'panel' })), true, 'the panel look places the dot');
  assert.equal(DM.needed(win({ agent: 'OpenCode', look: 'codex' })), false, "Codex's look places none");
});

/* The side question box as chat.js makes it, on a page whose body is `dataset`. */
function sideQuestion(dataset) {
  const made = [];
  const window = { SideQuestion: { create: (o) => { made.push(o); return { made: true }; } } };
  const ctx = { document: { body: { dataset } }, window, api: {}, el: () => ({}), icon: () => ({}), dock: {}, form: {}, renderMarkdown: () => {}, composerSet: {} };
  return vmod.runInNewContext(`${CAPS_LINE()}${statement('  const SQ = ', ': null;\n')} SQ`, ctx);
}

test('the side question box is there where the program answers side questions, whatever the agent', () => {
  assert.ok(sideQuestion({ agent: 'OpenCode', look: 'panel', caps: 'images sideQuestion' }), 'its abilities say so');
  assert.equal(sideQuestion({ agent: 'Claude Code', look: 'panel', caps: 'images' }), null, 'they do not: no box');
});

test('each caps message writes the words of the abilities it turns on into data-caps, and the page reads them anew', () => {
  const fn = statement('  function noteCaps() {', '\n  }\n');
  const body = { dataset: { caps: 'images' } };
  const ctx = { document: { body }, caps: { images: false, rewind: true, sideQuestion: true, rewindModes: ['both'], hostOs: 'linux', codeRewind: '' } };
  vmod.runInNewContext(`${CAPS_LINE()}${fn} noteCaps(); this.has = (w) => CAPS.has(w);`, ctx);
  assert.equal(body.dataset.caps, 'rewind sideQuestion', 'only the abilities that are on, as words');
  assert.equal(ctx.has('rewind'), true);
  assert.equal(ctx.has('images'), false, 'one that went off goes');
  assert.match(statement("    } else if (m.type === 'caps') {", '      paintTurnControls();\n'), /\n {6}noteCaps\(\);\n/, 'the caps message notes them');
});
