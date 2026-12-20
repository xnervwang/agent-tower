// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Temporary conversations that were open when VS Code closed (src/session-list.js checkTemps, TEMP_SETTLE_MS), for a
 * Claude Code, a Codex and an OpenCode source alike: the window going leaves each one open in the store, with no
 * closing or due time. When the project's window opens again, one whose tab comes back (VS Code restores it, or the
 * chat extension's record of the window's chat tabs opens it again) is open: no countdown starts, also once the
 * minute after the start is over, until that tab is closed, when the countdown starts and the window tells the user.
 * One whose tab does not come back waits about a minute after the start, then its countdown starts with no notice.
 */
const path = require('path');

const MIN = 60e3;
const DAY = 24 * 3600e3;

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const now0 = 400 * DAY;
  let clock = now0;
  const now = () => clock;
  const SOURCES = ['claude-code', 'codex', 'opencode'];
  const shared = tmp('shared');
  const folder = tmp('ws');

  function setup() {
    const { vscode, control } = fake.create({ trusted: true });
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(folder) }];
    const entries = [];
    const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
    const host = { vscode, registry, trusted: () => control.state.trusted, memento: fake.memento(), globalMemento: fake.memento(),
      shared: (name) => path.join(shared, name), asksOf: () => false, open: async () => 'sent', settings: () => ({ tempMinutes: 10 }) };
    return { vscode, control, entries, host };
  }
  /* A made-up source with two temporary conversations of its own, `<id>-back` and `<id>-gone`, both sent a message. */
  function source(id) {
    const ev = new fake.EventEmitter();
    const conv = (sid, title) => ({ sessionId: sid, title, cwd: '/w', activity: 'stopped', createdAt: now0, lastActiveAt: now0, lastUserAt: now0, lastReplyAt: now0 });
    const s = {
      protocol: 1, id, label: id, features: ['sessions', 'temporary'], calls: [],
      sessions: [conv(`${id}-back`, `${id} tab back`), conv(`${id}-gone`, `${id} tab gone`)],
      listSessions: async () => ({ sessions: s.sessions.slice(), cursor: null }),
      onDidChangeSessions: ev.event,
      sessionActions: { open: ['tab'], create: ['tab'], rename: true, delete: true, own: [] },
      runSessionAction: async (action, ids, args) => { s.calls.push([action, ids, args]); return { results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }; },
      sessionForTab: (tab) => (tab && tab.input && tab.input.source === id ? tab.input.sid : null),
      reveal: async () => true,
    };
    return s;
  }
  const tab = (src, sid) => ({ label: sid, input: { source: src, sid } });
  const times = (list, which) => SOURCES.map((src) => {
    const t = (list.store().record(src, `${src}-${which}`) || {}).temp;
    return t ? [t.closedAt, t.deleteAt] : null;
  });
  const closedNotices = (control) => control.state.said.filter((x) => /^Temporary conversation ".+" was closed\./.test(x.message)).map((x) => x.message.match(/"(.+?)"/)[1]).sort();

  /* ── The window that closes with them open ── */
  {
    const t = setup();
    for (const src of SOURCES) t.entries.push({ id: src, source: source(src) });
    const one = L.createSessionList(t.host, { now });
    await one.refresh();
    for (const src of SOURCES) for (const which of ['back', 'gone']) eq(one.addTemporary(src, `${src}-${which}`, { by: 'source' }).ok, true, `${src}: ${which} is registered as temporary`);
    t.control.setTabs(SOURCES.flatMap((src) => [tab(src, `${src}-back`), tab(src, `${src}-gone`)]), 0);
    await one.refresh({ relist: true });
    clock = now0 + 2 * MIN;
    await one.refresh();
    one.dispose();
    eq([times(one, 'back'), times(one, 'gone')], [SOURCES.map(() => [0, 0]), SOURCES.map(() => [0, 0])],
      'each agent\'s temporary conversations open in their tabs as the window goes are still open in the store: no closing or due time');
  }

  /* ── The project's window opens again ── */
  {
    clock = now0 + 30 * MIN;
    const start = clock;
    const t = setup();
    const srcs = SOURCES.map((src) => source(src));
    for (const s of srcs) t.entries.push({ id: s.id, source: s });
    const two = L.createSessionList(t.host, { now });
    await two.refresh();
    /* The tabs come back a moment after the start, as the record of the window's chat tabs opens them; the other tab
       of each agent does not come back. */
    clock = start + 1000;
    t.control.setTabs(SOURCES.map((src) => tab(src, `${src}-back`)), 0);
    await two.refresh({ relist: true });
    clock = start + 30e3;
    await two.refresh();
    eq([times(two, 'back'), times(two, 'gone')], [SOURCES.map(() => [0, 0]), SOURCES.map(() => [0, 0])],
      'half a minute after the start no countdown has started: neither for a conversation whose tab is back nor for one whose tab is not');
    clock = start + L.TEMP_SETTLE_MS + 5000;
    const at = clock;
    await two.refresh();
    eq(times(two, 'back'), SOURCES.map(() => [0, 0]), 'once the minute after the start is over, a conversation whose tab is back is still open, for every agent: no countdown');
    eq(times(two, 'gone'), SOURCES.map(() => [at, at + 10 * MIN]), 'and the countdown of one whose tab did not come back starts then, for every agent');
    eq(closedNotices(t.control), [], 'with no notice for those, which this window did not show');
    eq(SOURCES.map((src) => two.isTemporary(src, `${src}-back`)), [true, true, true], 'the conversations whose tabs are back are still temporary');
    clock = at + 2 * MIN;
    const shut = clock;
    t.control.setTabs([], 0);
    await two.refresh();
    eq(times(two, 'back'), SOURCES.map(() => [shut, shut + 10 * MIN]), 'closing a tab that came back starts that conversation\'s countdown, for every agent');
    eq(closedNotices(t.control), SOURCES.map((src) => `${src} tab back`).sort(), 'and this window, which showed it, tells the user each one was closed');
    eq(srcs.map((s) => s.calls.filter((c) => c[0] === 'delete').length), [0, 0, 0], 'nothing is deleted before a due time');
    two.dispose();
  }
};
