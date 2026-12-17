// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A row's menu starts with Switch to Session for a conversation open in a VS Code window, and Resume Session for one
 * that is not, as the Claude Code panel's Sessions view has them: one row at a time, doing what a click on the row does.
 */
const fs = require('fs');
const path = require('path');

const DAY = 24 * 3600e3;

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const now0 = 400 * DAY;
  const now = () => now0;

  const { vscode, control } = fake.create({ trusted: true });
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('ws')) }];
  const calls = [];
  const conv = (id, o = {}) => Object.assign({ sessionId: id, title: id, cwd: '/w', running: false, activity: 'stopped', createdAt: now0 - 30 * DAY,
    lastActiveAt: now0 - DAY, lastReplyAt: now0 - DAY }, o);
  const s = { protocol: 1, id: 'codex', label: 'Codex', features: ['sessions'],
    sessions: [conv('here'), conv('closed'), conv('window', { elsewhere: [{ kind: 'vscode', label: 'the VS Code window "b"' }] }),
      conv('term', { elsewhere: [{ kind: 'terminal', label: 'terminal pts/1' }] })],
    listSessions: async () => ({ sessions: s.sessions, cursor: null }), onDidChangeSessions: new fake.EventEmitter().event,
    sessionActions: { open: ['tab', 'sidebar'], create: [], rename: false, delete: false, own: [] },
    runSessionAction: async (action, ids, args) => { calls.push([action, ids, args]); return { results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }; },
    sessionForTab: (t) => (t && t.input && t.input.sid) || null, reveal: async (id) => { calls.push(['reveal', [id]]); return true; } };
  const noOpen = { protocol: 1, id: 'other', label: 'Other', features: ['sessions'], sessions: [conv('shut')],
    listSessions: async () => ({ sessions: noOpen.sessions, cursor: null }), onDidChangeSessions: new fake.EventEmitter().event,
    sessionActions: { open: [], create: [], rename: false, delete: false, own: [] }, runSessionAction: async () => ({ results: [] }) };
  const entries = [{ id: 'codex', source: s }, { id: 'other', source: noOpen }];
  const shared = tmp('shared');
  const sent = [];
  const list = L.createSessionList({ vscode, registry: { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source }, trusted: () => true,
    memento: fake.memento(), globalMemento: fake.memento(), shared: (n) => path.join(shared, n), asksOf: () => 0,
    open: async (t) => { sent.push(t.sessionId); return 'sent'; }, settings: () => ({}) }, { now, since: now0 - 300 * DAY });
  control.setTabs([{ label: 'here', input: { sid: 'here' } }]);
  await list.refresh();

  const menu = list.model().menu;
  const item = (name) => menu.find((m) => m.name === name) || {};
  eq([menu.slice(0, 2).map((m) => [m.name, m.title, m.group, m.when])],
    [[['switchTo', 'Switch to Session', '1_open', 'row && single && opened'], ['resume', 'Resume Session', '1_open', 'row && single && !opened && canOpen']]],
    'the row menu starts with Switch to Session and Resume Session, in the Claude Code panel\'s words, for one row at a time');
  eq([item('openTab').group, menu.indexOf(item('openTab')) > menu.indexOf(item('resume'))], ['1_open', true], 'before Open in Tab, in the same part of the menu');
  /* As the Claude Code panel's Sessions view with several rows selected: an item for one conversation is left out, and
     an item for the selection keeps its title, with no count. */
  const holds = (when, c) => String(when || '').split('&&').map((p) => p.trim()).filter(Boolean).every((p) => (p.charAt(0) === '!' ? !c[p.slice(1)] : !!c[p]));
  const several = { row: true, renamable: true, own_fork: true, canOpen: true, canTab: true, canSidebar: true, chatOpen: true };
  eq([['openTab', 'openSidebar', 'openChat', 'rename', 'color', 'copyId'].map((n) => [n, holds(item(n).when, several), holds(item(n).when, { ...several, single: true })]),
    menu.filter((m) => m.when && m.when.startsWith('row')).filter((m) => /\{n\}|\d/.test(`${m.title} ${m.plural || ''}`)).map((m) => m.name),
    item('newGroupFrom').plural],
    [[['openTab', false, true], ['openSidebar', false, true], ['openChat', false, true], ['rename', false, true], ['color', false, true], ['copyId', false, true]], [], 'New Group from Conversations'],
    'with several rows selected the menu leaves out Open in Tab, Open in Sidebar, Open in Agent Tower Chat, Rename, Title Color and Copy Session ID, and its items carry no count');
  const ctx = Object.fromEntries(list.model().sections.filter((x) => x.key !== 'closed').flatMap((x) => x.rows).map((r) => [r.id, [r.ctx.opened, r.ctx.canOpen]]).sort((a, b) => a[0].localeCompare(b[0])));
  eq(ctx, { closed: [false, true], here: [true, true], shut: [false, false], term: [false, true], window: [true, true] },
    'open in this window or another VS Code window counts as open; one in a terminal does not; an agent that opens nothing from the list gets no Resume');

  await list.act('switchTo', ['["codex","here"]']);
  await list.act('switchTo', ['["codex","window"]']);
  await list.act('resume', ['["codex","closed"]']);
  eq([calls, sent], [[['reveal', ['here']], ['open', ['closed'], { where: 'tab' }]], ['window']],
    'Switch to Session brings it to the front here, or in the window that has it; Resume Session opens it as a click on its row does');

  const page = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8');
  eq([/const items = itemsFor\(\{ \.\.\.\(r\._row\.ctx \|\| \{\}\), single: keys\.length === 1 \}, keys\);/.test(page),
    /if \(model\.restricted && !\['openTab', 'openSidebar', 'switchTo', 'resume', 'markUnread', 'markRead'\]\.includes\(m\.name\)\) continue;/.test(page)], [true, true],
    'the page tells the menu whether one row is picked, and keeps both items in Restricted Mode, where opening is allowed');
  list.dispose();
};
