// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A scheduled task whose conversation's folder is one macOS asks the user about before a program may read it. One case
 * for each rule:
 *   - the form's Run while VS Code is closed box and the reason under it, for a folder anywhere;
 *   - a run whose agent's program did not start ends failed, turn-failed, with what the agent said.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const form = require(path.join(root, 'src', 'scheduled-tasks', 'form.js'));
  const dispatchOf = require(path.join(root, 'src', 'agent-host', 'schedule-dispatch.js'));
  const ID = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  const HOME = '/Users/someone';

  /* ── The form ── */
  const choice = (cwd) => ({ key: `claude\n${ID}`, sourceId: 'claude', sessionId: ID, engine: 'claude', title: 'Triage', cwd, agent: 'Claude Code', here: true });
  const page = (cwd, more = {}) => {
    const start = form.startOf(null, { readerZone: 'UTC', front: `claude\n${ID}`, now: Date.parse('2026-12-01T00:00:00Z') });
    return form.formHtml({ title: 'New Scheduled Task', editing: false, start, choices: [choice(cwd)], missing: null, zones: ['UTC'], preview: null, error: '', newOn: false, folders: [], ...more });
  };
  {
    const html = page(`${HOME}/work/project`);
    eq([html.includes('<input type="checkbox" name="whenClosed" checked>'), html.includes('The background host runs the task also while no VS Code window is open.'),
      /<p class="hint why" id="closed-why" hidden><\/p>/.test(html)], [true, true, true],
    'the form: Run while VS Code is closed is on, with what it does under it, and no reason it cannot be');
  }

  /* ── A run whose agent's program did not start ── */
  /* The module API of a host with `windows` windows; its deliver() is answered by a turn that ends as `end` says, after
     the clock moved on `tookMs`. */
  function fakeApi({ windows = 0, cwd = `${HOME}/work/project`, end, tookMs = 0, clock }) {
    const key = `claude:${ID}`;
    const listeners = new Set();
    let open = false;
    const emit = (ev) => { for (const fn of [...listeners]) fn({ key, ev }); };
    return {
      key,
      api: {
        windows: () => windows,
        record: (k) => (open && k === key ? { key, id: ID, engine: 'claude', cwd, status: 'idle', permission: null } : null),
        open: async () => { open = true; },
        onEvent: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
        deliver: async () => {
          setImmediate(() => { clock.t += tookMs; emit({ type: 'turnStart' }); emit(Object.assign({ type: 'turnEnd' }, end)); });
          return { outcome: 'submitted' };
        },
      },
    };
  }
  const taskOf = (cwd) => ({ id: 'aaaaaaaaaaa1', name: 'Morning triage', revision: 1, target: { kind: 'conversation', key: `claude:${ID}`, engine: 'claude', sessionId: ID, cwd },
    permission: { recorded: '' }, trust: null });
  const runIn = async (cwd, { end, tookMs = 61000, windows = 0, opts = {} }) => {
    const clock = { t: Date.parse('2026-12-01T09:00:00Z') };
    const f = fakeApi({ windows, cwd, end, tookMs, clock });
    const dispatch = dispatchOf.create({ api: f.api, settleMs: 0, pollMs: 10, now: () => clock.t, trustOf: () => ({ state: 'trusted' }), archived: () => false,
      closedTemporary: () => false, realpath: (p) => p, ...opts });
    return dispatch(taskOf(cwd), { prompt: 'Look at the queue.' });
  };
  const TIMED_OUT = { reason: 'error', error: { kind: 'notStarted', message: 'Claude Code did not answer the initialize request in time.' } };
  {
    const r = await runIn(`${HOME}/work/project`, { end: TIMED_OUT });
    eq([r.outcome, r.reason], ['failed', 'turn-failed: Claude Code did not answer the initialize request in time.'],
      'a run whose agent\'s program did not answer in time ends failed, turn-failed, with what the agent said');
  }
};
