// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Supervisor panel of a window while the conversation host keeps the supervisors (src/supervisors/window.js): a
 * tick or a switch there is a request to the host, which changes the table, and the core's onDidChangeStewards fires
 * as soon as the host has answered, which the chat pages follow to draw the supervisor's crown (chat/src/host/steward.js,
 * supervisor-marks.js). That is as soon as for the same change in a window that keeps the supervisors itself, and not
 * at the window's next pass, three seconds apart, which also never sees a change of the switches alone. The host is a
 * stand-in behind the window's link seam that writes the table directly, as the host's own process does, so nothing
 * in this process but the window can tell the core of the change.
 */
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

module.exports = async ({ eq, tmp, root, wait }) => {
  const until = async (fn, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await wait(20); } };
  const owner = require(path.join(root, 'src', 'agent-host', 'owner.js'));
  const SID = 'opencode', S = 'ses_lead00000001', C = 'ses_work00000001';
  const kS = `${SID}:${S}`, kC = `${SID}:${C}`;
  const shared = tmp('shared-host-panel');
  const tableFile = path.join(shared, 'supervisors', 'stewards.json');
  let core = null;
  const b = boot(root, tmp, { home: shared, config: { 'agentTower.notifications.enabled': false, 'agentTower.chat.runInBackground': true },
    views: (host, o) => { core = host; return require(path.join(root, 'src', 'views.js')).create(host, { ...o, supervisors: false }); },
    viewOptions: { listWaitMs: 40, refreshMs: 1e9, attentionWarmupMs: 0, attentionBatchMs: 10 } });
  const conv = (sessionId, title) => ({ sessionId, title, cwd: shared, lastActiveAt: 1000, running: true, state: 'idle', activity: 'stopped' });
  b.api.registerSource({ protocol: 1, id: SID, label: 'OpenCode', extensionId: 'xnervwang.agent-tower', features: ['supervise', 'messages', 'shows'],
    listConversations: async () => [conv(S, 'Lead'), conv(C, 'Worker')], shows: () => true, canDeliver: () => true,
    messaging: { generic: true, channels: [] }, deliverAnswer: async () => ({ outcome: 'submitted' }), madeRequest: () => true });
  const listen = b.api.onDidChangeAllConversations(() => {});

  /* The stand-in host: it takes the supervisors over when asked and carries the panel's tick and switch out. */
  const self = { pid: process.pid, instanceId: 'stand-in host' };
  const asked = [];
  const write = (entry, leads) => {
    fs.mkdirSync(path.dirname(tableFile), { recursive: true });
    fs.writeFileSync(`${tableFile}.tmp`, JSON.stringify({ version: 5, stewards: { [kS]: { at: Date.now(), title: 'Lead', ...entry } }, leads, tickets: {} }));
    fs.renameSync(`${tableFile}.tmp`, tableFile);
  };
  const link = () => ({
    connected: true,
    running: async () => true,
    async module(name, args) {
      if (name === 'modules.run') {
        if (args && args.on) owner.take(owner.fileOf(shared), self); else owner.give(owner.fileOf(shared), self);
        return { running: !!(args && args.on) };
      }
      if (name !== 'supervisors.panel') return null;
      asked.push(args.op);
      if (args.op === 'tick') write({ manages: [kC], names: { [kC]: 'Worker' } }, { [kC]: { lead: kS, term: 1, at: Date.now(), why: 'first' } });
      if (args.op === 'setSwitch') write({ manages: [], newSince: Date.now() }, {});
      return { outcome: 'ticked', reason: '' };
    },
    dispose() {},
  });

  const front = { sourceId: SID, sessionId: S };
  const win = require(path.join(root, 'src', 'supervisors', 'window.js')).create({ vscode: b.vscode, host: core, showsHere: () => true, home: shared,
    front: () => front, link, hostEngines: ['opencode'] });
  await until(() => win.service() && win.service().sessions().length === 2);
  await win.step();
  await until(() => win.hostKeeps());
  eq(win.hostKeeps(), true, 'with runInBackground on and every conversation in the host, the window hands the supervisors to the host');

  let moved = 0;
  const sub = b.api.onDidChangeStewards(() => { moved++; });
  await wait(50);
  moved = 0;
  await win.view().act({ type: 'tick', key: kC, on: true });
  await wait(10);
  const afterTick = moved;
  eq([asked, JSON.parse(fs.readFileSync(tableFile, 'utf8')).stewards[kS].manages, afterTick > 0], [['tick'], [kC], true],
    "the panel's tick goes to the host, and the core tells the chat pages as soon as the host has answered");

  moved = 0;
  await win.view().act({ type: 'clear' });
  write({ manages: [] }, {});
  await wait(50);
  moved = 0;
  await win.view().act({ type: 'switch', which: 'new', on: true });
  await wait(10);
  eq([asked.slice(-1), !!JSON.parse(fs.readFileSync(tableFile, 'utf8')).stewards[kS].newSince, moved > 0], [['setSwitch'], true, true],
    'and so it does after a switch, which changes no list');

  sub.dispose();
  listen.dispose();
  win.dispose();
  b.close();
  owner.give(owner.fileOf(shared), self);
};
