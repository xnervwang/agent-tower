// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window writes agentTower.supervisors.noticeBatchMinutes beside the supervisors' table (src/supervisors/window.js,
 * notice-batch.js FILE) once it keeps the supervisors, and again whenever the setting changes, so that the conversation
 * host, which reads no setting, batches the notices the same way. A value out of range is written as 10.
 */
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

module.exports = async ({ eq, tmp, root, wait }) => {
  const noticeBatch = require(path.join(root, 'src', 'supervisors', 'notice-batch.js'));
  const until = async (fn) => { for (let i = 0; i < 150 && !fn(); i++) await wait(20); };
  const SETTING = 'agentTower.supervisors.noticeBatchMinutes';
  let views = null;
  const b = boot(root, tmp, { config: { 'agentTower.notifications.enabled': false, [SETTING]: 3 },
    views: (host, o) => { views = require(path.join(root, 'src', 'views.js')).create(host, o); return views; },
    viewOptions: { listWaitMs: 40, refreshMs: 1e9, attentionWarmupMs: 0, attentionBatchMs: 10 } });
  const conv = (sessionId, title) => ({ sessionId, title, cwd: '/w', lastActiveAt: 1000, running: true, state: 'idle', activity: 'stopped' });
  b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['supervise', 'messages', 'shows'],
    listConversations: async () => [conv('Sup0001', 'Codex supervisor'), conv('Conv0002', 'Port the parser')],
    shows: () => true, canDeliver: () => true, deliverAnswer: async () => ({ outcome: 'submitted' }), madeRequest: () => true });
  const listen = b.api.onDidChangeAllConversations(() => {});
  const file = path.join(b.home, 'supervisors', noticeBatch.FILE);
  const minutes = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')).minutes; } catch (_) { return undefined; } };
  try {
    await until(() => views && views._parts.supervisors().service());
    eq(minutes(), 3, 'once the window keeps the supervisors, it writes the setting\'s minutes beside their table');
    const change = async (v) => { b.control.state.config[SETTING] = v; b.control.changeConfig([SETTING]); await until(() => minutes() === noticeBatch.minutesOf(v)); return minutes(); };
    eq(await change(0), 0, 'a change of the setting is written at once');
    eq(await change(-4), 10, 'and a value out of range is written as 10');
    b.control.state.config['agentTower.notifications.finished'] = false;
    fs.writeFileSync(file, JSON.stringify({ minutes: 5 }) + '\n');
    b.control.changeConfig(['agentTower.notifications.finished']);
    await wait(100);
    eq(minutes(), 5, 'a change of another setting writes nothing there');
  } finally { listen.dispose(); b.close(); }
};
