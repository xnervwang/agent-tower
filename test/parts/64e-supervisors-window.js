// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The supervisors in a window (src/supervisors/window.js) and the Supervisor panel (src/supervisors/view.js), with a
 * stand-in switch record: nothing runs while the supervisors part is legacy; once it is not, the window shows the panel,
 * the conversation in front ticks another one there, the core's stewardsOf() and managedBy() answer from Agent Tower's
 * table, the window writes its entry beside the table, and a request of the supervisor it shows is carried out.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

module.exports = async ({ eq, tmp, root, wait }) => {
  const viewModule = require(path.join(root, 'src', 'supervisors', 'view.js'));
  const until = async (fn) => { for (let i = 0; i < 150 && !fn(); i++) await wait(20); };
  const X1 = 'Sup0001', X2 = 'Conv0002';
  const record = (state) => ({ read: () => state, isLegacy: () => state === 'legacy', watch: () => ({ dispose() {} }),
    withLock: async (fn) => fn({ read: () => state, advance: () => ({ ok: true }) }) });
  const start = (state) => {
    let views = null;
    const b = boot(root, tmp, { config: { 'agentTower.notifications.enabled': false, 'agentTower.takeOverFromPlusExtensions': true },
      views: (host, o) => { views = require(path.join(root, 'src', 'views.js')).create(host, o); return views; },
      viewOptions: { listWaitMs: 40, refreshMs: 1e9, attentionWarmupMs: 0, attentionBatchMs: 10, switchRecord: record(state) } });
    return { b, views: () => views };
  };
  const conv = (sessionId, title) => ({ sessionId, title, cwd: '/w', lastActiveAt: 1000, running: true, state: 'idle', activity: 'stopped' });

  /* ── Legacy: Claude Code Plus keeps the supervisors ── */
  {
    const { b, views } = start('legacy');
    await wait(100);
    eq([typeof views()._parts.supervisors, views()._parts.supervisors().service(), b.control.state.context['agentTower.supervisorsKept']], ['function', null, undefined],
      'while the supervisors part is legacy, the window runs no supervisors and leaves the panel hidden');
    b.close();
  }

  /* ── With the take-over off: Agent Tower's where Claude Code Plus has no part in the supervisors ── */
  {
    const fs = require('fs');
    const startOff = (state) => {
      let views = null;
      const b = boot(root, tmp, { config: { 'agentTower.notifications.enabled': false },
        views: (host, o) => { views = require(path.join(root, 'src', 'views.js')).create(host, o); return views; },
        viewOptions: { listWaitMs: 40, refreshMs: 1e9, attentionWarmupMs: 0, attentionBatchMs: 10, switchRecord: record(state) } });
      return { b, views: () => views };
    };
    const free = startOff('agent-tower');
    await until(() => !!free.views()._parts.supervisors().service());
    eq(!!free.views()._parts.supervisors().service(), true,
      'with the take-over off and no table or extension of Claude Code Plus\'s, the window runs the supervisors as the switch record has them');
    free.b.close();
    const claudeData = require(path.join(root, 'chat', 'src', 'host', 'claude-data.js'));
    const old = claudeData.folder(process.env);
    fs.mkdirSync(old, { recursive: true });
    fs.writeFileSync(path.join(old, 'stewards.json'), '{}');
    const kept = startOff('agent-tower');
    await wait(150);
    eq(kept.views()._parts.supervisors().service(), null, 'while Claude Code Plus\'s table is on disk, the take-over off leaves the supervisors alone');
    kept.b.close();
    fs.unlinkSync(path.join(old, 'stewards.json'));
  }

  /* ── Agent Tower keeps them ── */
  {
    const { b, views } = start('agent-tower');
    const madeRequests = [];
    b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['supervise', 'messages', 'shows'],
      listConversations: async () => [conv(X1, 'Codex supervisor'), conv(X2, 'Port the parser')],
      shows: () => true, canDeliver: () => true,
      deliverAnswer: async () => ({ outcome: 'submitted' }),
      madeRequest: (...a) => { madeRequests.push(a); return true; } });
    const listen = b.api.onDidChangeAllConversations(() => {});
    await until(() => views()._parts.supervisors().service() && views()._parts.supervisors().service().sessions().length === 2);
    const sup = views()._parts.supervisors();
    const svc = sup.service();
    eq([!!svc, b.control.state.context['agentTower.supervisorsKept'], svc.dir], [true, true, path.join(b.home, 'supervisors')],
      'once the part is not legacy, the window runs the supervisors over Agent Tower\'s folder and shows the panel');
    const front = { sourceId: 'codex', sessionId: X1 };
    const m0 = viewModule.model(svc, front);
    eq([m0.why, m0.front.title, m0.groups.map((g) => [g.label, g.rows.map((r) => [r.title, r.ticked])])], ['', 'Codex supervisor', [['Codex', [['Port the parser', false]]]]],
      'with a conversation that can supervise in front, the panel lists the other open conversations by agent, none ticked');
    const f = views()._parts.focus;
    f.sourceId = 'codex'; f.sessionId = X1;
    await sup.view().act({ type: 'tick', key: `codex:${X2}`, on: true });
    const m1 = sup.view().model();
    eq([m1.count, m1.groups[0].rows[0].ticked, m1.groups[0].rows[0].role], [1, true, 'lead'], 'a tick in the panel puts the conversation on its list, and it leads it');
    eq([b.api.stewardsOf('codex', X2).map((s) => [s.sessionId, s.lead, s.title]), b.api.stewardOf('codex', X2)],
      [[[X1, true, 'Codex supervisor']], { sourceId: 'codex', sessionId: X1 }], 'the core\'s stewardsOf() and stewardOf() answer from Agent Tower\'s table');
    const html = viewModule.body(m1);
    eq([/<h2>Supervisor: Codex supervisor<\/h2>/.test(html), /data-key="codex:Conv0002" checked/.test(html), /<span class="role">Lead<\/span>/.test(html)], [true, true, true],
      'the panel draws the supervisor, the ticked row and its role');
    await sup.view().act({ type: 'switch', which: 'new', on: true });
    eq(!!svc.state().table[`codex:${X1}`].newSince, true, 'a switch in the panel turns New conversations on');

    /* A request of the supervisor this window shows. */
    const dir = svc.dir;
    const id = crypto.randomUUID();
    fs.writeFileSync(path.join(dir, 'relay', `${id}.v4.json`), JSON.stringify({ id, action: 'send', to: `codex:${X2}`, text: 'Run the tests.', at: Date.now(), seq: 1,
      steward: `codex:${X1}`, term: svc.state().leads[`codex:${X2}`].term, caller: `codex:${X1}`, via: 'tool',
      call: { tool: 'supervise_relay', text: 'Run the tests.', to: `codex:${X2}`, action: 'send', asked: false } }));
    await svc.take();
    await until(() => fs.existsSync(path.join(dir, 'relay', `${id}.result.json`)));
    const answer = JSON.parse(fs.readFileSync(path.join(dir, 'relay', `${id}.result.json`), 'utf8'));
    eq([answer.outcome, madeRequests.length && madeRequests[0].slice(0, 3)], ['submitted', [X1, 'relay', 'Run the tests.']],
      'a supervisor\'s request is confirmed by its source in this window and delivered through the core');
    await wait(3100);
    const entry = JSON.parse(fs.readFileSync(path.join(dir, 'windows', `${process.pid}.json`), 'utf8'));
    eq([entry.pid, entry.sessions.sort()], [process.pid, [`codex:${X1}`, `codex:${X2}`].sort()], 'the window writes the conversations it shows beside the table, by key');
    listen.dispose();
    b.close();
    eq(fs.existsSync(path.join(dir, 'windows', `${process.pid}.json`)), false, 'and takes its entry away when it closes');
  }
};
