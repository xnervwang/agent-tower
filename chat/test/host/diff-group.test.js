// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the editor group a diff with no tab yet opens in (src/host/diff-group.js), as Claude Code's panel picks it,
 * against stand-ins for VS Code's editor groups: each group a list of tabs, the first one in front, the window's layout
 * as many groups as are listed unless a test says otherwise.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const dg = require('../../src/host/diff-group');

class TabInputText { constructor(uri) { this.uri = uri; } }
class TabInputTextDiff { constructor(original, modified) { this.original = original; this.modified = modified; } }
class TabInputCustom { constructor(uri, viewType) { this.uri = uri; this.viewType = viewType; } }
class TabInputNotebook { constructor(uri) { this.uri = uri; } }
class TabInputWebview { constructor(viewType) { this.viewType = viewType; } }
class TabInputTerminal {}

const uri = (p) => ({ path: p, scheme: 'file', toString: () => `file://${p}` });
const chatTab = (id = 'c7f1') => ({ input: new TabInputCustom(uri(`/${id}`), 'agentTower.chat.chat') });
const text = (p) => ({ input: new TabInputText(uri(p)) });
const terminal = () => ({ input: new TabInputTerminal() });
const webview = (viewType = 'mainThreadWebview-markdown.preview') => ({ input: new TabInputWebview(viewType) });
const requestDiff = (id) => ({ input: new TabInputTextDiff({ scheme: 'd', path: `/${id}/before/f.txt` }, { scheme: 'd', path: `/${id}/after/f.txt` }) });
const isRequestDiff = (t) => t.input instanceof TabInputTextDiff && /^\/[^/]+\/after\//.test(t.input.modified.path);
const FILE = uri('/w/alpha.txt');

/* A window of `groups` (lists of tabs, the first in front), group `active` (1-based) the active one, its layout
   `layout` groups (a number), or none it can say when `layout` is null; setLayout() changes that, addGroup() adds a
   group to the right, and groupsChanged() tells the listeners of onDidChangeTabGroups. */
function windowOf(groups, { active = 1, layout } = {}) {
  const all = groups.map((tabs, i) => ({ viewColumn: i + 1, tabs, activeTab: tabs[0] || null }));
  let n = layout === undefined ? all.length : layout;
  const listeners = [];
  return {
    TabInputText, TabInputTextDiff, TabInputCustom, TabInputNotebook, TabInputWebview, TabInputTerminal,
    ViewColumn: { Active: -1, Beside: -2, One: 1 },
    window: { tabGroups: { all, activeTabGroup: all[active - 1], onDidChangeTabGroups: (fn) => { listeners.push(fn); return { dispose: () => listeners.splice(listeners.indexOf(fn), 1) }; } } },
    commands: {
      executeCommand: async (id) => {
        if (id !== 'vscode.getEditorLayout') return undefined;
        if (n === null) throw new Error('no layout');
        return { orientation: 0, groups: Array.from({ length: n }, () => ({ size: 1 })) };
      },
    },
    setLayout: (count) => { n = count; },
    addGroup: (tabs) => { all.push({ viewColumn: all.length + 1, tabs, activeTab: tabs[0] || null }); },
    groupsChanged: () => listeners.forEach((fn) => fn({})),
    listeners,
  };
}
const turnOver = () => new Promise((r) => setImmediate(r));
const BESIDE = -2;
const IN_FRONT = { active: true, viewColumn: 1 };

test('what is in front of a group: a chat tab, a web view, a terminal, nothing, or an editor, which is any other tab', () => {
  const v = windowOf([[]]);
  assert.equal(dg.frontOf(v, chatTab()), 'chat');
  assert.equal(dg.frontOf(v, webview()), 'webview');
  assert.equal(dg.frontOf(v, terminal()), 'terminal');
  assert.equal(dg.frontOf(v, null), 'none');
  assert.equal(dg.frontOf(v, text('/w/a.txt')), 'editor');
  assert.equal(dg.frontOf(v, requestDiff('r1')), 'editor', 'a diff is an editor');
  assert.equal(dg.frontOf(v, { input: new TabInputCustom(uri('/w/p.png'), 'imagePreview.previewEditor') }), 'editor', "another extension's custom editor is an editor");
  const facts = dg.groupsOf(windowOf([[text('/w/alpha.txt')], [{ input: new TabInputNotebook(FILE) }], [requestDiff('r1'), text('/w/alpha.txt')], []]), FILE);
  assert.deepEqual(facts.map((g) => g.showsFile), [true, true, false, false], 'a group shows the file when the tab in front is a text, custom or notebook editor of it');
  assert.deepEqual(facts.map((g) => g.chatsOnly), [false, false, false, true], 'an empty group holds chat tabs alone, as every() has it');
});

