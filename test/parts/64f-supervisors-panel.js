// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Supervisor panel's model (src/supervisors/view.js): besides the conversations a window shows, it lists those no
 * window shows, after them and the most recent first, each with how long ago it was active, and they can be ticked.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const view = require(path.join(root, 'src', 'supervisors', 'view.js'));
  const NOW = Date.UTC(2026, 11, 1, 12, 0, 0);
  const conv = (id, title, open, minutesAgo, extra = {}) => ({ key: `codex:${id}`, sourceId: 'codex', sessionId: id, label: 'Codex', title, open,
    activity: 'stopped', lastActiveAt: minutesAgo === null ? 0 : NOW - minutesAgo * 60000, supervises: true, ...extra });
  const list = [conv('S1', 'Lead desk', true, 0), conv('A1', 'Zeta open', true, 1, { activity: 'working' }), conv('A2', 'Alpha open', true, 50),
    conv('C1', 'Old one', false, 3 * 24 * 60), conv('C2', 'Recent one', false, 5), conv('C3', 'Hours ago', false, 125), conv('C4', 'No time', false, null)];
  const tableOf = (manages) => ({ 'codex:S1': { manages, names: {}, all: false } });
  const svc = (manages) => ({ sessions: () => list, titleOf: (k) => (list.find((c) => c.key === k) || {}).title || '', roomOf: () => [],
    state: () => ({ table: tableOf(manages), leads: {} }), now: () => NOW });
  const m = view.model(svc([]), { sourceId: 'codex', sessionId: 'S1' });
  eq(m.groups.map((g) => [g.label, g.rows.map((r) => [r.title, r.open, r.ago, r.dot])]), [['Codex', [
    ['Alpha open', true, '50m ago', ''], ['Zeta open', true, '1m ago', 'working'],
    ['Recent one', false, '5m ago', ''], ['Hours ago', false, '2h ago', ''], ['Old one', false, '3d ago', ''], ['No time', false, '', ''],
  ]]], 'the open ones first by title, then the ones no window shows, the most recent first, each with how long ago');
  const ticked = view.model(svc(['codex:C1']), { sourceId: 'codex', sessionId: 'S1' });
  eq([ticked.groups[0].rows[0].title, ticked.groups[0].rows[0].ticked, ticked.closed], ['Old one', true, 1], 'a ticked one comes first, and counts as not open');
  const html = view.body(m);
  eq([/Recent one<\/a> <span class="dim">not open · 5m ago<\/span>/.test(html), /data-key="codex:C2"(?![^>]*disabled)/.test(html),
    /Alpha open<\/a> <span class="dim">50m ago<\/span>/.test(html), /data-open="codex:C2"/.test(html)], [true, true, true, true],
    'a row says when it was active, and not open for one no window shows; its box can be ticked and its title opens it');
  list.push(conv('U1', 'Unread one', true, 2, { unseen: true }));
  const unreadHtml = view.body(view.model(svc([]), { sourceId: 'codex', sessionId: 'S1' }));
  eq([/data-open="codex:U1"[^>]*>Unread one<\/a> <span class="env"[^>]*>📩<\/span>/.test(unreadHtml), (unreadHtml.match(/📩/g) || []).length], [true, 1],
    'a row with a reply the user has not seen has an envelope after its title');
  list.pop();
  const opened = [];
  const panel = view.create({ vscode: { commands: { executeCommand: async (...a) => { opened.push(a); } } }, front: () => ({ sourceId: 'codex', sessionId: 'S1' }), service: () => svc([]) });
  await panel.act({ type: 'open', key: 'codex:C2' });
  await panel.act({ type: 'open', key: 'codex:nothere' });
  eq(opened, [['agentTower.openConversation', { sourceId: 'codex', sessionId: 'C2', title: 'Recent one' }]], 'a click on a title opens that conversation, and only one the panel lists');
  const picked = [];
  const acting = { ...svc([]), panel: { selectAll: async (me, keys) => { picked.push(me, keys); } } };
  await view.create({ vscode: null, front: () => ({ sourceId: 'codex', sessionId: 'S1' }), service: () => acting }).act({ type: 'selectAll' });
  eq(picked, ['codex:S1', ['codex:A2', 'codex:A1']], 'Select all ticks the rows a window shows, not the others listed');
  eq(/Agent Tower lists no other conversation/.test(view.body(view.model({ ...svc([]), sessions: () => [list[0]] }, { sourceId: 'codex', sessionId: 'S1' }))), true,
    'with no other conversation it says so');

  /* A managed conversation a window shows says what it is doing and when, and a reply not read yet puts the envelope
     after its title, in the theme's form, as Claude Code Plus's panel does. */
  const unread = list.map((c) => (c.key === 'codex:A2' ? { ...c, unseen: true } : c));
  const both = view.model({ ...svc(['codex:A1', 'codex:A2']), sessions: () => unread }, { sourceId: 'codex', sessionId: 'S1' }, { envelope: '✉︎' });
  const rows = Object.fromEntries(both.groups[0].rows.map((r) => [r.title, [r.state, r.unseen]]));
  eq([rows['Zeta open'], rows['Alpha open'], rows['Recent one']], [['working', false], ['finished, not read yet', true], ['', false]],
    'the state of each managed open one, and which has a reply not read yet');
  const shown = view.body(both);
  eq([/Alpha open<\/a> <span class="env" title="Reply not read yet"[^>]*>✉︎<\/span> <span class="dim">finished, not read yet · 50m ago<\/span>/.test(shown),
    /Zeta open<\/a> <span class="dim">working · 1m ago<\/span>/.test(shown), /Hours ago<\/a> <span class="dim">not open · 2h ago<\/span>/.test(shown)],
  [true, true, true], 'the row: title, envelope, then what it is doing and how long ago');
};
