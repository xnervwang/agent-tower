// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Global Conversations tab: what it lists and how (src/global-conversations.js), the page's grouping and words
 * (src/page/global-conversations-page.js), the tab's messages (src/global-conversations-view.js), and which windows show
 * each conversation in what the windows report to each other (src/attention.js readAll).
 */
const fs = require('fs');
const path = require('path');

const id = (n) => `${String(n).repeat(8)}-1111-4222-8333-444444444444`;
const [A, B, C, D, E, F, S] = ['a', 'b', 'c', 'd', 'e', 'f', '9'].map(id);
const CX = '01a2b3c4-0000-7000-8000-000000000001';
const MIN = 60e3;

module.exports = async ({ eq, tmp, root, wait }) => {
  const gc = require(path.join(root, 'src', 'global-conversations.js'));
  const page = require(path.join(root, 'src', 'page', 'global-conversations-page.js'));
  const view = require(path.join(root, 'src', 'global-conversations-view.js'));
  const attention = require(path.join(root, 'src', 'attention.js'));
  const at = 10 * 3600e3;
  const item = (sessionId, more) => Object.assign({ sourceId: 'claude-code', sessionId, title: sessionId.slice(0, 1).toUpperCase(), cwd: '/work/one', activity: 'stopped', unseen: false,
    waitingFor: null, shownBy: new Set(), steward: false, lastActiveAt: at - 30 * MIN, lastReplyAt: 0 }, more);
  const items = [
    item(A, { title: 'Fix the parser', activity: 'working', shownBy: new Set(['w-here']), lastActiveAt: at - MIN }),
    item(B, { title: 'Deploy', activity: 'waiting', waitingFor: { kind: 'permission', tool: 'Bash', input: 'npm test' }, shownBy: new Set(['w-two']), cwd: '/work/two/' }),
    item(C, { title: 'Nightly', activity: 'stopped', unseen: true, cwd: '/work/two' }),
    item(D, { title: 'Pick a branch', activity: 'waiting', waitingFor: { kind: 'planQuestion', text: 'Which branch?' }, shownBy: new Set(['w-two', 'w-here']) }),
    item(S, { title: 'Release supervisor', activity: 'stopped', shownBy: new Set(['w-here']), steward: true }),
    /* Stopped, with no window showing it and nothing unread: not open anywhere. */
    item(id('7'), { title: 'Gone', activity: 'stopped' }),
  ];
  const rows = [{ sourceId: 'claude-code', sessionId: E, title: 'Old notes', cwd: '/work/one', here: true, lastActiveAt: at - 90 * MIN }];
  const elsewhere = new Map([[JSON.stringify(['codex', CX]), [{ pid: 4242, name: 'two' }]]]);
  const node = (key, more) => Object.assign({ key, title: '', rows: [], brief: null, lastAt: 0, supervisor: false }, more);
  const graph = {
    nodes: new Map([
      [A, node(A, { brief: { doing: 'Writing the lexer tests', statusAt: at - 20 * MIN }, lastAt: at - MIN })],
      [C, node(C, { rows: [{ number: '2', title: 'Run the export', state: 'doing' }, { number: '3', title: 'Ask', state: 'waiting', waitingOn: 'user' }] })],
      [E, node(E, { brief: { doing: 'Kept notes', statusAt: at - 95 * MIN } })],
      [S, node(S, { title: 'Release supervisor', supervisor: true, brief: { doing: 'Watching the release', statusAt: at - MIN } })],
    ]),
    edges: [{ kind: 'manage', from: S, to: A, lead: true }, { kind: 'manage', from: S, to: B, lead: true }, { kind: 'manage', from: S, to: E, lead: false }],
  };
  const m = gc.build({ items, windows: new Map([['w-here', 'one'], ['w-two', 'two']]), ownWindow: 'w-here', rows, elsewhere, graph, here: { name: 'one', folders: ['/work/one'] }, at });
  const by = new Map(m.convs.map((c) => [c.sessionId, c]));
  eq([...by.keys()].includes(id('7')), false, 'a stopped conversation no window shows, with nothing unread, is not listed');
  eq([A, B, C, D, E, CX, S].map((k) => by.get(k).state), ['working', 'prompt', 'unread', 'needs', 'stopped', 'stopped', 'idle'],
    'each is in its state: working, at a permission prompt, replied and not read, needs you, not running (shown here or in another window), idle');
  eq([A, C, E, CX].map((k) => by.get(k).running), [true, true, false, false], 'one whose program runs is drawn running, one only shown is not');
  eq([by.get(A).where, by.get(D).where.map((w) => w.kind), by.get(C).where, by.get(C).background, by.get(CX).where],
    [[{ kind: 'here', name: 'one' }], ['here', 'window'], [], true, [{ kind: 'window', name: 'two' }]],
    'where each is: this window, this window and another, no window for one only the background process runs, another window by its name');
  eq(by.get(B).now, { kind: 'approve', tool: 'Bash', input: 'npm test' }, 'one at a permission prompt shows the call it waits to have approved');
  eq(by.get(D).now, { kind: 'ask', text: 'Which branch?' }, 'one that needs an answer shows the question');
  eq([by.get(A).now.kind, by.get(A).now.text, by.get(A).now.stale, by.get(S).now.stale], ['status', 'Writing the lexer tests', true, false],
    'otherwise the status its brief says, marked stale when it ran again more than five minutes after writing it');
  eq(by.get(C).now, { kind: 'rows', rows: [{ number: '2', title: 'Run the export' }] }, 'with no status written, its plan\'s rows doing');
  eq([by.get(A).ledBy && by.get(A).ledBy.key, by.get(E).ledBy && by.get(E).ledBy.key, by.get(S).supervisor, by.get(S).leads, by.get(C).ledBy],
    [S, S, true, 2, null], 'the supervisor that leads it (or the one that manages it, where none is marked lead), and on a supervisor how many it leads');
  eq(m.projects.map((p) => [p.name, p.here, p.keys.length]), [['one', true, 4], ['two', false, 2], ['two', false, 1]],
    'by project: by the working folder, this window\'s folder first, whatever window shows them; one with no folder known goes by its window\'s name');
  eq([m.projects[1].path, m.projects[2].id], ['/work/two', 'window:two'], 'a folder is its path without a trailing separator; one known only by its window is that window');
  eq([m.supervisors.map((g) => [g.key, g.keys.length]), m.noLead.length], [[[S, 3]], 3], 'by supervisor: a group for each supervisor with the conversations it leads, the rest led by none');
  eq([m.windows, m.conversations, m.needs], [2, 7, 2], 'the counts: windows, conversations listed, and those that need you');
  const order = m.projects[0].keys.map((k) => m.convs.find((c) => c.key === k).state);
  eq(order, ['needs', 'working', 'idle', 'stopped'], 'in a group what needs the user comes first');
  /* A supervisor not open anywhere heads its group all the same. */
  const away = gc.build({ items: [items[0]], windows: new Map([['w-here', 'one']]), ownWindow: 'w-here', graph, here: { name: 'one', folders: [] }, at });
  const head = away.convs.find((c) => c.key === S);
  eq([away.supervisors.length, head && head.state, head && head.absent, away.conversations], [1, 'stopped', true, 1], 'a supervisor not open anywhere still heads its group, not counted itself');

  /* The page: its groups, its filter, its words. */
  const w = view.wordsFor('en');
  eq([w.states.prompt, w.states.needs, w.states.working, w.states.unread, w.states.idle, w.states.stopped],
    ['at a permission prompt', 'needs you', 'working', 'replied, not read', 'idle', 'not running'], 'the states are named as the Conversations view names them, and not running');
  eq([view.wordsFor('zh-cn').title, view.wordsFor('zh-cn').states.working, view.wordsFor('en').leads, view.wordsFor('en').supervisorOf, view.wordsFor('en').noLead],
    ['\u6240\u6709\u5bf9\u8bdd', '\u5728\u8dd1', 'Supervisor \u00b7 Leads {n}', 'Supervisor: {n}', 'No lead supervisor'], 'in a Chinese editor the page is in Chinese; the supervisor\'s words are the plan bar\'s');
  const groups = page.groupsOf(m, 'project', 'all', w);
  eq(groups.map((g) => [g.name, g.keys.length]), [['one', 4], ['two', 2], ['two', 1]], 'the By project view has a group for each project');
  eq(page.groupsOf(m, 'project', 'needs', w).map((g) => g.keys.length), [1, 1], 'Needs you keeps those at a prompt or waiting for an answer');
  eq(page.groupsOf(m, 'project', 'hideIdle', w).reduce((n, g) => n + g.keys.length, 0), 4, 'Hide idle leaves out the idle and those not running');
  const sup = page.groupsOf(m, 'supervisor', 'all', w);
  eq([sup.map((g) => g.head), sup[sup.length - 1].name], [[S, ''], 'No lead supervisor'], 'the By supervisor view: each supervisor heads its group, those led by none last');
  eq(page.groupsOf(m, 'supervisor', 'working', w).map((g) => g.keys.length), [1], 'its filter holds too, a group kept for what passes in it');
  eq([page.nowText(w, by.get(B), at).text, page.nowText(w, by.get(D), at).text, page.nowText(w, by.get(A), at).tag, page.nowText(w, by.get(C), at).text],
    ['Approve: Bash npm test', 'Asks: Which branch?', 'written 20 min ago, ran since', 'No status written \u00b7 doing: 2. Run the export'], 'what each is doing now, worded');
  eq([page.whereText(w, by.get(D)), page.whereText(w, by.get(C)), page.whereText(w, by.get(CX))], ['this window, window two', 'no window', 'window two'], 'where each is, worded');

  /* The tab: one per window, the model sent when the page is ready, and what its messages do. */
  const posted = [], opened = [], maps = [], graphs = [], stored = [];
  let hear = null, reveals = 0, made = 0;
  const panel = { visible: true, viewColumn: 1, webview: { html: '', cspSource: 'vscode-resource:', asWebviewUri: (u) => u, postMessage: async (msg) => { posted.push(msg); return true; },
    onDidReceiveMessage: (fn) => { hear = fn; return { dispose() {} }; } }, reveal: () => { reveals++; }, onDidChangeViewState: () => ({ dispose() {} }), onDidDispose: () => ({ dispose() {} }), dispose() {} };
  const fakeVscode = { env: { language: 'en' }, workspace: { name: 'one', workspaceFolders: [] }, ViewColumn: { Active: 1 }, ThemeIcon: function ThemeIcon(i) { this.id = i; },
    Uri: { joinPath: (u, ...p) => ({ path: [u.path, ...p].join('/'), fsPath: [u.path, ...p].join('/') }) },
    window: { createWebviewPanel: () => { made++; return panel; } } };
  const tab = view.createGlobalConversationsView({ vscode: fakeVscode, extensionUri: { path: '/ext' }, registry: { list: () => [] },
    graph: { graph: () => graph, onDidChange: () => ({ dispose() {} }), wantMap: (s, k) => maps.push([s, k]) },
    attention: { all: () => items, windows: () => new Map([['w-here', 'one']]), ownWindow: () => 'w-here' }, rows: () => rows, elsewhere: () => new Map(),
    open: async (t) => { opened.push(t.sessionId); }, openGraph: async (t) => { graphs.push(t.sessionId); }, say: () => {},
    memento: { get: () => 'supervisor', update: async (k, v) => { stored.push([k, v]); } } });
  tab.show();
  eq(posted.length, 0, 'nothing is sent before the page says it is ready');
  hear({ type: 'ready' });
  eq([posted.length, posted[0] && posted[0].type, posted[0] && posted[0].view, posted[0] && posted[0].model.conversations], [1, 'model', 'supervisor', 6],
    'once ready the page gets the model, and the view chosen last');
  tab.show();
  eq([made, reveals], [1, 1], 'opening it again brings the tab there to the front');
  hear({ type: 'view', view: 'project' });
  hear({ type: 'view', view: 'elsewhere' });
  hear({ type: 'open', sourceId: 'claude-code', sessionId: A, title: 'Fix the parser' });
  hear({ type: 'openMap', sourceId: 'claude-code', sessionId: B });
  hear({ type: 'openGraph', sourceId: 'claude-code', sessionId: C });
  await wait(10);
  eq([stored, opened, maps, graphs], [[[view.VIEW_KEY, 'project']], [A, B], [['claude-code', B]], [C]],
    'the view picked is kept, an unknown one is not; open opens the conversation, Agent map opens it in its map view, Dependencies opens the graph on it');
  tab.dispose();

  /* What the windows report: the windows that show each conversation, as a merge of their files keeps them. */
  const dir = tmp('global-attention');
  const file = (name, project, its) => fs.writeFileSync(path.join(dir, name), JSON.stringify({ format: attention.FORMAT, at: Date.now(), project, needs: [], items: its }));
  file('aaaa-0000000a.json', 'one', [{ sourceId: 'claude-code', sessionId: A, activity: 'working', here: true }, { sourceId: 'claude-code', sessionId: B, activity: 'working' }]);
  file('bbbb-0000000b.json', 'two', [{ sourceId: 'claude-code', sessionId: A, activity: 'working', here: true }, { sourceId: 'claude-code', sessionId: B, activity: 'working', here: true }]);
  const read = attention.readAll(dir, Date.now());
  const ka = attention.keyOf('claude-code', A), kb = attention.keyOf('claude-code', B);
  eq([[...read.merged.get(ka).shownBy].sort(), [...read.merged.get(kb).shownBy], [...read.needed.values()].map((x) => x.project).sort()],
    [['aaaa-0000000a.json', 'bbbb-0000000b.json'], ['bbbb-0000000b.json'], ['one', 'two']], 'the merge keeps every window that shows a conversation, and each window\'s project');
};