test('pickGroup: a group with an editor in front showing the file, then that of the text editor last in front, then the leftmost such group', () => {
  const g = (viewColumn, front, showsFile = false) => ({ viewColumn, front, showsFile, chatsOnly: false });
  assert.equal(dg.pickGroup([g(1, 'chat'), g(2, 'editor'), g(3, 'editor', true), g(4, 'editor')], 1, 4), 3, 'the one showing the file');
  assert.equal(dg.pickGroup([g(1, 'chat'), g(2, 'editor'), g(3, 'editor'), g(4, 'editor')], 1, 4), 4, 'that of the text editor last in front');
  assert.equal(dg.pickGroup([g(1, 'chat'), g(4, 'editor'), g(2, 'editor'), g(3, 'editor')], 1, 9), 2, 'the leftmost, whatever order VS Code lists them in');
  assert.equal(dg.pickGroup([g(1, 'chat'), g(2, 'webview'), g(3, 'none'), g(4, 'terminal')], 1), 2, 'no editor in front anywhere: the leftmost with a web view or nothing in front');
  assert.equal(dg.pickGroup([g(1, 'chat'), g(2, 'terminal'), g(3, 'none')], 1), 3, 'an empty group');
  assert.equal(dg.pickGroup([g(1, 'chat'), g(2, 'terminal'), g(3, 'chat')], 1), dg.BESIDE, 'a terminal or a chat tab in front of every other group: a new group');
  assert.equal(dg.pickGroup([g(1, 'editor', true), g(2, 'editor')], 1, 1), 2, "the conversation's own group is never picked, though it shows the file, is last used and leftmost");
});

test('the conversation in front: the group showing the file, else that of the text editor last in front, else the leftmost one with an editor in front', async () => {
  assert.equal(await dg.diffColumn(windowOf([[chatTab()], [text('/w/notes.md')], [text('/w/alpha.txt')]]), IN_FRONT, FILE, { last: 2 }), 3, 'the group showing the file comes before that of the editor last in front');
  assert.equal(await dg.diffColumn(windowOf([[chatTab()], [text('/w/a.txt')], [text('/w/b.txt')]]), IN_FRONT, FILE, { last: 3 }), 3, 'that of the text editor last in front');
  assert.equal(await dg.diffColumn(windowOf([[chatTab()], [text('/w/a.txt')], [text('/w/b.txt')]]), IN_FRONT, FILE, {}), 2, 'the leftmost with an editor in front');
  assert.equal(await dg.diffColumn(windowOf([[chatTab()], [requestDiff('r1')]]), IN_FRONT, FILE, {}), 2, 'a group with a diff in front');
});

test('the conversation in front, no editor in front of another group: an empty group or a web view, else a group with a terminal in front, else a new group beside', async () => {
  assert.equal(await dg.diffColumn(windowOf([[chatTab()], [terminal()], []]), IN_FRONT, FILE, {}), 3, 'an empty group');
  assert.equal(await dg.diffColumn(windowOf([[chatTab()], [webview()]]), IN_FRONT, FILE, {}), 2, 'a web view in front');
  assert.equal(await dg.diffColumn(windowOf([[chatTab()], [terminal()]]), IN_FRONT, FILE, {}), 2, 'a terminal in front, for want of any other');
  assert.equal(await dg.diffColumn(windowOf([[chatTab()]]), IN_FRONT, FILE, {}), BESIDE, 'the conversation alone: beside it');
  assert.equal(await dg.diffColumn(windowOf([[chatTab()], [chatTab('c7f2')]]), IN_FRONT, FILE, {}), BESIDE, 'another conversation in front of the other group: beside');
  assert.equal(await dg.diffColumn(windowOf([[text('/w/alpha.txt')], [chatTab()]], { active: 2 }), { active: true, viewColumn: 2 }, FILE, {}), 1, 'a group left of the conversation as well');
  assert.equal(await dg.diffColumn(windowOf([[text('/w/alpha.txt'), chatTab()], [terminal()]]), IN_FRONT, FILE, { last: 1 }), 2,
    "the conversation's own group, though its tab in front shows the file and is last used, is not picked");
});

