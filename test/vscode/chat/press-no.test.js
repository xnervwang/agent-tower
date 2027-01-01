// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/* The details lib/press-no.js gives a press of No the card did not take and a step's check that the turn ends: they
   carry the last lines of the stand-in's answers file (its log's name with `.answers` after it), or say there is none,
   so that a run whose test machine is gone still says whether the program got the answer. The page is a stand-in
   frame that answers the helper's own page functions by name. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { pressNo, answersIn, turnEndsDetail } = require('./lib/press-no');

/* A stand-in log `log` and its answers file with `n` lines, the third one not JSON; their folder goes after the test. */
function answers(t, n) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'press-no-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const log = path.join(dir, 'stand-in.jsonl');
  const lines = Array.from({ length: n }, (_, i) => (i === 2 ? 'not json' : JSON.stringify({ pid: 7, request: `req_${i + 1}`, outcome: 'success', behavior: 'deny', at: 1000 + i })));
  if (n) fs.writeFileSync(`${log}.answers`, `${lines.join('\n')}\n`);
  return { log, lines: lines.map((l) => { try { return JSON.parse(l); } catch (_) { return l; } }) };
}
/* A page whose card is there or not (`card`) and takes the press or not (`takes`); `calls` the page functions and
   actions it was given. */
function page({ card = true, takes = false } = {}) {
  const calls = [];
  const act = (name) => async () => { calls.push(name); };
  return {
    calls,
    evaluate: async (fn) => {
      calls.push(fn.name || 'words');
      if (fn.name === 'mark') return card;
      if (fn.name === 'read') return { taken: takes, marked: card, inPage: true, events: [] };
      return 'the page\'s last words';
    },
    locator: () => ({ first: () => ({ click: act('click'), dispatchEvent: act('dispatch') }) }),
  };
}
/* The step's { check, until }: the checks made, and an until that reads once. */
function step() {
  const checks = [];
  return { checks, check: (cond, what, detail) => { checks.push({ ok: !!cond, what, detail }); return !!cond; }, until: async (fn) => fn() };
}

test('answersIn gives the last lines of the answers file, a line that is not JSON as it is, or says there is none', (t) => {
  const a = answers(t, 11);
  assert.deepStrictEqual(answersIn(a.log), a.lines.slice(-8));
  assert.deepStrictEqual(answersIn(a.log, 20), a.lines, 'with room for them all, every line, the third as written');
  const none = answers(t, 0);
  assert.strictEqual(answersIn(none.log), 'no answers file: stand-in.jsonl.answers (ENOENT)');
  assert.strictEqual(answersIn(''), 'no answers file: no stand-in log given');
});

test('a press of No the card does not take fails with the answers file\'s last lines in its detail, then No is sent to the page', async (t) => {
  const a = answers(t, 3);
  const s = step();
  const f = page({ takes: false });
  assert.strictEqual(await pressNo(s, f, 'the heredoc', a.log), false);
  const failed = s.checks.find((c) => !c.ok);
  assert.strictEqual(failed.what, 'the heredoc: the card takes the press of No, dimming its answers or answered');
  assert.deepStrictEqual(failed.detail.answers, a.lines, 'the detail has the file\'s lines');
  assert.strictEqual(failed.detail.taken, false, 'with what the page saw of the press');
  assert.deepStrictEqual(f.calls.filter((c) => c === 'click' || c === 'dispatch'), ['click', 'dispatch']);
});

test('a press the card takes passes, and with no card to press, or no answers file, the detail says so', async (t) => {
  const a = answers(t, 2);
  const s = step();
  assert.strictEqual(await pressNo(s, page({ takes: true }), 'the command', a.log), true);
  assert.deepStrictEqual(s.checks.map((c) => c.ok), [true]);
  const none = answers(t, 0);
  const s2 = step();
  assert.strictEqual(await pressNo(s2, page({ card: false }), 'the WebFetch', none.log), false);
  assert.deepStrictEqual(s2.checks, [{ ok: false, what: 'the WebFetch: an open card has No to press',
    detail: { page: 'the page\'s last words', answers: 'no answers file: stand-in.jsonl.answers (ENOENT)' } }]);
});

test('turnEndsDetail gives the page\'s last words and the answers file\'s last lines', async (t) => {
  const a = answers(t, 9);
  assert.deepStrictEqual(await turnEndsDetail(page(), a.log), { page: 'the page\'s last words', answers: a.lines.slice(-8) });
});
