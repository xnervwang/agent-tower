// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A source that keeps temporary conversations but cannot delete its conversations now, saying why (sessionActions
 * `deleteWhy`, as Antigravity's while its agy is older than 1.5.19): none of its conversations becomes temporary, since
 * one could not be deleted once closed. Its rows offer no Make Temporary..., which does nothing when asked, and
 * addTemporary() (a supervisor's new conversation, src/supervisors/window.js) is refused with that reason. Once it can
 * delete, both are as for any other source; a source that keeps no temporary conversations is refused as before.
 * src/sources.js temporaryWhy; src/session-list.js canTemp, addTemporary.
 */
const path = require('path');

const DAY = 24 * 3600e3;
const WHY = 'Antigravity CLI 1.5.18 cannot delete conversations; update it to 1.5.19 or later';

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const now0 = 400 * DAY;

  function setup(why, features = ['sessions', 'temporary']) {
    const { vscode, control } = fake.create({ trusted: true });
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp(`ws-temp-why-${why ? 1 : 0}`)) }];
    const conv = (id) => ({ sessionId: id, title: id, cwd: '/w', activity: 'stopped', createdAt: now0 - DAY, lastActiveAt: now0 - DAY, lastReplyAt: now0 - DAY });
    const src = { protocol: 1, id: 'antigravity', label: 'Antigravity', features, planDir: () => '',
      listSessions: async () => ({ sessions: [conv('open-one')], cursor: null }), onDidChangeSessions: new fake.EventEmitter().event,
      sessionActions: { open: ['tab'], create: ['tab'], temporary: why ? [] : ['tab'], rename: false, delete: true, ...(why ? { deleteWhy: why } : {}), own: [] },
      runSessionAction: async (a, ids) => ({ results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }),
      sessionForTab: (tab) => (tab && tab.input && tab.input.source === 'antigravity' ? tab.input.sid : null),
      reveal: async () => true };
    const entries = [{ id: 'antigravity', source: src }];
    const shared = tmp(`shared-temp-why-${why ? 1 : 0}-${features.length}`);
    const list = L.createSessionList({ vscode, registry: { entries, get: () => src, entry: () => entries[0] }, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(),
      shared: (n) => path.join(shared, n), asksOf: () => 0, open: async () => 'nowhere', settings: () => ({ tempMinutes: 10 }) }, { now: () => now0 });
    control.setTabs([{ label: 'open-one', input: { source: 'antigravity', sid: 'open-one' } }], 0);
    return { control, list, src };
  }
  const rowOf = (list) => list.model().sections.flatMap((s) => s.rows).find((r) => r.id === 'open-one');
  /* The reason src/sources.js temporaryWhy gives for the source, which the list and src/supervisors/window.js go by. */
  const S = require(path.join(root, 'src', 'sources.js'));
  const whyOf = (src) => (typeof S.temporaryWhy === 'function' ? S.temporaryWhy(src) : 'no temporaryWhy');

  {
    const { control, list, src } = setup(WHY);
    await list.refresh();
    const r = rowOf(list);
    control.answer('Make "open-one" temporary?', 'Make Temporary');
    eq([whyOf(src), r && r.ctx.tempable, await list.act('makeTemp', ['["antigravity","open-one"]']), list.isTemporary('antigravity', 'open-one')],
      [WHY, false, 'nothing', false], 'a conversation open here offers no Make Temporary..., and asking for it makes nothing temporary');
    eq([list.addTemporary('antigravity', 'brand-new', { by: 'supervisor' }), list.isTemporary('antigravity', 'brand-new')],
      [{ ok: false, reason: `Antigravity cannot start temporary conversations: ${WHY}` }, false], 'and a new one is not registered as temporary, with the reason');
    list.dispose();
  }
  {
    const { control, list, src } = setup('');
    await list.refresh();
    const r = rowOf(list);
    eq([whyOf(src), r && r.ctx.tempable], ['', true], 'once it can delete, the row offers Make Temporary...');
    control.answer('Make "open-one" temporary?', 'Make Temporary');
    eq([await list.act('makeTemp', ['["antigravity","open-one"]']), list.isTemporary('antigravity', 'open-one'), list.addTemporary('antigravity', 'brand-new', { by: 'supervisor' }).ok],
      ['done', true, true], 'and it and a new one become temporary');
    list.dispose();
  }
  {
    const { list, src } = setup(WHY, ['sessions']);
    await list.refresh();
    eq([whyOf(src), list.addTemporary('antigravity', 'brand-new', { by: 'supervisor' }).reason], ['', 'that agent has no temporary conversations'],
      'a source that keeps no temporary conversations is refused as before');
    list.dispose();
  }
};