test('a conversation in the side bar, in no editor group: the active group', async () => {
  assert.equal(await dg.diffColumn(windowOf([[text('/w/a.txt')], [text('/w/alpha.txt')]]), null, FILE, {}), undefined);
  assert.equal(await dg.diffColumn(windowOf([[text('/w/a.txt')]]), { active: false, viewColumn: undefined }, FILE, {}), undefined);
});

test('the conversation behind: the active group when an editor, a web view or nothing is in front of it', async () => {
  const behind = { active: false, viewColumn: 1 };
  assert.equal(await dg.diffColumn(windowOf([[chatTab()], [text('/w/notes.md')], [text('/w/alpha.txt')]], { active: 2 }), behind, FILE, {}), undefined,
    'an editor in front of the active group: there, though another group shows the file');
  assert.equal(await dg.diffColumn(windowOf([[chatTab()], [webview()], [text('/w/a.txt')]], { active: 2 }), behind, FILE, {}), undefined, 'a web view');
  assert.equal(await dg.diffColumn(windowOf([[chatTab()], [], [text('/w/a.txt')]], { active: 2 }), behind, FILE, {}), undefined, 'nothing');
});

test('the conversation behind, another conversation or a terminal in front of the active group: a group picked from there', async () => {
  const behind = { active: false, viewColumn: 2 };
  assert.equal(await dg.diffColumn(windowOf([[chatTab('c7f2')], [chatTab()], [text('/w/a.txt')]]), behind, FILE, {}), 3, 'another conversation in front: the group with an editor in front');
  assert.equal(await dg.diffColumn(windowOf([[chatTab('c7f2')], [chatTab()]]), behind, FILE, {}), BESIDE, 'none: beside');
  assert.equal(await dg.diffColumn(windowOf([[chatTab('c7f2')], [chatTab()], [terminal()]]), behind, FILE, {}), 3, 'none, a terminal in front of a group: that group');
  assert.equal(await dg.diffColumn(windowOf([[chatTab()], [terminal()]], { active: 2 }), { active: false, viewColumn: 1 }, FILE, {}), 2, 'a terminal in front and no other group: its group');
  assert.equal(await dg.diffColumn(windowOf([[chatTab()], [terminal()], [text('/w/a.txt')]], { active: 2 }), { active: false, viewColumn: 1 }, FILE, {}), 3, 'a terminal in front: a group with an editor in front first');
});

test("the conversation behind one of this extension's plan, diagram or picture tabs: a group picked from the conversation's, else the active group", async () => {
  const behind = { active: false, viewColumn: 1 };
  for (const view of ['mainThreadWebview-agentTower.chat.planPreview', 'mainThreadWebview-agentTower.chat.diagram', 'mainThreadWebview-agentTower.chat.picture']) {
    assert.equal(await dg.diffColumn(windowOf([[chatTab()], [webview(view)], [text('/w/a.txt')]], { active: 2 }), behind, FILE, {}), 3, view);
    assert.equal(await dg.diffColumn(windowOf([[chatTab()], [webview(view)], [terminal()]], { active: 2 }), behind, FILE, {}), 2, `${view}: the web view's own group, picked`);
    assert.equal(await dg.diffColumn(windowOf([[chatTab()], [webview(view)]], { active: 2 }), behind, FILE, {}), 2);
  }
  assert.equal(await dg.diffColumn(windowOf([[chatTab('c7f2')], [webview('mainThreadWebview-agentTower.chat.planPreview'), chatTab()]], { active: 2 }), { active: false, viewColumn: 2 }, FILE, {}), undefined,
    "the plan tab in front of the conversation's own group, and no other group fits: the active group");
});

