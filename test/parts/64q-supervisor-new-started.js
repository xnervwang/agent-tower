// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * "New conversations" takes in only the conversations that started after it was turned on (src/supervisors/service.js
 * syncSwitches): one that started earlier and is shown for the first time later is not new, even when the switch's
 * list of the conversations it found (newBefore) does not name it, as in a table Claude Code Plus wrote, which names
 * only other agents' conversations there. One whose start is not known yet waits until its source lists it. The
 * conversation host's session table carries each conversation's start as its engine lists it
 * (src/agent-host/module-api.js sessions).
 */
const path = require('path');

const S = (n) => `${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
const SUP = S(1), OLD = S(2), FRESH = S(3), UNKNOWN = S(4), LATER = S(5);

module.exports = async ({ eq, tmp, root }) => {
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const { createModuleApi } = require(path.join(root, 'src', 'agent-host', 'module-api.js'));

  /* ── The switch goes by when a conversation started ── */
  {
    const on = 2e12;
    let clock = on + 60000;
    const dir = tmp('sup-new-started');
    let sessions = [];
    const add = (key, over = {}) => { sessions = sessions.filter((c) => c.key !== key).concat([Object.assign({ key, title: key, activity: 'stopped', open: true, running: true }, over)]); };
    const svc = service.create({ dir, pid: process.pid, now: () => clock, sessions: () => sessions, actsFor: (k) => k === SUP,
      deliver: async () => ({ outcome: 'submitted', reason: '' }), rename: async () => ({ outcome: 'done', reason: '' }),
      close: async () => ({ outcome: 'closed', reason: '' }), resume: async () => ({ outcome: 'opened', reason: '', opened: true }),
      open: async () => ({ outcome: 'submitted', reason: '' }), setModel: async () => ({ outcome: 'set', reason: '' }),
      draft: async () => ({ outcome: 'drafted', reason: '' }), archive: async () => [], confirm: async () => true });
    add(SUP, { title: 'Default supervisor', createdAt: on - 86400000 });
    /* A table as Claude Code Plus writes it: New conversations on, and newBefore naming only another agent's conversation. */
    table.setManaged(SUP, [], {}, { dir, title: 'Default supervisor', now: on, later: true, before: ['codex:0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a61'] });
    eq(table.read(dir)[SUP].newSince, on, 'the switch is on from that time');
    await svc.pass();
    add(OLD, { title: 'Started a week before', createdAt: on - 7 * 86400000 });
    add(UNKNOWN, { title: 'No start known yet' });
    add(FRESH, { title: 'Started after the switch', createdAt: on + 1000 });
    await svc.pass();
    eq([table.read(dir)[SUP].manages, table.read(dir)[SUP].byNew], [[FRESH], [FRESH]],
      'a conversation that started before the switch and is shown only now is not taken in, nor one whose start is not known; one that started after it is');
    add(UNKNOWN, { title: 'No start known yet', createdAt: on + 30000 });
    await svc.pass();
    eq(table.read(dir)[SUP].manages, [FRESH, UNKNOWN], 'once its source lists when it started, one that started after the switch is taken in');
    clock += 60000;
    add(LATER, { title: 'Opened later', createdAt: on - 1 });
    await svc.pass();
    eq(table.read(dir)[SUP].manages.includes(LATER), false, 'one that started a moment before the switch stays out');
    svc.dispose();
  }

  /* ── The host's session table says when each conversation started ── */
  {
    const OPEN = S(6), LISTED = S(7), NEW_HERE = S(8);
    const conv = { title: 'Open here', cwd: '/w', status: 'idle' };
    const rec = (id) => ({ key: `claude:${id}`, id, engine: 'claude', conv, clients: new Set(), lastActiveAt: 5 });
    const inner = {
      records: new Map([[`claude:${OPEN}`, rec(OPEN)], [`claude:${NEW_HERE}`, rec(NEW_HERE)]]), log: () => {}, now: () => 1e12, stateOf: () => 'stopped',
      backend: () => ({ listSessions: async () => [{ id: OPEN, engine: 'claude', title: 'Open here', cwd: '/w', createdAt: 111, lastActiveAt: 5 },
        { id: LISTED, engine: 'claude', title: 'Listed', cwd: '/w', createdAt: 222, lastActiveAt: 6 }], engineOf: () => 'claude' }),
    };
    const { api } = createModuleApi(inner);
    await api.relist();
    const at = new Map(api.sessions().map((r) => [r.sessionId, r.createdAt]));
    eq([at.get(OPEN), at.get(LISTED), at.get(NEW_HERE)], [111, 222, 0],
      'a conversation open in the host and one only listed carry the start their engine lists; one not listed yet has 0');
  }
};
