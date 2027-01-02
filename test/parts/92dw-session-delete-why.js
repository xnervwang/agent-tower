// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A source that deletes conversations but cannot now, saying why (sessionActions `deleteWhy`, as Antigravity's while
 * its agy is older than 1.5.19): its rows keep Delete..., which deletes nothing and says why without asking first, with
 * How to Update where an update of the program takes the reason away (src/engines/registry.js updateDocOf); the list
 * deletes none of its archived conversations on its own, and their hover says why instead of counting down; its New
 * bar's hourglass says why it starts no temporary conversation. Once it can, all of that is as for any other source.
 * src/session-list.js capsOf, remove, notDeleted, sweep; src/session-rules.js deletionOf.
 */
const path = require('path');

const DAY = 24 * 3600e3;
const WHY = 'Antigravity CLI 1.5.18 cannot delete conversations; update it to 1.5.19 or later';
const UPDATE_DOC = 'https://github.com/xnervwang/agent-tower/blob/main/docs/antigravity-setup.md#update-antigravity-cli';

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const R = require(path.join(root, 'src', 'session-rules.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const now0 = 400 * DAY;

  /* ── The rule ── */
  const row = { archived: true, archivedAt: now0 - 60 * DAY, lastActiveAt: now0 - 70 * DAY };
  eq(R.deletionOf(row, { days: 90, now: now0, refused: WHY }), { left: '', soon: false, hover: `Not deleted automatically: ${WHY}` },
    'an archived row whose source cannot delete now: no countdown, and the hover says why');
  eq(R.deletionOf({ ...row, archivedAt: now0 - 95 * DAY }, { days: 90, now: now0, refused: WHY }).hover, `Not deleted automatically: ${WHY}`,
    'nor once it is past due');
  eq(R.deletionOf(row, { days: 90, now: now0, refused: '' }).left, '30d', 'with no reason it counts down as before');

  /* ── The list ── */
  function setup(why) {
    const { vscode, control } = fake.create({ trusted: true });
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp(`ws-why-${why ? 1 : 0}`)) }];
    const said = [];
    const calls = [];
    const swept = [];
    const conv = (id) => ({ sessionId: id, title: id, cwd: '/w', running: false, activity: 'stopped', createdAt: now0 - 300 * DAY, lastActiveAt: now0 - 200 * DAY, lastReplyAt: now0 - 200 * DAY });
    const src = { protocol: 1, id: 'antigravity', label: 'Antigravity', features: ['sessions', 'sessionImport'], planDir: () => '',
      listSessions: async () => ({ sessions: [conv('past'), conv('later'), { ...conv('stale'), lastReplyAt: 0 }], cursor: null }), onDidChangeSessions: new fake.EventEmitter().event,
      sessionActions: { open: ['tab'], create: ['tab'], rename: false, delete: true, ...(why ? { deleteWhy: why } : {}), own: [] },
      runSessionAction: async (a, ids) => { calls.push([a, ...ids]); return { results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }; },
      importSessions: async () => ({ archived: [{ sessionId: 'past', at: now0 - 95 * DAY }, { sessionId: 'later', at: now0 - 60 * DAY }], groups: [], pinned: [], colors: {} }) };
    const entries = [{ id: 'antigravity', source: src }];
    const shared = tmp(`shared-why-${why ? 1 : 0}`);
    const list = L.createSessionList({ vscode, registry: { entries, get: () => src, entry: () => entries[0] }, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(),
      shared: (n) => path.join(shared, n), asksOf: () => 0, open: async () => 'nowhere', settings: () => ({ archiveAfterDays: 30 }), say: (l) => said.push(l), swept: (x) => swept.push(x) }, { now: () => now0, since: now0 - 300 * DAY });
    control.answer('Delete', 'Delete');
    return { control, list, said, calls, swept };
  }
  const rowsOf = (list) => Object.fromEntries(list.model().sections.flatMap((s) => s.rows).map((r) => [r.id, r]));

  /* ── How to Update: the reasons that an update of the program takes away ── */
  const reg = require(path.join(root, 'src', 'engines', 'registry.js'));
  eq([reg.updateDocOf('antigravity', WHY), reg.updateDocOf('antigravity', reg.deleteRefusal('antigravity', null)),
    reg.updateDocOf('antigravity', reg.deleteRefusal('antigravity', false)), reg.updateDocOf('antigravity', 'Antigravity CLI could not delete it: it exited with code 1'),
    reg.updateDocOf('claude', WHY), reg.updateDocOf('antigravity', ''), reg.updateDocOf('antigravity', reg.deleteRefusal('antigravity', '1.5.19'))],
  [UPDATE_DOC, UPDATE_DOC, '', '', '', '', ''],
  'an agy older than 1.5.19, or one whose version could not be read, has the manual\'s section on updating it; no agy found, agy failing, another agent or no reason has none');

  {
    const { control, list, said, calls, swept } = setup(WHY);
    control.answer('Couldn’t delete', 'How to Update');
    await list.refresh();
    const r = rowsOf(list);
    eq([r.past.deletable, r.later.deletable, r.past.due, r.later.due], [true, true, false, false], 'its rows keep Delete..., and count nothing down');
    eq([r.past.hover.split('\n').includes(`Not deleted automatically: ${WHY}`), r.later.hover.split('\n').includes(`Not deleted automatically: ${WHY}`)], [true, true],
      'the hover of each archived row says why it is not deleted');
    await list.act('delete', ['["antigravity","later"]']);
    const refusedNotices = control.state.said.filter((x) => x.kind === 'error');
    eq([control.state.said.filter((x) => /^Delete /.test(x.message)).length, calls.filter((c) => c[0] === 'delete'),
      refusedNotices.map((x) => x.message), refusedNotices.map((x) => x.buttons)],
    [0, [], [`Couldn’t delete “later”: ${WHY}`], [['How to Update']]], 'Delete... asks nothing, deletes nothing and says why, with How to Update');
    await new Promise((res) => setImmediate(res));
    eq(control.state.external, [UPDATE_DOC], 'How to Update opens the manual\'s section on updating Antigravity CLI, as the warning about an old agy does');
    /* The list sweeps once it has listed; this one comes after the hour that pass started. */
    await list.sweep({ now: true });
    eq([calls.filter((c) => c[0] === 'delete'), said.some((l) => l.includes(`left alone "past" (${WHY})`))], [[], true],
      'the list deletes none of its archived conversations on its own, and its log says why the due one was left');
    eq([swept.length > 0, swept.every((x) => x.archived >= 1 && x.deleted === 0 && x.refused === 0)], [true, true],
      'the notification of the pass that archived another counts none of them as refused: nothing was asked to delete them');
    const bar = (list.model().sources || []).find((x) => x.id === 'antigravity') || {};
    eq([bar.temporary, bar.temporaryWhy], [false, WHY], 'its New bar starts no temporary conversation and says why');
    /* What the view posts its page (src/session-list-view.js pageModel), whose hourglass tooltip says the reason. */
    const V = require(path.join(root, 'src', 'session-list-view.js'));
    const page = new V.SessionListView(control.vscode || fake.create({ trusted: true }).vscode, { list, extensionUri: { fsPath: '/ext', path: '/ext', scheme: 'file', toString: () => 'file:///ext' } }).pageModel();
    eq(((page.sources || []).find((x) => x.id === 'antigravity') || {}).temporaryWhy, WHY, 'and the view passes the reason on to its page');
    list.dispose();
  }
  {
    const { list, calls } = setup('');
    await list.refresh();
    const r = rowsOf(list);
    eq([r.later.due, r.later.time], [true, '30d left'], 'once it can delete, an archived row counts down again');
    await list.sweep({ now: true });
    eq(calls.filter((c) => c[0] === 'delete'), [['delete', 'past']], 'and the list deletes the one past due on its own');
    list.dispose();
  }
};
