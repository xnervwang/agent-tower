// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation's context ring after a compaction, as the Claude Code panel draws it: the panel zeroes its
 * ring's count at the compact boundary, so the ring stands at 0% ("0% context used, see usage or compact") until a call
 * counts the context again. The count of the call before the compaction, which the turn's end may report again, does
 * not bring the old share back; the agent's own account after the compaction does not either.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../../media/context-usage.js');
const vm = require('../../src/ui/view-model');

const AGENT = { type: 'ui.agent', engine: 'claude' };
const MODEL = { type: 'ui.model', model: { id: 'claude-sonnet-5-5', name: 'Sonnet 5.5', contextWindow: 200000 } };
const USED = { type: 'usage', input: 3, cacheRead: 14000, cacheWrite: 1985, output: 12, contextUsed: 16000 };
const ACCOUNT = { type: 'context', used: 16000, window: 200000, modelWindow: 0, autoCompactAt: 167000, model: 'claude-sonnet-5-5',
  categories: [{ label: 'Messages', tokens: 5100 }] };
const COMPACTED = [{ type: 'compaction', status: 'running' }, { type: 'compaction', status: 'completed', summary: 's', trigger: 'manual', preTokens: 16000, postTokens: 2100 }];
const headOf = (engine, ...evs) => vm.head(vm.reduceAll([...(engine ? [{ type: 'ui.agent', engine }] : []), MODEL, ...evs], vm.initialState(), 1));

test('before a compaction the ring is the share of the window the account names', () => {
  const h = headOf('claude', USED, ACCOUNT);
  assert.equal(U.ringShare(h), 8);
  assert.equal(U.ringName(U.ringShare(h), true), '8% context used, see usage or compact');
  assert.equal(h.contextReset, undefined);
});

test('after a compaction a Claude Code ring stands at 0%, through the account read again and the turn end that repeats the old count', () => {
  const h = headOf('claude', USED, ACCOUNT, ...COMPACTED);
  assert.equal(h.contextReset, true);
  assert.equal(U.ringShare(h), 0);
  assert.equal(U.ringName(U.ringShare(h), true), '0% context used, see usage or compact');
  const again = headOf('claude', USED, ACCOUNT, ...COMPACTED, { ...ACCOUNT, used: 16500 }, USED);
  assert.equal(U.ringShare(again), 0, 'the account after the compaction and the stale count at the turn end leave it at 0%');
});

test('the last call\'s count repeated at the turn end leaves the ring at 0% though the account counted otherwise before', () => {
  const h = headOf('claude', USED, { ...ACCOUNT, used: 17000 }, ...COMPACTED, USED);
  assert.equal(h.contextReset, true);
  assert.equal(U.ringShare(h), 0);
});

test('the next call that counts the context brings the ring back', () => {
  const h = headOf('claude', USED, ACCOUNT, ...COMPACTED, { ...USED, cacheRead: 4000, contextUsed: 6000 });
  assert.equal(h.contextReset, undefined);
  assert.equal(U.ringShare(h), 3);
});

test('another agent\'s ring keeps the count it had', () => {
  const h = headOf('', USED, ACCOUNT, ...COMPACTED);
  assert.equal(h.contextReset, undefined);
  assert.equal(U.ringShare(h), 8);
});

test('the ring has no share to stand at without a window', () => {
  assert.equal(U.ringShare({ contextReset: true, contextUsed: 0 }), null);
  assert.equal(AGENT.engine, 'claude');
});
