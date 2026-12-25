// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The long run's reading of the conversation host's event loop delay (inspector.js loopDelayOf), with the expression it
   sends evaluated in this process, as Runtime.evaluate evaluates it in the host. */
const test = require('node:test');
const assert = require('node:assert');
const I = require('./inspector');

/* A session whose Runtime.evaluate evaluates the expression here, with require, as the command line API gives it. */
const here = {
  send: async (method, params) => {
    assert.strictEqual(method, 'Runtime.evaluate');
    assert.strictEqual(params.includeCommandLineAPI, true);
    // eslint-disable-next-line no-new-func
    return { result: { value: Function('require', `return ${params.expression};`)(require) } };
  },
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('the first reading starts the record; the next gives the delays since then in ms and starts it over', async (t) => {
  t.after(() => { const kept = globalThis[I.LOOP_KEY]; if (kept) kept.h.disable(); delete globalThis[I.LOOP_KEY]; });
  assert.deepStrictEqual(await I.loopDelayOf(here), { started: true });
  /* A callback that holds the loop for 150 ms, between two turns of the record's timer. */
  setTimeout(() => { const end = Date.now() + 150; while (Date.now() < end); }, 100);
  await sleep(400);
  const r = await I.loopDelayOf(here);
  assert.deepStrictEqual(Object.keys(r).sort(), ['count', 'max', 'mean', 'min', 'ms', 'p99']);
  assert.ok(r.count > 5, `count ${r.count}`);
  assert.ok(r.max >= 140 && r.p99 >= 140, `the held turn: max ${r.max}, p99 ${r.p99}`);
  /* A turn of the timer can come a little early after a late one, so the shortest is at most about the resolution. */
  assert.ok(r.min >= 0 && r.min < I.LOOP_RESOLUTION_MS + 20, `a turn with nothing to do reads about the resolution: min ${r.min}`);
  assert.ok(r.mean > r.min && r.mean < r.max, `mean ${r.mean}`);
  assert.ok(r.ms >= 390, `it covers the time since the first reading: ${r.ms} ms`);
  const next = await I.loopDelayOf(here);
  assert.deepStrictEqual([next.count, next.p99, next.max, next.mean, next.min], [0, null, null, null, null], 'read again at once: nothing recorded since, and no figures');
});

test('an answer without the figures is an error that says so', async () => {
  const none = { send: async () => ({ exceptionDetails: { text: 'Uncaught ReferenceError: require is not defined' } }) };
  await assert.rejects(I.loopDelayOf(none), /the host gave no event loop delay: Uncaught ReferenceError/);
});
