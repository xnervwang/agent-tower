// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The message of a command task's wake through the host's dispatch (src/agent-host/schedule-dispatch.js, run.wake true),
 * over a stand-in of the module API: a conversation in a turn, or waiting for the user, answers at once without waiting
 * for the turn to end; one that can take it has onHanding() called before the message is handed over, which answering
 * false keeps it from being handed over, and onSubmitted() once it is taken, the turn's reply the summary; the folder
 * looked at is the conversation's, only for being there and trusted, as the task's own is its command's; a mode wider
 * than the task's is not sent to.
 */
const path = require('path');

module.exports = async ({ eq }) => {
  const D = require(path.join(__dirname, '..', '..', 'src', 'agent-host', 'schedule-dispatch.js'));
  const { scheduledPrefix } = require(path.join(__dirname, '..', '..', 'chat', 'src', 'timer-line.js'));
  function fakeApi() {
    const subs = new Set(), recs = new Map(), order = [];
    const emit = (key, ev) => { for (const f of [...subs]) f({ key, ev }); };
    const api = {
      record: (k) => recs.get(k) || null,
      open: async () => { throw Object.assign(new Error('not configured'), { code: 'notConfigured' }); },
      onEvent: (fn) => { subs.add(fn); return { dispose: () => subs.delete(fn) }; },
      windows: () => 1,
      sourceIdOf: () => 'claude',
      deliver: async (key, text) => {
        order.push(['deliver', text]);
        setTimeout(() => { emit(key, { type: 'turnStart' }); emit(key, { type: 'text', delta: 'Found it.' }); emit(key, { type: 'turnEnd', reason: 'done' }); }, 5);
        return { outcome: 'submitted' };
      },
    };
    return { api, recs, order };
  }
  const make = (f, trust = 'trusted') => D.create({ api: f.api, settleMs: 0, pollMs: 20, trustOf: () => ({ state: trust }), archived: () => false, closedTemporary: () => false,
    realpath: (p) => { if (p === '/gone') throw new Error('ENOENT'); return p; }, platform: 'linux', home: '/h' });
  const task = (cwd = '/work/conv') => ({ id: 't1', name: 'Watch', revision: 1, kind: 'command', trust: null, permission: { recorded: 'default' }, whenClosed: true,
    target: { kind: 'conversation', key: 'claude:c1', engine: 'claude', sessionId: 'c1', cwd } });
  const rec = (over = {}) => Object.assign({ key: 'claude:c1', status: 'idle', cwd: '/work/conv', engine: 'claude', permission: { mode: 'default' } }, over);
  const run = (order, more = {}) => Object.assign({ runId: 't1-1', slot: 1, prompt: 'The note.\n\nIts command ran …', wake: true,
    onHanding: () => { order.push(['handing']); return true; }, onSubmitted: () => order.push(['submitted']) }, more);

  {
    const f = fakeApi();
    f.recs.set('claude:c1', rec({ status: 'working' }));
    const t0 = Date.now();
    const r = await make(f)(task(), run(f.order));
    eq([r.outcome, r.reason.split(':')[0], f.order.length, Date.now() - t0 < 1000], ['skipped', 'turn-running', 0, true], 'a conversation in a turn answers at once, nothing handed over');
  }
  {
    const f = fakeApi();
    f.recs.set('claude:c1', rec({ status: 'waiting', waitingTool: 'Bash' }));
    const r = await make(f)(task(), run(f.order));
    eq([r.outcome, r.reason], ['waiting-approval', 'waiting-approval: it waits for the user to approve Bash'], 'one waiting for the user too');
  }
  {
    const f = fakeApi();
    f.recs.set('claude:c1', rec());
    const r = await make(f)(task(), run(f.order));
    eq([f.order.map((x) => x[0]), f.order[1][1], r.outcome, r.summary, r.conversationKey], [['handing', 'deliver', 'submitted'], `${scheduledPrefix('Watch')}The note.\n\nIts command ran …`, 'done', 'Found it.', 'claude:c1'],
      'one that can take it: written down as being handed over, handed over under the first line, taken, and its turn\'s reply kept');
  }
  {
    const f = fakeApi();
    f.recs.set('claude:c1', rec());
    const r = await make(f)(task(), run(f.order, { onHanding: () => false }));
    eq([r.outcome, r.reason.split(':')[0], f.order.length], ['skipped', 'host-stopped', 0], 'a wake no longer to be sent is not handed over');
  }
  {
    const f = fakeApi();
    f.recs.set('claude:c1', rec({ cwd: '/elsewhere' }));
    const r = await make(f)(Object.assign(task('/elsewhere'), { trust: null }), run(f.order));
    eq(r.outcome, 'done', 'the task\'s own folder is its command\'s: the conversation\'s is not held to it');
    const g = fakeApi();
    g.recs.set('claude:c1', rec({ cwd: '/gone' }));
    const r2 = await make(g)(task('/gone'), run(g.order));
    const h = fakeApi();
    h.recs.set('claude:c1', rec());
    const r3 = await make(h, 'untrusted')(task(), run(h.order));
    eq([r2.reason.split(':')[0], r3.reason.split(':')[0], g.order.length + h.order.length], ['folder-changed', 'untrusted', 0], 'but one not there, or not trusted, is not sent to');
  }
  {
    const f = fakeApi();
    f.recs.set('claude:c1', rec({ permission: { mode: 'bypassPermissions' } }));
    const r = await make(f)(task(), run(f.order));
    eq([r.outcome, r.reason.split(':')[0], f.order.length], ['skipped', 'permission-widened', 0], 'nor one whose mode lets more run unasked than the task\'s');
  }
};
