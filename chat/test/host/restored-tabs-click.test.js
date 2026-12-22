// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/host/restored-front.js and src/host/restored-names.js against a model of VS Code's editor groups that keeps
 * VS Code's own record (each group's tabs in order, the tab in front, the order the tabs were last in front, the group
 * with the focus) apart from what this extension host has been told of it. VS Code tells this extension host of each
 * change in the order it made them, and answers anything this extension host asks only after telling it of every
 * change made before; a change the user makes reaches this extension host only with the next answer. As in VS Code
 * 1.147 (editorGroupModel.ts), a tab opened behind goes right after the one in front in the order of tabs last in
 * front, and closing the tab in front puts up the one after it in that order, or, with
 * workbench.editor.focusRecentEditorAfterClose off, the tab to its right (the one to its left for the last tab); VS
 * Code puts that one up before it takes the closed one out, and tells this extension host in that order.
 *
 * The user brings a tab to the front, or the focus to another group, as a restored tab is put under its title and
 * before this extension host has heard of it: what the user picked stays in front and keeps the focus. With nothing
 * picked, the restored tab's place goes to the tab under its title, in front where the restored one was.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createRestoredFront } = require('../../src/host/restored-front');
const { createRestoredNames } = require('../../src/host/restored-names');

const VIEW = 'v';
const uriOf = (id, name) => ({ path: `/${id}/${name}`, toString() { return `s:/${id}/${name}`; } });
const tick = () => new Promise((r) => setImmediate(r));

