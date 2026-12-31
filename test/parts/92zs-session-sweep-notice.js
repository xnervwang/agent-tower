// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The notification of what the session list archived and deleted on its own (src/session-list.js sweep,
 * src/sweep-words.js, src/attention.js announce, src/views.js): what a pass reports, and nothing for a pass that
 * archived and deleted none; the words for archived, deleted, both, and what an agent did not delete; one notification
 * on this machine, in the focused window of the project, none in another window then or once it gets the focus, kept
 * while no window of the project has the focus and shown once one gets it, the passes kept so told as one; and its
 * Show Archived, which opens Archived sessions in the list. Every wait is for the event, with a deadline.
 */
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

const DAY = 24 * 3600e3;

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  /* Each block runs on its own, so that one that throws, as on a build without these files, fails alone. */
  const block = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name}: ${(e && e.stack) || e}`); } };
  const need = (file) => require(path.join(root, file));
  const fake = need('test/fake-vscode.js');

  /* ── what a pass reports ── */
  await block('what a pass reports', async () => {
    const L = need('src/session-list.js');
    const now0 = 400 * DAY;
    let clock = now0;
    const now = () => clock;
    const setup = () => {
      clock = now0;
      const { vscode, control } = fake.create({ trusted: true });
      vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('ws')) }];
      const entries = [];
      const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
      const reports = [];
      const host = { vscode, registry, trusted: () => control.state.trusted, memento: fake.memento(), globalMemento: fake.memento(),
        shared: (() => { const s = tmp('shared'); return (name) => path.join(s, name); })(), asksOf: () => 0, open: async () => 'sent',
        settings: () => ({}), swept: (d) => reports.push(d) };
      return { vscode, control, entries, host, reports };
    };
    const source = (list, refuse = []) => {
      const ev = new fake.EventEmitter();
      const s = { protocol: 1, id: 'codex', label: 'Codex', features: ['sessions', 'sessionSeen'], sessions: list, calls: [],
        listSessions: async ({ cursor, limit }) => { const from = cursor ? Number(cursor) : 0; return { sessions: s.sessions.slice(from, from + limit), cursor: null }; },
        onDidChangeSessions: ev.event, noteSeen: () => {},
        sessionActions: { open: ['tab'], create: [], rename: true, delete: true, own: [] },
        runSessionAction: async (action, ids) => {
          s.calls.push([action, ids]);
          if (action === 'delete') s.sessions = s.sessions.filter((x) => !ids.includes(x.sessionId) || refuse.includes(x.sessionId));
          return { results: ids.map((x) => (refuse.includes(x) ? { sessionId: x, outcome: 'refused', reason: 'Not deleted: it is open in codex exec (pid 1). Close it there first.' }
            : { sessionId: x, outcome: 'done' })) };
        } };
      return s;
    };
    const idle = (id, title) => ({ sessionId: id, title, cwd: '/w', running: false, activity: 'stopped', createdAt: now0 - 60 * DAY,
      lastActiveAt: now0 - 20 * DAY, lastReplyAt: now0 - 20 * DAY, viewedAt: now0 - 20 * DAY });
    const old = (id, title) => Object.assign(idle(id, title), { lastActiveAt: now0 - 200 * DAY, lastReplyAt: now0 - 200 * DAY, viewedAt: now0 - 200 * DAY });
    const fresh = (id, title) => Object.assign(idle(id, title), { lastActiveAt: now0 - DAY, lastReplyAt: now0 - DAY, viewedAt: now0 - DAY });

    {
      const t = setup();
      t.entries.push({ id: 'codex', source: source([idle('i1', 'Sketch the parser'), idle('i2', 'Benchmark the cache'), idle('i3', 'Try a new layout'),
        idle('i4', 'Old spike'), idle('i5', 'Another spike'), old('g1', 'Long archived one'), old('g2', 'Long archived two'), fresh('f1', 'Still going')]) });
      const list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY });
      const st = list.store();
      st.archive([['codex', 'g1'], ['codex', 'g2']], true, { since: now0 - 100 * DAY });
      st.swept();
      st.flush();
      await list.refresh();
      eq(t.reports, [], 'no report while the pass is not due');
      clock = now0 + 2 * 3600e3;
      await list.sweep();
      eq(t.reports, [{ days: 14, archived: 5, deleted: 2, refused: 0,
        titles: { archived: ['“Sketch the parser”', '“Benchmark the cache”', '“Try a new layout”'], deleted: ['“Long archived one”', '“Long archived two”'] }, refusedLine: '' }],
      'a pass that archived and deleted reports how many of each, the first three titles of each as the Delete dialog quotes them, and the days of the rule');
      /* The list reads its sources again before the next pass, as each refresh does before it sweeps. */
      await list.refresh({ relist: true });
      clock += 2 * 3600e3;
      const again = await list.sweep();
      eq([again.ran, t.reports.length], [true, 1], 'a pass that archived and deleted nothing reports nothing');
      list.dispose();
    }
    {
      const t = setup();
      t.entries.push({ id: 'codex', source: source([idle('i1', 'Sketch the parser'), old('h1', 'Held by a terminal')], ['h1']) });
      const list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY });
      const st = list.store();
      st.archive([['codex', 'h1']], true, { since: now0 - 100 * DAY });
      st.swept();
      st.flush();
      await list.refresh();
      clock = now0 + 2 * 3600e3;
      await list.sweep();
      eq(t.reports, [{ days: 14, archived: 1, deleted: 0, refused: 1, titles: { archived: ['“Sketch the parser”'], deleted: [] },
        refusedLine: '“Held by a terminal”: it is open in codex exec (pid 1). Close it there first.' }],
      'a conversation its agent did not delete is reported with the reason, without the "Not deleted:" it begins with');
      await list.refresh({ relist: true });
      clock += 2 * 3600e3;
      const again = await list.sweep();
      eq([again.ran, again.refused, t.reports.length], [true, 1, 1], 'a pass whose only deletion its agent refused, which archived nothing, reports nothing');
      list.dispose();
    }
  });

  /* ── the words ── */
  await block('the words', () => {
    const W = need('src/sweep-words.js');
    const pass = (o) => Object.assign({ days: 14, archived: 0, deleted: 0, refused: 0, titles: { archived: [], deleted: [] }, refusedLine: '' }, o);
    eq(W.wordsOf([pass({ archived: 1, titles: { archived: ['“Sketch the parser”'], deleted: [] } })]),
      { text: 'Archived “Sketch the parser”, inactive for 14 days or more. You can unarchive it in Archived sessions.', archived: 1 },
      'one archived: its title, the rule, and where to unarchive it');
    eq(W.wordsOf([pass({ archived: 5, titles: { archived: ['“A”', '“B”', '“C”'], deleted: [] } })]).text,
      'Archived 5 conversations inactive for 14 days or more: “A”, “B”, “C” and 2 more. You can unarchive them in Archived sessions.',
      'several archived: how many, the first three titles and how many more');
    eq(W.wordsOf([pass({ archived: 2, titles: { archived: ['“A”', '“B”'], deleted: [] } })]).text,
      'Archived 2 conversations inactive for 14 days or more: “A” and “B”. You can unarchive them in Archived sessions.', 'two archived: both titles');
    eq(W.wordsOf([pass({ deleted: 1, titles: { archived: [], deleted: ['“D”'] } })]),
      { text: 'Deleted the archived conversation “D”. This can’t be undone.', archived: 0 },
      'one deleted: its title and that it cannot come back, with nothing to unarchive');
    eq(W.wordsOf([pass({ deleted: 4, titles: { archived: [], deleted: ['“D”', '“E”', '“F”'] } })]).text,
      'Deleted 4 archived conversations: “D”, “E”, “F” and 1 more. This can’t be undone.', 'several deleted');
    eq(W.wordsOf([pass({ archived: 2, deleted: 1, titles: { archived: ['“A”', '“B”'], deleted: ['“D”'] } })]),
      { text: 'Archived 2 conversations inactive for 14 days or more: “A” and “B”. You can unarchive them in Archived sessions. '
        + 'Deleted the archived conversation “D”. This can’t be undone.', archived: 2 }, 'both, in one notification');
    eq(W.wordsOf([pass({ deleted: 1, refused: 1, titles: { archived: [], deleted: ['“D”'] }, refusedLine: '“H”: it is open in codex exec (pid 1). Close it there first.' })]).text,
      'Deleted the archived conversation “D”. This can’t be undone. Couldn’t delete “H”: it is open in codex exec (pid 1). Close it there first.',
      'one its agent did not delete, as a deletion by hand tells it');
    eq(W.wordsOf([pass({ archived: 1, refused: 3, titles: { archived: ['“A”'], deleted: [] } })]).text,
      'Archived “A”, inactive for 14 days or more. You can unarchive it in Archived sessions. Couldn’t delete 3 conversations. The Agent Tower output channel lists them with the reasons.',
      'several not deleted: how many, and where the reasons are');
    eq([W.wordsOf([pass({})]), W.wordsOf([pass({ refused: 2 })]), W.wordsOf([])], [null, null, null], 'nothing archived or deleted: no notification');
    eq(W.wordsOf([pass({ archived: 2, titles: { archived: ['“A”', '“B”'], deleted: [] } }), pass({ days: 7, archived: 2, deleted: 1, titles: { archived: ['“C”', '“D”'], deleted: ['“E”'] } })]).text,
      'Archived 4 conversations: “A”, “B”, “C” and 1 more. You can unarchive them in Archived sessions. Deleted the archived conversation “E”. This can’t be undone.',
      'passes told together add up, take the first titles in order, and leave out a rule they did not share');
    eq(W.SHOW_ARCHIVED, 'Show Archived', 'the button that opens Archived sessions');
  });

  /* ── one notification on this machine ── */
  await block('which window tells', async () => {
    const at = need('src/attention.js');
    const dir = path.join(tmp('shared'), 'attention');
    let clock = 9000000;
    const settings = { enabled: true, finished: true, waiting: true, system: false };
    const make = (name, project, { focused = false, writes = true } = {}) => {
      const w = { focused, told: [] };
      w.att = at.createAttention({ dir, windowId: `${name}-00000000`, now: () => clock, focused: () => w.focused, settings: () => settings,
        canWrite: () => writes, warmupMs: 0, batchMs: 10, show: () => {}, project: () => project,
        showNotices: (kind, list) => { w.told.push([kind, list.map((n) => n.data.n)]); } });
      return w;
    };
    const a = make('a', 'p1'), b = make('b', 'p1'), c = make('c', 'p2'), d = make('d', 'p1', { writes: false });
    const all = [a, b, c, d];
    const round = () => { for (let i = 0; i < 2; i++) for (const w of all) { w.att.publish([]); w.att.refresh(); } };
    const told = () => all.map((w) => w.told.splice(0));
    const data = (n) => ({ n, archived: 1 });
    round();

    const id = a.att.announce('swept', data(1));
    round();
    eq([typeof id === 'string' && id !== '', told()], [true, [[], [], [], []]], 'with no window of the project focused, none tells it');
    b.focused = true;
    round();
    eq(told(), [[], [['swept', [1]]], [], []], 'the window of the project that gets the focus tells it, in one notification');
    b.focused = false; a.focused = true;
    round();
    a.focused = false; b.focused = true;
    round();
    eq(told(), [[], [], [], []], 'neither window tells it again, the one that made it getting the focus included');
    eq(JSON.parse(fs.readFileSync(path.join(dir, 'a-00000000.json'), 'utf8')).notices, undefined, 'and the window that made it drops it once told');

    b.focused = false; a.focused = true;
    a.att.announce('swept', data(2));
    eq(told(), [[['swept', [2]]], [], [], []], 'a window of the project with the focus tells its own at once');
    a.focused = false; b.focused = true;
    round();
    eq(told(), [[], [], [], []], 'and the other window does not, once it gets the focus');

    b.focused = false;
    a.att.announce('swept', data(3));
    clock += 3600e3;
    round();
    a.att.announce('swept', data(4));
    round();
    c.focused = true;
    round();
    d.focused = true; c.focused = false;
    round();
    eq(told(), [[], [], [], []], 'a window of another project with the focus leaves it, and so does a window that writes no file, as in Restricted Mode');
    d.focused = false; b.focused = true;
    round();
    eq(told(), [[], [['swept', [3, 4]]], [], []], 'the passes kept while no window of the project had the focus are told together, oldest first, once one gets it');

    b.focused = false;
    a.att.announce('swept', data(5));
    clock += at.SETTLED_MS + 1000;
    round();
    b.focused = true;
    round();
    eq(told(), [[], [], [], []], 'one left untold past SETTLED_MS is dropped');
    for (const w of all) w.att.dispose();
  });

  /* ── the page opens the section it is asked for ── */
  await block('the page shows Archived sessions', () => {
    const vm = require('vm');
    const page = vm.createContext({ document: { getElementById: () => null } });
    vm.runInContext(fs.readFileSync(path.join(root, 'src', 'page', 'session-row.js'), 'utf8'), page);
    vm.runInContext(fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8'), page);
    const ui = { collapsed: { account: true, closed: true, archived: true, ungrouped: false }, filter: page.filterOf({ active: true, pinned: true }),
      hidden: { codex: true }, search: 'parser', searchOpen: true };
    const next = JSON.parse(JSON.stringify(page.showingSection(ui, 'archived')));
    eq(next, { collapsed: { account: true, closed: true, archived: false, ungrouped: false }, filter: { active: false, statuses: [], tabs: [], pinned: false, scheduled: false },
      search: '', searchOpen: false }, 'the section opens, and the filter and the search that would hide its rows go off; the agents hidden stay hidden');
    const src = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8');
    eq([/const ask = model\.showSection;/.test(src), /Object\.assign\(ui, showingSection\(ui, asked\.key\)\); keep\(\);/.test(src),
      /se\._p\.head\.scrollIntoView\(\{ block: 'nearest' \}\);\s*send\(\{ kind: 'sectionShown', token: asked\.token \}\);/.test(src)],
    [true, true, true], 'the page does so once for each request the model carries, scrolls to the section and says it did');
  });

  /* ── the notification and its button, in a window ── */
  await block('the notification in a window', async () => {
    const ws = tmp('ws');
    const b = boot(root, tmp, { viewOptions: { listWaitMs: 40, slowMs: 300, refreshMs: 1e9, openWaitMs: 100, attentionMs: 20,
      attentionWarmupMs: 0, attentionBatchMs: 10, debounceMs: 10 } });
    try {
      const { vscode, control } = b;
      vscode.window.state = { focused: true };
      vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(ws) }];
      const now = Date.now();
      const changed = new vscode.EventEmitter();
      const rows = [{ sessionId: 'idle-one', title: 'Sketch the parser', cwd: ws, activity: 'stopped', running: false, createdAt: now - 60 * DAY,
        lastActiveAt: now - 20 * DAY, lastReplyAt: now - 20 * DAY, viewedAt: now - 20 * DAY }];
      b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['sessions'], listConversations: async () => [], onDidChangeConversations: changed.event,
        listSessions: async () => ({ sessions: rows.map((r) => Object.assign({}, r)), cursor: null }), onDidChangeSessions: changed.event,
        sessionActions: { open: ['tab'], create: [], rename: false, delete: false, own: [] },
        runSessionAction: async (action, ids) => ({ results: ids.map((id) => ({ sessionId: id, outcome: 'done' })) }) });
      /* The page's messages go to every listener of the webview, as VS Code's do: the list's view and the notifications of
         the operating system both listen. */
      const listeners = [];
      const hear = (m) => { for (const fn of listeners) fn(m); };
      const sent = [];
      const view = { visible: true, badge: undefined,
        webview: { options: {}, html: '', cspSource: 'vscode-resource:', asWebviewUri: (u) => `webview:${u.path}`,
          postMessage: async (m) => { sent.push(m); return true; }, onDidReceiveMessage: (fn) => { listeners.push(fn); return { dispose() {} }; } },
        onDidChangeVisibility: new fake.EventEmitter().event, onDidDispose: new fake.EventEmitter().event };
      control.state.webviews['agentTower.sessions'].resolveWebviewView(view);
      hear({ kind: 'ready' });
      control.answer('Archived “', 'Show Archived');
      const said = () => control.state.said.filter((m) => /^Archived|^Deleted/.test(String(m.message)));
      for (let t = 0; t < 8000 && !said().length; t += 20) await wait(20);
      eq(said().map((m) => [m.kind, m.message, m.buttons]),
        [['info', 'Archived “Sketch the parser”, inactive for 14 days or more. You can unarchive it in Archived sessions.', ['Show Archived']]],
        'the window with the focus tells what the list archived on its own, with Show Archived');
      const asked = () => sent.filter((m) => m.type === 'model' && m.model.showSection).map((m) => m.model.showSection);
      for (let t = 0; t < 5000 && !asked().length; t += 20) await wait(20);
      const ask = asked()[0];
      eq(ask && ask.key, 'archived', 'Show Archived asks the list\'s page to open Archived sessions');
      const archivedRows = () => ((sent.filter((m) => m.type === 'model').pop() || { model: { sections: [] } }).model.sections.find((s) => s.key === 'archived') || { rows: [] }).rows.map((r) => r.title);
      for (let t = 0; t < 5000 && !archivedRows().length; t += 20) await wait(20);
      eq(archivedRows(), ['Sketch the parser'], 'where the conversation it archived is');
      if (ask) hear({ kind: 'sectionShown', token: ask.token });
      for (let t = 0; t < 5000 && sent.filter((m) => m.type === 'model').pop().model.showSection; t += 20) await wait(20);
      eq(!!sent.filter((m) => m.type === 'model').pop().model.showSection, false, 'once the page says it did, the model no longer asks');
      /* The window notes in its file that it told the notice, in the same step as it tells it; from then on no window
         tells it again, this one included. */
      const at = need('src/attention.js');
      const fileOf = () => {
        const dir = path.join(b.home, at.ATTENTION_DIR);
        for (const n of fs.existsSync(dir) ? fs.readdirSync(dir) : []) { try { return JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); } catch (_) { /* being written */ } }
        return null;
      };
      for (let t = 0; t < 5000 && !(fileOf() && fileOf().noticed); t += 20) await wait(20);
      const file = fileOf() || {};
      eq([(file.noticed || []).length, file.notices, said().length], [1, undefined, 1], 'and the window tells it once, noting that it did');
    } finally { b.close(); }
  });

  /* ── with agentTower.notifications.enabled off ── */
  await block('with notifications off', async () => {
    const ws = tmp('ws');
    const b = boot(root, tmp, { config: { 'agentTower.notifications.enabled': false }, viewOptions: { listWaitMs: 40, slowMs: 300, refreshMs: 1e9, openWaitMs: 100,
      attentionMs: 20, attentionWarmupMs: 0, attentionBatchMs: 10, debounceMs: 10 } });
    try {
      const { vscode, control } = b;
      vscode.window.state = { focused: true };
      vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(ws) }];
      const now = Date.now();
      const changed = new vscode.EventEmitter();
      b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['sessions'], listConversations: async () => [], onDidChangeConversations: changed.event,
        listSessions: async () => ({ sessions: [{ sessionId: 'idle-one', title: 'Sketch the parser', cwd: ws, activity: 'stopped', running: false, createdAt: now - 60 * DAY,
          lastActiveAt: now - 20 * DAY, lastReplyAt: now - 20 * DAY, viewedAt: now - 20 * DAY }], cursor: null }), onDidChangeSessions: changed.event,
        sessionActions: { open: ['tab'], create: [], rename: false, delete: false, own: [] },
        runSessionAction: async (action, ids) => ({ results: ids.map((id) => ({ sessionId: id, outcome: 'done' })) }) });
      const at = need('src/attention.js');
      const noted = () => {
        const dir = path.join(b.home, at.ATTENTION_DIR);
        for (const n of fs.existsSync(dir) ? fs.readdirSync(dir) : []) { try { const d = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); if (d.noticed) return d; } catch (_) { /* being written */ } }
        return null;
      };
      for (let t = 0; t < 8000 && !noted(); t += 20) await wait(20);
      eq([!!noted(), control.state.said.filter((m) => /^Archived|^Deleted/.test(String(m.message))).length], [true, 0],
        'the pass is noted as told and dropped, with no notification, as the notifications of conversations are while the setting is off');
    } finally { b.close(); }
  });
};