test("groups out of the main window's layout: beside, or the active group with a terminal in front of a group or the conversation's holding chat tabs alone", async () => {
  /* `shown`: the groups of the layout, Infinity when VS Code does not say. */
  assert.equal(dg.diffColumn(windowOf([[chatTab()], [text('/w/alpha.txt')]]), IN_FRONT, FILE, { lock: true, shown: Infinity }), undefined,
    'a layout VS Code does not give, the conversation alone in its group: the active group');
  assert.equal(dg.diffColumn(windowOf([[chatTab(), text('/w/x.txt')], [text('/w/alpha.txt')]]), IN_FRONT, FILE, { lock: true, shown: Infinity }), BESIDE, 'with a file in its group too: beside');
  assert.equal(dg.diffColumn(windowOf([[chatTab()], [text('/w/alpha.txt')]]), IN_FRONT, FILE, { lock: false, shown: Infinity }), BESIDE, 'lockEditorGroups off: beside');
  assert.equal(dg.diffColumn(windowOf([[chatTab(), text('/w/x.txt')], [terminal()]]), IN_FRONT, FILE, { shown: 1 }), BESIDE, 'one group in the layout: beside');
  assert.equal(dg.diffColumn(windowOf([[chatTab(), text('/w/x.txt')], [terminal()], [text('/w/a')]]), IN_FRONT, FILE, { shown: 2 }), undefined, 'a terminal in front of a group: the active group');
  const second = { active: true, viewColumn: 2 };
  assert.equal(dg.diffColumn(windowOf([[text('/w/a.txt')], [chatTab()]], { active: 2 }), second, FILE, { lock: true, wide: true, shown: 1 }), BESIDE,
    "one group in the layout, the conversation's (not the first) holding chat tabs alone: beside, wide");
  assert.equal(dg.diffColumn(windowOf([[text('/w/a.txt')], [chatTab()]], { active: 2 }), second, FILE, { lock: true, wide: false, shown: 1 }), undefined, 'not wide: the active group');
  assert.equal(dg.diffColumn(windowOf([[text('/w/a.txt')], [chatTab()]], { active: 2 }), second, FILE, { lock: false, wide: true, shown: 1 }), undefined, 'lockEditorGroups off: the active group');
  assert.equal(dg.diffColumn(windowOf([[chatTab()], [chatTab('c7f2')]], { active: 2 }), { active: false, viewColumn: 1 }, FILE, { lock: true, shown: 1 }), undefined,
    'behind another conversation, one group in the layout, that group holding chat tabs alone and not the first: the active group');
  assert.equal(dg.diffColumn(windowOf([[chatTab()], [text('/w/alpha.txt')]]), IN_FRONT, FILE, {}), 2, 'with nothing read of the layout, every group listed is taken as in it');
});

test('Open diff takes the conversation as in front, as it is pressed there, and says when the change would be shown in the conversation instead', async () => {
  const opts = { isRequestDiff };
  const away = { active: false, viewColumn: 1 };
  assert.deepEqual(await dg.toolDiffColumn(windowOf([[chatTab()], [text('/w/notes.md')], [text('/w/a.txt')]], { active: 3 }), away, FILE, { ...opts, last: 3 }), { column: 3, inPage: false },
    'the group picked as for a conversation in front, not the active group');
  assert.deepEqual(await dg.toolDiffColumn(windowOf([[chatTab()]]), IN_FRONT, FILE, opts), { column: BESIDE, inPage: false }, 'the conversation alone: beside');
  assert.deepEqual(await dg.toolDiffColumn(windowOf([[chatTab()], [text('/w/a.txt'), requestDiff('r1')]]), IN_FRONT, FILE, opts), { column: 2, inPage: true },
    "the group picked holds a request's diff, behind: in the conversation");
  assert.deepEqual(await dg.toolDiffColumn(windowOf([[chatTab()], [text('/w/a.txt'), { input: new TabInputTextDiff({ scheme: 'd', path: '/t1/edit-before/f' }, { scheme: 'd', path: '/t1/edit-after/f' }) }]]), IN_FRONT, FILE, opts),
    { column: 2, inPage: false }, "an edit's own diff is no request's");
  assert.deepEqual(dg.toolDiffColumn(windowOf([[chatTab()], [text('/w/alpha.txt')]]), IN_FRONT, FILE, { ...opts, lock: true, shown: Infinity }), { column: undefined, inPage: true },
    'no group fits: in the conversation');
});

