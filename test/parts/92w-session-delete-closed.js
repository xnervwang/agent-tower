// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Delete... on any conversation of the list, archived or not, as the Claude Code panel's Sessions view has it: a
 * confirmation in that panel's words, with "Claude" replaced by the agent's name for Codex and OpenCode, and for one
 * that something has open, that panel's "Can't delete ... yet" in place of the confirmation. Pinned conversations keep
 * no Delete..., as before.
 */
const path = require('path');

const DAY = 24 * 3600e3;

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const R = require(path.join(root, 'src', 'session-rules.js'));
  const now0 = 400 * DAY;
  const now = () => now0;

  eq([R.deleteBlocker({ title: 'x', archived: false }), R.deleteBlocker({ title: 'x', archived: false, pinned: true })], ['', 'it is pinned'],
    'a conversation need not be archived to be deleted; a pinned one still cannot be');

  function setup() {
    const { vscode, control } = fake.create({ trusted: true });
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('ws')) }];
    const entries = [];
    const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null };
    const shared = tmp('shared');
    const host = { vscode, registry, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(),
      shared: (name) => path.join(shared, name), asksOf: () => 0, open: async () => 'nowhere', settings: () => ({}) };
    const asked = [];
    const warnOf = vscode.window.showWarningMessage;
    vscode.window.showWarningMessage = (msg, ...rest) => {
      const o = rest.find((x) => x && typeof x === 'object');
      if (o && o.modal) asked.push([msg, o.detail, rest.filter((x) => typeof x === 'string')]);
      return warnOf(msg, ...rest);
    };
    return { vscode, control, entries, host, asked };
  }
  function source(id, list, label = id) {
    const s = { protocol: 1, id, label, features: ['sessions'], sessions: list, calls: [],
      listSessions: async () => ({ sessions: s.sessions, cursor: null }),
      onDidChangeSessions: new fake.EventEmitter().event,
      sessionActions: { open: ['tab'], create: ['tab'], rename: true, delete: true, own: [] },
      runSessionAction: async (action, ids) => { s.calls.push([action, ids]); if (action === 'delete') s.sessions = s.sessions.filter((x) => !ids.includes(x.sessionId));
        return { results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }; },
      describeDeletion: async (ids) => ids.map((x) => ({ sessionId: x, what: `the file of ${x}` })),
      sessionForTab: (t) => (t && t.input && t.input.source === id ? t.input.sid : null) };
    return s;
  }
  const conv = (id, o = {}) => Object.assign({ sessionId: id, title: id, cwd: '/w', running: false, activity: 'stopped', createdAt: now0 - 30 * DAY,
    lastActiveAt: now0 - DAY, lastReplyAt: now0 - DAY }, o);
  const DETAIL_ONE = (who) => `This removes it from this computer. You can’t undo this. Files that ${who} changed stay as they are.`;

  /* ── The menu ── */
  {
    const t = setup();
    const codex = source('codex', [conv('a', { title: 'Closed' }), conv('p', { title: 'Pinned' }), conv('h', { title: 'Here' })], 'Codex');
    const plain = source('nodel', [conv('n', { title: 'No delete' })], 'Other');
    plain.sessionActions = { open: ['tab'], create: [], rename: false, delete: false, own: [] };
    t.entries.push({ id: 'codex', source: codex }, { id: 'nodel', source: plain });
    const list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY });
    await list.refresh();
    list.store().pin([['codex', 'p']], true); list.store().flush();
    t.control.setTabs([{ label: 'Here', input: { source: 'codex', sid: 'h' } }]);
    await list.refresh();
    const item = list.model().menu.find((m) => m.name === 'delete') || {};
    const rows = Object.fromEntries(list.model().sections.flatMap((s) => s.rows).map((r) => [r.id, r]));
    eq([item.when, item.rows, rows.a.deletable, rows.p.deletable, rows.h.deletable, rows.n.deletable], ['row', 'deletable', true, false, true, false],
      'Delete... is on the menu of a conversation that is not archived too, and of one open here, which is then told why it waits; not on a pinned one, nor where the agent cannot delete');
    list.dispose();
  }

  /* ── The confirmation ── */
  {
    const t = setup();
    const claude = source('claude-code', [conv('c', { title: 'Claude one' })], 'Claude Code');
    const codex = source('codex', [conv('a', { title: 'Old' }), conv('b', { title: '  Spaced   out   title  ' }),
      conv('long', { title: 'A very long conversation title that goes on well past the sixty characters the dialog keeps' })], 'Codex');
    const opencode = source('opencode', [conv('o', { title: 'OpenCode one' })], 'OpenCode');
    t.entries.push({ id: 'claude-code', source: claude }, { id: 'codex', source: codex }, { id: 'opencode', source: opencode });
    const list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY });
    await list.refresh();
    t.control.answer('Delete “', 'Delete');
    t.control.answer('Delete 2', 'Delete');
    t.control.answer('Delete 3', 'Delete');
    await list.act('delete', ['["codex","a"]']);
    eq([t.asked[0], codex.calls.pop()], [['Delete “Old”?', `${DETAIL_ONE('Codex')}\n\nCodex: the file of a`, ['Delete']], ['delete', ['a']]],
      'a closed conversation that is not archived is deleted after the Claude Code panel\'s confirmation, with Codex named where it says Claude, and what goes');
    await list.act('delete', ['["claude-code","c"]']);
    eq(t.asked[1].slice(0, 2), ['Delete “Claude one”?', `${DETAIL_ONE('Claude')}\n\nClaude Code: the file of c`], 'for a Claude Code conversation it says Claude, as that panel does');
    await list.act('delete', ['["codex","long"]']);
    eq(t.asked[2][0], 'Delete “A very long conversation title that goes on well past the…”?', 'a long title is cut at a word to at most 60 characters, with an ellipsis');
    await list.refresh();
    await list.act('delete', ['["codex","b"]', '["opencode","o"]']);
    eq(t.asked[3].slice(0, 2), ['Delete 2 conversations?',
      'This removes them from this computer. You can’t undo this. Files that Codex and OpenCode changed stay as they are.\n\n“Spaced out title” (Codex): the file of b\n“OpenCode one” (OpenCode): the file of o'],
    'several conversations: counted, each agent named once, and each conversation listed with what goes');
    eq([codex.calls.pop(), opencode.calls.pop()], [['delete', ['b']], ['delete', ['o']]], 'and each agent deletes its own');
    list.dispose();
  }

  /* ── One that something has open ── */
  {
    const t = setup();
    const codex = source('codex', [conv('h', { title: 'Open here' }), conv('t', { title: 'In a terminal', elsewhere: [{ kind: 'terminal', label: 'terminal pts/1' }] }),
      conv('w', { title: 'In a window', elsewhere: [{ kind: 'vscode', label: 'the VS Code window "proj-b"' }] }),
      conv('d', { title: 'In the app', elsewhere: [{ kind: 'desktop', label: 'Claude Desktop' }] }),
      conv('r', { title: 'Still running', live: true, running: true, activity: 'working' }), conv('f', { title: 'Free' })], 'Codex');
    t.entries.push({ id: 'codex', source: codex });
    const list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY });
    t.control.setTabs([{ label: 'Open here', input: { source: 'codex', sid: 'h' } }]);
    await list.refresh();
    for (const id of ['h', 't', 'w', 'd', 'r']) await list.act('delete', [JSON.stringify(['codex', id])]);
    eq(t.asked.map((a) => a.slice(0, 3)), [
      ['Can’t delete “Open here” yet', 'A chat has it open. Close that chat, or start a new session there.', []],
      ['Can’t delete “In a terminal” yet', 'It’s open in a terminal. Close it there first.', []],
      ['Can’t delete “In a window” yet', 'It’s open in the VS Code window "proj-b". Close it there first.', []],
      ['Can’t delete “In the app” yet', 'It’s open in Claude Desktop. Archive it there first.', []],
      ['Can’t delete “Still running” yet', 'It’s still running. Delete it once it stops.', []]],
    'one open here, in a terminal, in another window or in Claude Desktop, or still running, gets the panel\'s "Can\'t delete ... yet" with only OK, and no confirmation');
    t.asked.length = 0;
    await list.act('delete', ['["codex","f"]', '["codex","h"]']);
    eq([t.asked.map((a) => a[0]), codex.calls.filter((c) => c[0] === 'delete')], [['Can’t delete “Open here” yet'], []],
      'when any conversation picked is open, as in that panel, nothing is deleted');
    list.dispose();
  }
};
