// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The window step claude-restart-turn (lib/claude-restart-turn.js) sends the two messages that wait in the program's
   queue one after the other (sendInTurn): the next is typed only once the page has handed the one before to its panel,
   which the box shows by letting go of its words. A chat page takes no other Enter until then (media/chat.js
   sendWait), so a second message typed and sent at once stays in the box whenever the panel's answer comes after it,
   and the step would find one queued row. Here against a model of the page whose panel answers late. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { sendInTurn, QUEUED } = require('./lib/claude-restart-turn');

const STEP = fs.readFileSync(path.join(__dirname, 'lib', 'claude-restart-turn.js'), 'utf8');

/* `until` as run.js gives it: `test` again every `every` ms until it gives something, or null after `ms`. */
async function until(fn, ms, every) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() >= end) return null;
    await new Promise((r) => setTimeout(r, every));
  }
}

/* A chat page whose box keeps the words it sent until its panel takes them, `lateMs` after the Enter, and takes no
   Enter meanwhile; `queued` the messages it sent, `held` those an Enter left in the box. */
function pageModel(lateMs) {
  const m = { box: '', waiting: null, queued: [], held: [] };
  const c = {
    async send(words) {
      m.box = words;
      if (m.waiting) { m.held.push(words); return; }
      m.queued.push(words);
      const sent = words;
      m.waiting = setTimeout(() => { m.waiting = null; if (m.box === sent) m.box = ''; }, lateMs);
    },
    f: { evaluate: async (fn) => { assert.equal(fn.name, 'boxWords'); return m.box; } },
  };
  return { m, c };
}

test('the model: two messages sent at once, while the panel\'s answer is late, leave the second in the box', async () => {
  const { m, c } = pageModel(120);
  for (const q of QUEUED) await c.send(q);
  assert.deepEqual(m.queued, [QUEUED[0]]);
  assert.deepEqual(m.held, [QUEUED[1]]);
  clearTimeout(m.waiting);
});

test('the second message is typed only once the page has handed the first to its panel, however late its answer', async () => {
  const { m, c } = pageModel(120);
  const handed = [];
  for (const q of QUEUED) handed.push(await sendInTurn(c, until, q));
  assert.deepEqual(m.queued, [...QUEUED]);
  assert.deepEqual(m.held, [], 'no Enter came while the page still held a message');
  assert.deepEqual(handed, [true, true]);
});

test('a page that never hands a message over: the step goes on after its wait, and says so', async () => {
  const { m, c } = pageModel(60000);
  const at = Date.now();
  assert.equal(await sendInTurn(c, until, QUEUED[0], 300), false);
  assert.ok(Date.now() - at >= 300);
  clearTimeout(m.waiting);
});

test('the step sends its queued messages through sendInTurn and reports whether each was handed over', () => {
  const body = STEP.slice(STEP.indexOf('async function run('));
  assert.match(body, /for \(const q of QUEUED\) handed\.push\(await sendInTurn\(c, until, q\)\);/);
  assert.doesNotMatch(body, /for \(const q of QUEUED\) await c\.send\(q\)/, 'not sent at the speed of the keys');
  assert.match(body, /'two messages sent while the turn runs wait as queued rows at the end of the log',\n\s+\{ rows: [^\n]*handed \}\);/);
});
