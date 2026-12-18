// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation's tab closed while its source is still being read (src/session-list.js noteTabs): the closing goes
 * into the machine's history as the tab closes, not once the refresh after it has read every source, which with
 * thousands of conversations takes seconds. A window reloaded in between lists it in Recently closed afterwards; the
 * refresh, once its source answers, does not note it again; a tab moved to another group, opened in the one it goes to
 * before it is closed in the one it leaves, is not a closing.
 */
const path = require('path');

const DAY = 24 * 3600e3;
const MIN = 60e3;
const X = '6d1e2f3a-0000-4000-8000-0000000000d1';
const Y = '6d1e2f3a-0000-4000-8000-0000000000d2';

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const H = require(path.join(root, 'src', 'closed-history.js'));
  const fs = require('fs');
  const { projectOf } = require(path.join(root, 'src', 'session-store.js'));
  const now0 = 600 * DAY;
  let clock = now0;
  const now = () => clock;
  const conv = (id, title) => ({ sessionId: id, title, cwd: '/w', running: false, activity: 'stopped', createdAt: now0 - 30 * DAY, lastActiveAt: now0 - DAY, lastReplyAt: now0 - DAY });
  const LISTED = [conv(X, 'Shared'), conv(Y, 'Other')];

  /* A window on `folder` whose stand-in source answers listSessions only once `gate.open()` is called while gate.held. */
  function windowOn(folder, shared) {
    const { vscode, control } = fake.create({ trusted: true });
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(folder) }];
    const entries = [];
    const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
    const host = { vscode, registry, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(), storageDir: '', say: () => {},
      shared: (name) => path.join(shared, name), asksOf: () => false, open: async () => 'sent', settings: () => ({}) };
    const ev = new fake.EventEmitter();
    const gate = { held: false, waiting: [], open() { this.held = false; for (const w of this.waiting.splice(0)) w(); } };
    const src = {
      protocol: 1, id: 'claude-code', label: 'Claude Code', features: ['sessions'], planDir: () => '',
      listSessions: async () => {
        if (gate.held) await new Promise((done) => gate.waiting.push(done));
        return { sessions: LISTED.map((c) => Object.assign({}, c)), cursor: null };
      },
      onDidChangeSessions: ev.event,
      sessionActions: { open: ['tab', 'sidebar'], create: [], rename: false, delete: false, own: [] },
      runSessionAction: async (action, ids) => ({ results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }),
      sessionForTab: (tab) => (tab && tab.input && tab.input.source === 'claude-code' ? tab.input.sid : null),
    };
    entries.push({ id: 'claude-code', source: src });
    const sl = L.createSessionList(host, { now, since: now0 - 300 * DAY });
    const tabs = (ids) => { control.setTabs(ids.length ? ids.map((id) => ({ label: id, input: { source: 'claude-code', sid: id } })) : [{ label: 'x', input: {} }], 0); control.fireTabs(); };
    return { sl, control, gate, ev, tabs };
  }
  const closedTitles = (w) => ((w.sl.model().sections.find((s) => s.key === 'closed') || { rows: [] }).rows).map((r) => r.title);
  const readHistory = (shared) => { try { return JSON.parse(fs.readFileSync(path.join(shared, 'session-list', H.FILE), 'utf8')).closed; } catch (_) { return null; } };
  const key = (id) => JSON.stringify(['claude-code', id]);

  {
    const shared = tmp('slow-closed-shared');
    const folder = tmp('slow-closed-ws');
    const a = windowOn(folder, shared);
    a.tabs([X, Y]);
    await a.sl.refresh();
    eq(readHistory(shared), null, 'two conversations open in tabs: nothing is closed yet');

    /* The source changes and is being read again, slowly, when X's tab closes. */
    a.gate.held = true;
    a.ev.fire({});
    const reading = a.sl.refresh();
    clock = now0 + MIN;
    a.tabs([Y]);
    eq(readHistory(shared), [{ k: key(X), at: now0 + MIN, where: 'tab', p: projectOf([folder], null).key }],
      'its tab closed while the source is still being read, the conversation is in the machine\'s history at once, with the time its tab closed');

    /* The window reloads before the source answers: a new list on the same shared folder. */
    a.sl.dispose();
    clock = now0 + 2 * MIN;
    const b = windowOn(folder, shared);
    b.tabs([Y]);
    await b.sl.refresh();
    eq(closedTitles(b), ['Shared'], 'after a reload in the meantime the window lists it in Recently closed');
    b.sl.dispose();
    a.gate.open();
    await reading;
    eq(readHistory(shared).filter((c) => c.k === key(X)).map((c) => c.at), [now0 + MIN], 'the refresh that was under way, once its source answers, does not note it again');
  }

  {
    const shared = tmp('slow-moved-shared');
    const folder = tmp('slow-moved-ws');
    const a = windowOn(folder, shared);
    a.tabs([X]);
    await a.sl.refresh();
    a.gate.held = true;
    a.ev.fire({});
    const reading = a.sl.refresh();
    /* Moved to another group: VS Code opens the tab in the group it goes to and then closes it in the one it leaves,
       the tabs changing twice. */
    const tab = { label: X, input: { source: 'claude-code', sid: X } };
    a.control.setTabs([tab, tab], 0);
    a.control.fireTabs();
    a.control.setTabs([tab], 0);
    a.control.fireTabs();
    eq(readHistory(shared), null, 'a tab moved to another group is not a closing');
    a.gate.open();
    await reading;
    eq([readHistory(shared), closedTitles(a)], [null, []], 'nor once the refresh under way has read its source');
    a.sl.dispose();
  }
};
