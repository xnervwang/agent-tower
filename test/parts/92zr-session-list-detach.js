// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A source taken out of the registry (src/session-list.js detach, src/session-list-host.js detach): the list lets go of
 * the listeners it hung on that source, so a source registered again under the same id has one set, not one more set
 * for each time; the old source's late events no longer reach the list, and the list's dispose lets go of the rest.
 * The lines under the New bar (src/page/session-list-page.js drawTop) are made again only when what they show changes,
 * so a model that changes something else leaves their buttons, and a click or the focus on one, as they are.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const { vscode } = fake.create({ trusted: true });
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file('/w') }];
  const entries = [];
  const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
  const host = { vscode, registry, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(), storageDir: '', say: () => {},
    shared: (name) => path.join(tmp('session-list-detach'), name), asksOf: () => 0, open: async () => 'sent', settings: () => ({ archiveAfterDays: 0, deleteArchived: false }) };
  /* A stand-in source with its own emitters, one for each event the list listens to on every source. */
  const sourceOf = () => {
    const ev = { sessions: new fake.EventEmitter(), focus: new fake.EventEmitter(), account: new fake.EventEmitter() };
    const src = { protocol: 1, id: 'codex', label: 'Codex', features: ['sessions'], planDir: () => '',
      listSessions: async () => ({ sessions: [], cursor: null }), onDidChangeSessions: ev.sessions.event, onDidFocus: ev.focus.event,
      onDidChangeAccountInfo: ev.account.event, sessionActions: { open: ['tab'], create: [], rename: false, delete: false, own: [] },
      runSessionAction: async (action, ids) => ({ results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }), sessionForTab: () => null };
    return { src, ev, hung: () => ev.sessions.listeners.size + ev.focus.listeners.size + ev.account.listeners.size };
  };
  const sl = L.createSessionList(host, { now: () => 700 * 24 * 3600e3, pageMs: 5 });
  try {
    const one = sourceOf();
    const first = { id: 'codex', source: one.src };
    entries.push(first);
    sl.schedule(0);
    eq(one.hung(), 3, 'a source registered has the list listening to its sessions, its focus and its account');
    entries.splice(entries.indexOf(first), 1);
    sl.detach(first);
    eq(one.hung(), 0, 'taken out of the registry, it has none of the list\'s listeners left');
    const two = sourceOf();
    const second = { id: 'codex', source: two.src };
    entries.push(second);
    sl.schedule(0);
    eq([one.hung(), two.hung()], [0, 3], 'the same id registered again: the new source has one set of listeners, the old one none');
    entries.splice(entries.indexOf(second), 1);
    sl.detach(second);
    entries.push(second);
    sl.schedule(0);
    eq(two.hung(), 3, 'taken out and registered again, the same source has one set again, not two');
    sl.dispose();
    eq([one.hung(), two.hung()], [0, 0], 'the list let go has no listener left on any source');
  } finally {
    try { sl.dispose(); } catch (_) { /* disposed above */ }
  }

  const hostSrc = fs.readFileSync(path.join(root, 'src', 'session-list-host.js'), 'utf8');
  eq(/\n {4}detach: \(entry\) => list\.detach\(entry\),\n/.test(hostSrc), true,
    'the window hands the list the source it takes out of the registry, rather than only asking for a refresh');

  const page = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8');
  const top = page.slice(page.indexOf('function drawTop() {'), page.indexOf('notes.replaceChildren(...lines);'));
  eq([/const sig = JSON\.stringify\(\[\(model\.problems \|\| \[\]\)\.map\(\(p\) => p\.text\),/.test(top),
    /\(model\.notices \|\| \[\]\)\.map\(\(n\) => \[n\.id, label\(n\.id\), n\.text, \(n\.actions \|\| \[\]\)\.map\(\(a\) => \[a\.label, a\.i\]\)\]\)/.test(top),
    /\(model\.temps \|\| \[\]\)\.map\(\(c\) => \[c\.key, c\.text\]\), !!model\.restricted, light\(\), logos \? logos\.version : 0\]\);/.test(top),
    /if \(notes\._sig === sig\) return;\s*notes\._sig = sig;\s*const lines = /.test(top)], [true, true, true, true],
  'the lines under the New bar are drawn again only when their problems, notices, countdowns, Restricted Mode line, theme or icons change');
};