test('Open diff of a conversation in the side bar: the active group, unless it, or with no editor in front of it any group, holds a request diff', async () => {
  const opts = { isRequestDiff };
  assert.deepEqual(await dg.toolDiffColumn(windowOf([[text('/w/a.txt')], [requestDiff('r1')]]), null, FILE, opts), { column: undefined, inPage: false });
  assert.deepEqual(await dg.toolDiffColumn(windowOf([[text('/w/a.txt'), requestDiff('r1')], [text('/w/b.txt')]]), null, FILE, opts), { column: undefined, inPage: true });
  assert.deepEqual(await dg.toolDiffColumn(windowOf([[terminal()], [requestDiff('r1')]]), null, FILE, opts), { column: undefined, inPage: true }, 'a terminal in front: any group');
  assert.deepEqual(await dg.toolDiffColumn(windowOf([[terminal()], [text('/w/b.txt')]]), null, FILE, opts), { column: undefined, inPage: false });
});

test('a VS Code that lists no editor groups: beside', async () => {
  const v = { ViewColumn: { Beside: -2 }, window: {}, commands: { executeCommand: async () => undefined } };
  assert.equal(await dg.diffColumn(v, IN_FRONT, FILE, {}), BESIDE);
  assert.deepEqual(await dg.toolDiffColumn(v, IN_FRONT, FILE, {}), { column: BESIDE, inPage: false });
});

test("the groups of the main window's layout are read once watching begins and again each time the groups change; until a read is in, every group listed counts", async () => {
  const v = windowOf([[chatTab()], [text('/w/a.txt')], [text('/w/b.txt')]], { layout: 2 });
  assert.equal(dg.shownGroups(v), 3, 'nothing read yet: the three listed');
  dg.watchEditors(v);
  assert.equal(v.listeners.length, 1, 'it listens to the groups changing');
  await turnOver();
  assert.equal(dg.shownGroups(v), 2, 'read: two in the layout, the third in another window');
  assert.equal(dg.diffColumn(v, IN_FRONT, FILE, { lock: false }), BESIDE, 'so no group is picked: beside');
  v.addGroup([text('/w/c.txt')]);
  assert.equal(dg.shownGroups(v), 4, 'a group more listed than when read: all four, until the next read is in');
  v.setLayout(3);
  v.groupsChanged();
  await turnOver();
  assert.equal(dg.shownGroups(v), 3, 'read again once the groups changed');
  v.setLayout(null);
  v.groupsChanged();
  await turnOver();
  assert.equal(dg.shownGroups(v), Infinity, 'VS Code does not say: Infinity, as no group is then taken as in the layout');
  dg.unwatchEditors();
  assert.equal(v.listeners.length, 0, 'no longer listening');
  assert.equal(dg.shownGroups(v), 4, 'with no one watching, as many as listed');
});

test('the text editor last in front: its column now, kept over one without a column, counted for every watcher until the last stops', () => {
  const listeners = [];
  const first = { viewColumn: 2 };
  const v = { window: { activeTextEditor: first, onDidChangeActiveTextEditor: (fn) => { listeners.push(fn); return { dispose: () => listeners.splice(listeners.indexOf(fn), 1) }; } } };
  assert.equal(dg.lastEditorColumn(), undefined, 'before anyone watches');
  dg.watchEditors(v);
  dg.watchEditors(v);
  assert.equal(listeners.length, 1, 'one listener for both');
  assert.equal(dg.lastEditorColumn(), 2, 'the editor in front when watching began');
  listeners[0](undefined);
  listeners[0]({ viewColumn: undefined });
  assert.equal(dg.lastEditorColumn(), 2, 'none in front, or one with no column (an output), does not count');
  const third = { viewColumn: 3 };
  listeners[0](third);
  assert.equal(dg.lastEditorColumn(), 3);
  third.viewColumn = 1;
  assert.equal(dg.lastEditorColumn(), 1, 'its column now, as it moved');
  dg.unwatchEditors();
  assert.equal(listeners.length, 1, 'one watcher left');
  dg.unwatchEditors();
  assert.equal(listeners.length, 0);
  assert.equal(dg.lastEditorColumn(), undefined);
  dg.unwatchEditors();
  dg.watchEditors({ window: {} });
  assert.equal(dg.lastEditorColumn(), undefined, 'a stop too many does not leave the count below none');
  dg.unwatchEditors();
});
