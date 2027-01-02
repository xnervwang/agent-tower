// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line at the top of a chat page whose conversation is open in more than one process at once
 * (src/host/processes-line.js): the page is told how many processes have it open while that is more than one, as its
 * row in the session list counts them (the core's processesOf), told 0 once it is back to one, told again when it
 * loads anew, and nothing once it has gone or where the core cannot say.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const lines = require('../../src/host/processes-line');

/* A core whose session list says `n()` processes have conversation `want` of source `src` open, and tells of a change
   when fire() is called. */
function fakeCore(src, want, n) {
  const subs = new Set();
  const asked = [];
  return {
    asked, subs,
    fire: () => { for (const f of [...subs]) f(); },
    processesOf: (s, id) => { asked.push([s, id]); return s === src && id === want ? n() : 0; },
    sessionHistory: { onDidChange: (f) => { subs.add(f); return { dispose: () => subs.delete(f) }; } },
  };
}
/* A webview the page's messages come from. */
function fakeWebview() {
  const subs = new Set();
  return { fromPage: (m) => { for (const f of [...subs]) f(m); }, onDidReceiveMessage: (f) => { subs.add(f); return { dispose: () => subs.delete(f) }; } };
}

test('the page is told while its conversation is open in two processes, and told 0 once it is back to one', () => {
  let n = 2;
  const core = fakeCore('claude-code', 'c1', () => n);
  const posted = [];
  const webview = fakeWebview();
  const gone = lines.page(core, { sourceId: 'claude-code', sessionId: 'c1', post: (m) => posted.push(m), webview });
  assert.deepEqual(posted, [{ type: 'processes', count: 2 }], 'at once, as it is');
  core.fire();
  assert.equal(posted.length, 1, 'nothing again while the count stays');
  n = 3;
  core.fire();
  n = 1;
  core.fire();
  assert.deepEqual(posted.slice(1), [{ type: 'processes', count: 3 }, { type: 'processes', count: 0 }], 'each change, and 0 once one process has it');
  webview.fromPage({ type: 'ready' });
  assert.deepEqual(posted.slice(3), [{ type: 'processes', count: 0 }], 'a page loaded anew is told again');
  gone();
  n = 2;
  core.fire();
  webview.fromPage({ type: 'ready' });
  assert.equal(posted.length, 4, 'nothing once the page has gone');
  assert.equal(core.subs.size, 0, 'and it listens no more');
  assert.ok(core.asked.every(([s, id]) => s === 'claude-code' && id === 'c1'), 'it asks of its own conversation only');
});

test('a page whose conversation one process has, or a core that cannot say, is told nothing', () => {
  const core = fakeCore('claude-code', 'c1', () => 1);
  const posted = [];
  lines.page(core, { sourceId: 'claude-code', sessionId: 'c1', post: (m) => posted.push(m) })();
  assert.deepEqual(posted, [], 'nothing to say to begin with');
  for (const c of [null, {}, { processesOf: () => 2 }]) {
    const out = [];
    const gone = lines.page(c, { sourceId: 'claude-code', sessionId: 'c1', post: (m) => out.push(m) });
    assert.equal(typeof gone, 'function');
    gone();
    assert.deepEqual(out, c && c.processesOf ? [{ type: 'processes', count: 2 }] : [], 'a core without the count says nothing, one without the change event says it once');
  }
  const bad = fakeCore('claude-code', 'c1', () => { throw new Error('gone'); });
  const out = [];
  lines.page(bad, { sourceId: 'claude-code', sessionId: 'c1', post: (m) => out.push(m) });
  assert.deepEqual(out, [], 'a count that fails to read is none');
});
