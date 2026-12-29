// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The message of a command task's wake to a new conversation each time, through the host's dispatch
 * (src/agent-host/schedule-dispatch.js, run.wake true and a target of kind 'new'), over a stand-in of the module API:
 * the conversation started and handed to the core, onHanding() before the message is handed over and onSubmitted()
 * once it is taken, the conversation named as a prompt task's is; one no longer to be handed over lets go of the
 * conversation, unsent and not named; the conversation the task's latest wake started holds it back while it runs; the
 * task's folder is its command's, so the new conversation's is only looked at for being there and trusted; a mode that
 * runs every tool unasked goes only where the user confirmed it; a temporary one is told to the keeper as sent or not.
 */
const path = require('path');

module.exports = async ({ eq, tmp }) => {
  const D = require(path.join(__dirname, '..', '..', 'src', 'agent-host', 'schedule-dispatch.js'));
  const { scheduledPrefix } = require(path.join(__dirname, '..', '..', 'chat', 'src', 'timer-line.js'));
  const cwd = tmp('wake-new-dispatch');
  function fakeApi({ mode = 'default', previous = null } = {}) {
    const listeners = new Set(), recs = new Map(), order = [];
    const said = { created: [], renamed: [], closed: [] };
    let n = 0;
    const emit = (key, ev) => { for (const fn of [...listeners]) fn({ key, ev }); };
    if (previous) recs.set(previous.key, { key: previous.key, engine: 'claude', state: previous.state, status: 'idle' });
    const api = {
      windows: () => 1,
      onEvent: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
      record: (k) => { const r = recs.get(k); return r ? Object.assign({}, r, { permission: { mode } }) : null; },
      create: async (c, opts) => { const key = `claude:w${++n}`; said.created.push({ c, opts }); recs.set(key, { key, id: `w${n}`, engine: 'claude', cwd: c, status: 'idle', state: 'stopped', channel: '' }); return { key, id: `w${n}`, engine: 'claude' }; },
      options: () => [],
      deliver: async (k, text) => {
        order.push(['deliver', text]);
        setImmediate(() => { for (const ev of [{ type: 'turnStart' }, { type: 'text', delta: 'Found it.' }, { type: 'turnEnd', reason: 'endTurn' }]) emit(k, ev); });
        return { outcome: 'submitted' };
      },
      rename: async (k, title, by) => { said.renamed.push([k, title, by]); return { outcome: 'done' }; },
      close: (k) => { said.closed.push(k); recs.delete(k); return true; },
    };
    return { api, said, order };
  }
  const SLOT = Date.parse('2026-12-21T17:30:00Z');
  const make = (f, { trust = 'trusted', temps = null } = {}) => D.create({ api: f.api, temps, settleMs: 0, pollMs: 10, trustOf: () => ({ state: trust }), archived: () => false, closedTemporary: () => false,
    realpath: (p) => p, platform: 'linux', home: '/h' });
  const task = (over = {}) => Object.assign({ id: 't1', name: 'Watch', revision: 1, kind: 'command', tz: 'UTC', trust: null, permission: { recorded: '' }, whenClosed: true,
    target: { kind: 'new', engine: 'claude', cwd, settings: { model: '', effort: '', permissionMode: '' } } }, over);
  const run = (order, more = {}) => Object.assign({ runId: 't1-1', slot: SLOT, prompt: 'The note.\n\nIts command ran …', wake: true, previousKey: '',
    onConversation: (k) => order.push(['conversation', k]), onHanding: () => { order.push(['handing']); return true; }, onSubmitted: () => order.push(['submitted']) }, more);

  {
    const f = fakeApi();
    const r = await make(f)(task(), run(f.order));
    eq([f.order.map((x) => x[0]), f.order[2][1], r.outcome, r.summary, r.conversationKey, f.said.created.map((x) => x.c), f.said.renamed],
      [['conversation', 'handing', 'deliver', 'submitted'], `${scheduledPrefix('Watch')}The note.\n\nIts command ran …`, 'done', 'Found it.', 'claude:w1', [cwd], [['claude:w1', 'Watch 2026-12-21', { by: 'user' }]]],
      'it starts the conversation in its folder and hands it to the core, writes the handing down, hands the message over, is taken, keeps the reply, and names it the task\'s name and the day');
  }
  {
    const f = fakeApi();
    const r = await make(f)(task(), run(f.order, { onHanding: () => false }));
    eq([r.outcome, r.reason.split(':')[0], f.order.map((x) => x[0]), f.said.closed, f.said.renamed], ['skipped', 'host-stopped', ['conversation'], ['claude:w1'], []],
      'a wake no longer to be sent is not handed over: the conversation it started is let go, unsent and not named');
  }
  {
    const f = fakeApi({ previous: { key: 'claude:w0', state: 'working' } });
    const r = await make(f)(task(), run(f.order, { previousKey: 'claude:w0' }));
    eq([r.outcome, r.reason.split(':')[0], f.said.created.length, f.order.length], ['skipped', 'previous-running', 0, 0], 'while the conversation its latest wake started runs, nothing is started');
    const g = fakeApi({ previous: { key: 'claude:w0', state: 'stopped' } });
    const s = await make(g)(task(), run(g.order, { previousKey: 'claude:w0' }));
    eq(s.outcome, 'done', 'once it has stopped, the next goes');
  }
  {
    const f = fakeApi();
    const r = await make(f, { trust: 'untrusted' })(task(), run(f.order));
    const g = fakeApi();
    const s = await make(g)(task({ target: Object.assign(task().target, { cwd: path.join(cwd, 'gone') }) }), run(g.order));
    eq([r.reason.split(':')[0], s.reason.split(':')[0], f.said.created.length + g.said.created.length], ['untrusted', 'folder-changed', 0],
      'its folder not there or not trusted, nothing is started (the core gives no folder of the task\'s to hold it to: that is its command\'s)');
  }
  {
    const f = fakeApi({ mode: 'bypassPermissions' });
    const r = await make(f)(task(), run(f.order));
    eq([r.outcome, r.reason.split(':')[0], f.order.map((x) => x[0]), f.said.closed], ['skipped', 'permission-widened', ['conversation'], ['claude:w1']],
      'one that would run every tool without asking, not confirmed for the task, is let go unsent');
    const g = fakeApi({ mode: 'bypassPermissions' });
    const s = await make(g)(task({ permission: { recorded: '', unasked: true } }), run(g.order));
    eq(s.outcome, 'done', 'confirmed, it goes');
  }
  {
    const log = [];
    const temps = { add: (tk, rn, made) => log.push(['add', made.key]), settled: (k, o) => log.push(['settled', k, o.sent]), blocks: () => null };
    const f = fakeApi();
    const tt = task({ target: Object.assign(task().target, { temporary: true }) });
    await make(f, { temps })(tt, run(f.order));
    const g = fakeApi();
    await make(g, { temps })(tt, run(g.order, { onHanding: () => false }));
    eq(log, [['add', 'claude:w1'], ['settled', 'claude:w1', true], ['add', 'claude:w1'], ['settled', 'claude:w1', false]],
      'a temporary one is the keeper\'s as soon as it is started, told as sent, or as sent nothing when the wake was not to be handed over');
  }
};