function editors({ focusRecent = true } = {}) {
  /* VS Code's record. */
  const main = [];
  let focus = 1;
  /* What this extension host has been told, and what it is still to be told. */
  const seen = { focus: 1, groups: [] };
  const queue = [];
  const listeners = new Set();
  const fire = (e) => { for (const f of [...listeners]) f(e); };
  let next = 1;
  const g = (column) => main.find((x) => x.column === column);
  const tell = (op) => queue.push(op);
  const deliver = () => { while (queue.length) queue.shift()(); };

  const api = (gs, d) => {
    const t = {
      input: { uri: d.uri },
      get label() { return d.uri.path.split('/').slice(2).join('/'); },
      get isActive() { return gs.activeId === d.id; },
      get isPinned() { return d.sticky; },
      get isPreview() { return false; },
      get group() { return gs.api; },
    };
    return t;
  };
  const seenGroup = (column) => {
    let gs = seen.groups.find((x) => x.column === column);
    if (gs) return gs;
    gs = { column, tabs: [], activeId: 0 };
    gs.api = {
      viewColumn: column,
      get tabs() { return gs.tabs.map((x) => x.api); },
      get isActive() { return seen.focus === column; },
      get activeTab() { const x = gs.tabs.find((y) => y.id === gs.activeId); return x ? x.api : undefined; },
    };
    seen.groups.push(gs);
    return gs;
  };
  const opened = (column, d, index) => tell(() => {
    const gs = seenGroup(column);
    const x = { id: d.id, api: null };
    x.api = api(gs, d);
    gs.tabs.splice(index, 0, x);
    fire({ opened: [x.api], closed: [], changed: [] });
  });
  const closed = (column, id) => tell(() => {
    const gs = seenGroup(column);
    const i = gs.tabs.findIndex((x) => x.id === id);
    const [x] = gs.tabs.splice(i, 1);
    if (gs.activeId === id) gs.activeId = 0;
    fire({ opened: [], closed: [x.api], changed: [] });
  });
  const fronted = (column, id) => tell(() => {
    const gs = seenGroup(column);
    gs.activeId = id;
    const x = gs.tabs.find((y) => y.id === id);
    fire({ opened: [], closed: [], changed: x ? [x.api] : [] });
  });
  const focused = (column) => tell(() => { seen.focus = column; });

  const setFront = (grp, d) => {
    grp.active = d;
    grp.mru = [d, ...grp.mru.filter((x) => x !== d)];
    fronted(grp.column, d.id);
  };
  const setFocus = (column) => { if (focus !== column) { focus = column; focused(column); } };
  const insert = (grp, d, index) => {
    grp.list.splice(index, 0, d);
    if (grp.mru.length) grp.mru.splice(1, 0, d); else grp.mru.push(d);
    opened(grp.column, d, index);
  };
  const remove = (grp, d, preserveFocus) => {
    const n = grp.list.indexOf(d);
    if (grp.active === d) {
      const up = grp.mru.length > 1 ? (focusRecent ? grp.mru[1] : (n === grp.list.length - 1 ? grp.list[n - 1] : grp.list[n + 1])) : null;
      if (up) {
        setFront(grp, up);
        if (!preserveFocus && focus === grp.column) setFocus(grp.column);
      } else grp.active = null;
    }
    grp.list.splice(n, 1);
    grp.mru = grp.mru.filter((x) => x !== d);
    closed(grp.column, d.id);
  };
  /* Answers a request of this extension host: VS Code does it, then this extension host hears of every change so far. */
  const answer = async (fn) => { await tick(); const v = fn(); deliver(); await tick(); return v; };
  const byUri = (uri) => { for (const grp of main) { const d = grp.list.find((x) => String(x.uri) === String(uri)); if (d) return { grp, d }; } return null; };
  const byApi = (t) => byUri(t && t.input && t.input.uri);
  let beforeClose = null;
  const onOpen = new Map();

  const vscode = {
    window: {
      tabGroups: {
        get all() { return seen.groups.slice().sort((a, b) => a.column - b.column).map((x) => x.api); },
        get activeTabGroup() { const x = seen.groups.find((y) => y.column === seen.focus); return x ? x.api : undefined; },
        onDidChangeTabs: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
        close: (t, preserveFocus) => answer(() => {
          if (beforeClose) { const f = beforeClose; beforeClose = null; f(); }
          const at = byApi(t);
          if (at) remove(at.grp, at.d, preserveFocus === true);
          return true;
        }),
      },
    },
    commands: {
      executeCommand: (cmd, ...args) => answer(() => {
        if (cmd === 'focusGroup') { setFocus(args[0]); return undefined; }
        assert.equal(cmd, '_workbench.openWith');
        const [uri, , [column0, o]] = args;
        const grp = g(column0 + 1);
        let d = grp.list.find((x) => String(x.uri) === String(uri));
        if (d) {
          if (typeof o.index === 'number' && grp.list.indexOf(d) !== o.index) {
            grp.list.splice(grp.list.indexOf(d), 1);
            grp.list.splice(Math.min(o.index, grp.list.length), 0, d);
          }
        } else {
          d = { id: next++, uri, sticky: !!o.sticky };
          insert(grp, d, typeof o.index === 'number' ? o.index : grp.list.length);
        }
        const active = !o.inactive || grp.list.length === 1;
        if (active) {
          setFront(grp, d);
          if (o.activation !== 3 && !o.preserveFocus) setFocus(grp.column);
        }
        const then = onOpen.get(uri.path.slice(1));
        if (then) { onOpen.delete(uri.path.slice(1)); then(); }
        return undefined;
      }),
    },
  };

  return {
    vscode,
    /* Groups of chat tabs at the start, each [[id, name], ...] with the one in front named by its id, or by id/name;
       `focus` the column with the focus. This extension host has been told of them. */
    start(layout, focusAt = 1) {
      for (const [column, tabs, front] of layout) {
        const grp = { column, list: [], mru: [], active: null };
        main.push(grp);
        for (const [id, name] of tabs) insert(grp, { id: next++, uri: uriOf(id, name), sticky: false }, grp.list.length);
        setFront(grp, grp.list.find((x) => x.uri.path.slice(1) === front) || grp.list.find((x) => x.uri.path.split('/')[1] === front));
      }
      focus = focusAt;
      focused(focusAt);
      deliver();
    },
    /* The user clicks the tab of `id` (or id/name) in `column`: VS Code puts it in front and gives its group the
       focus. This extension host hears of it with VS Code's next answer. */
    click(column, id) {
      const grp = g(column);
      setFront(grp, grp.list.find((x) => x.uri.path.slice(1) === id) || grp.list.find((x) => x.uri.path.split('/')[1] === id));
      setFocus(column);
    },
    /* The user's click reaches VS Code just before the next close this extension host asks for. */
    clickBeforeClose(column, id) { beforeClose = () => this.click(column, id); },
    /* Runs `fn` once VS Code has opened the tab of id/name. */
    afterOpen(path, fn) { onOpen.set(path, fn); },
    /* VS Code's own record: each group's tabs as id/name with the one in front starred, and the column with the focus. */
    now() {
      return { groups: main.map((grp) => grp.list.map((d) => `${grp.active === d ? '*' : ''}${d.uri.path.slice(1)}`)), focus };
    },
    heard: deliver,
  };
}

const deps = (vscode, lines, extra = {}) => ({
  vscode, isChatTab: () => true, sessionOf: (u) => u.path.split('/')[1], nameOf: (u) => u.path.split('/').slice(2).join('/'),
  resolved: () => false, titleOf: (id) => `Title ${id}`, tabName: (t) => t, uriOf: (id, t) => uriOf(id, t), viewType: VIEW,
  focusGroup: (column) => vscode.commands.executeCommand('focusGroup', column), log: (l) => lines.push(l), ...extra,
});
const settle = async () => { for (let i = 0; i < 40; i++) await tick(); await new Promise((r) => setTimeout(r, 80)); };

test('restored-front: a tab the user brings up while the restored tab in front is put under its title stays in front', async () => {
  const m = editors();
  m.start([[1, [['a', 'Title a'], ['r', 'New conversation']], 'r']]);
  const lines = [];
  const front = createRestoredFront(deps(m.vscode, lines), { settleMs: 200 });
  const kept = [];
  /* The user clicks the tab of a while the restored tab's page reads its saved state, and this extension host has not
     heard of the click when that state comes back. */
  assert.equal(front.take(uriOf('r', 'New conversation'), () => kept.push('r'), async () => { m.click(1, 'a'); return null; }), true);
  await settle();
  assert.deepEqual(m.now(), { groups: [['*a/Title a', 'r/Title r']], focus: 1 }, 'a stays in front; r is under its title in its place, behind');
  assert.deepEqual(kept, []);
  assert.match(lines.find((l) => /before its page was made/.test(l)) || '', /; another tab is in front of the group$/);
});

test('restored-front: with nothing picked, the tab under the title takes the restored tab\'s place, in front and with the focus', async () => {
  for (const focusRecent of [true, false]) {
    const m = editors({ focusRecent });
    m.start([[1, [['a', 'Title a'], ['r', 'New conversation'], ['b', 'Title b']], 'r']]);
    const lines = [];
    const front = createRestoredFront(deps(m.vscode, lines), { settleMs: 200 });
    assert.equal(front.take(uriOf('r', 'New conversation'), () => {}, async () => null), true);
    await settle();
    assert.deepEqual(m.now(), { groups: [['a/Title a', '*r/Title r', 'b/Title b']], focus: 1 }, `focusRecentEditorAfterClose ${focusRecent ? 'on' : 'off'}`);
    assert.match(lines.find((l) => /before its page was made/.test(l)) || '', /^named the restored tab of r after its title before its page was made; both tabs were there for \d+ ms, in group 1, which had the focus$/);
  }
});

test('restored-front: the focus the user moves to another group as the restored tab is put under its title stays there', async () => {
  const m = editors();
  m.start([[1, [['r', 'New conversation']], 'r'], [2, [['b', 'Title b']], 'b']], 1);
  const lines = [];
  const front = createRestoredFront(deps(m.vscode, lines), { settleMs: 200 });
  assert.equal(front.take(uriOf('r', 'New conversation'), () => {}, async () => { m.click(2, 'b'); return null; }), true);
  await settle();
  assert.deepEqual(m.now(), { groups: [['*r/Title r'], ['*b/Title b']], focus: 2 }, 'r under its title in front of its group; the focus in the second group');
});

test('restored-front: a restored tab in front whose title tab is already there behind puts that one in front as it closes', async () => {
  const m = editors();
  /* The tab under the title opened behind first, as restored-names puts one; the restored one came back in front. */
  m.start([[1, [['p', 'Title p'], ['r', 'Title r'], ['r', 'New conversation']], 'r/New conversation']]);
  const lines = [];
  const front = createRestoredFront(deps(m.vscode, lines), { settleMs: 200 });
  assert.equal(front.take(uriOf('r', 'New conversation'), () => {}, async () => null), true);
  await settle();
  assert.deepEqual(m.now(), { groups: [['p/Title p', '*r/Title r']], focus: 1 });
  assert.match(lines.find((l) => /before its page was made/.test(l)) || '', /; the tab under its title was in the group already, and was brought up as the old one closed$/);
});

test('restored-front: a tab another restored tab\'s renaming opens behind meanwhile does not take the restored tab\'s place in front', async () => {
  const m = editors();
  m.start([[1, [['p', 'Title p'], ['x', 'New conversation'], ['r', 'New conversation']], 'r']]);
  const lines = [];
  const front = createRestoredFront(deps(m.vscode, lines), { settleMs: 200 });
  const names = createRestoredNames(deps(m.vscode, lines), { settleMs: 200, wait: () => tick() });
  /* The tabs behind are renamed as the tab in front is put under its title: the renaming of x asks for its tab under
     the title once VS Code has opened r's. */
  m.afterOpen('r/Title r', () => { names.run(); });
  assert.equal(front.take(uriOf('r', 'New conversation'), () => {}, async () => null), true);
  await settle();
  assert.deepEqual(m.now(), { groups: [['p/Title p', 'x/Title x', '*r/Title r']], focus: 1 }, 'r under its title in front, x under its title behind');
});

test('restored-names: a restored tab the user brings up just as it is put under its title leaves the tab under its title in front', async () => {
  const m = editors();
  m.start([[1, [['p', 'Title p'], ['x', 'New conversation']], 'p']]);
  const lines = [];
  const names = createRestoredNames(deps(m.vscode, lines), { settleMs: 200, wait: () => tick() });
  /* The click reaches VS Code after this extension host found x behind and asked for it to close. */
  m.clickBeforeClose(1, 'x/New conversation');
  await names.run();
  await settle();
  assert.deepEqual(m.now(), { groups: [['p/Title p', '*x/Title x']], focus: 1 }, 'x\'s conversation is in front, under its title, with the focus');
  assert.ok(lines.some((l) => /^the restored tab of x was brought up as it was named after its title: the tab under its title is put in front$/.test(l)), lines.join('\n'));
});

test('restored-names: with nothing picked, the tab behind is put under its title behind, and the tab in front stays', async () => {
  const m = editors();
  m.start([[1, [['p', 'Title p'], ['x', 'New conversation']], 'p']]);
  const lines = [];
  const names = createRestoredNames(deps(m.vscode, lines), { settleMs: 200, wait: () => tick() });
  assert.equal(await names.run(), 1);
  assert.deepEqual(m.now(), { groups: [['*p/Title p', 'x/Title x']], focus: 1 });
});
