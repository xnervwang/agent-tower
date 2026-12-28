// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/host/restored-front.js: a chat tab VS Code restored as the window opened, which it asks this extension host to
 * resolve, is reopened under a resource that has its conversation's title before its page is made: a tab of the same
 * conversation opens right behind it, pinned or a preview and sticky as it was, without coming to the front or taking
 * the focus, and the old one closes, which puts the new one in front where the old one was. Each tab is looked at the
 * first time it is resolved; one whose resource carries the title already, whose title is not known or whose resource
 * has no tab is left to get its page, and so is one the new tab did not open for. (restored-tabs-click.test.js has the
 * user bringing up another tab meanwhile.)
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createRestoredFront, titleFor } = require('../../src/host/restored-front');

const uriOf = (id, name) => ({ path: `/${id}/${name}`, toString() { return `s:/${id}/${name}`; } });
function world({ open = true, unknown = false } = {}) {
  const g1 = { viewColumn: 1, isActive: true, tabs: [] };
  const g2 = { viewColumn: 2, isActive: false, tabs: [] };
  const tab = (group, id, name, { active = false, preview = false, pinned = false } = {}) => {
    const t = { input: { uri: uriOf(id, name) }, label: name, isActive: active, isPreview: preview, isPinned: pinned, group };
    group.tabs.push(t);
    return t;
  };
  tab(g1, 'f', 'file');
  tab(g1, 'a', 'New conversation', { active: true });
  tab(g1, 'p', 'New conversation', { preview: true });
  tab(g2, 'b', 'New conversation', { active: true, pinned: true });
  tab(g2, 'c', 'Title c');
  if (unknown) tab(g2, 'u', 'New conversation');
  const calls = [], closed = [];
  const vscode = {
    window: { tabGroups: { all: [g1, g2], get activeTabGroup() { return [g1, g2].find((g) => g.isActive); },
      /* Closing the tab in front of a group puts up the one to its right, or to its left for the last one. */
      close: async (t) => {
        closed.push(t.input.uri.path);
        for (const g of [g1, g2]) {
          const i = g.tabs.indexOf(t);
          if (i < 0) continue;
          g.tabs.splice(i, 1);
          const up = t.isActive ? g.tabs[i] || g.tabs[i - 1] : null;
          if (up) up.isActive = true;
        }
        return true;
      } } },
    commands: { executeCommand: async (cmd, uri, viewType, [column, opts]) => {
      calls.push({ cmd, path: uri.path, viewType, column, opts });
      if (!open) return;
      const g = [g1, g2][column];
      const there = g.tabs.find((x) => String(x.input.uri) === String(uri));
      const made = there || { input: { uri }, label: uri.path.split('/').slice(2).join('/'), isActive: false, isPreview: !opts.pinned, isPinned: !!opts.sticky, group: g };
      if (!opts.inactive) { for (const x of g.tabs) x.isActive = false; made.isActive = true; }
      if (!there) g.tabs.splice(opts.index, 0, made);
    } },
  };
  const titles = { a: 'Title a', p: 'Title p', b: 'Title b', c: 'Title c', f: '' };
  const lines = [];
  const carried = [];
  const focused = [];
  const front = createRestoredFront({ vscode, isChatTab: (t) => t.input.uri.path.split('/')[1] !== 'f', sessionOf: (u) => u.path.split('/')[1],
    nameOf: (u) => u.path.split('/').slice(2).join('/'), titleOf: (id) => titles[id] || '', tabName: (t) => t, uriOf: (id, t) => uriOf(id, t),
    carry: (id, state) => carried.push([id, calls.length, state]), focusGroup: async (column) => { focused.push(column); for (const x of [g1, g2]) x.isActive = x.viewColumn === column; },
    viewType: 'v', log: (l) => lines.push(l) },
  { settleMs: 50, wait: (ms) => new Promise((r) => setTimeout(r, ms)) });
  /* The lines logged after the one that counts the tabs there at the start. */
  const said = () => lines.filter((l) => !/were there as the window opened$/.test(l));
  return { g1, g2, calls, closed, front, lines, said, tab, vscode, carried, focused };
}
const settle = () => new Promise((r) => setTimeout(r, 20));
const names = (g) => g.tabs.map((t) => [t.input.uri.path, t.isActive]);

test('the restored tab in front of the active group reopens under its title in the same place, in front once the old one closes', async () => {
  const w = world();
  let kept = 0;
  assert.equal(w.front.take(uriOf('a', 'New conversation'), () => { kept++; }, async () => ({ draft: 'Half a thought' })), true, 'its page is not made where it is');
  await settle();
  assert.deepEqual(w.calls, [{ cmd: '_workbench.openWith', path: '/a/Title a', viewType: 'v', column: 0, opts: { index: 2, pinned: true, sticky: false, preserveFocus: true, inactive: true, activation: 3 } }],
    'opened right behind the restored tab, leaving the front and the focus alone');
  assert.deepEqual(names(w.g1), [['/f/file', false], ['/a/Title a', true], ['/p/New conversation', false]], 'the new tab in the old one\'s place, in front; the old one closed');
  assert.deepEqual([w.closed, kept], [['/a/New conversation'], 0]);
  assert.deepEqual(w.carried, [['a', 0, { draft: 'Half a thought' }]], 'the restored tab\'s saved state is read and given on before the new tab opens');
  assert.equal(w.lines[0], '4 chat tab(s) were there as the window opened');
  assert.match(w.said()[0], /named the restored tab of a after its title before its page was made; both tabs were there for \d+ ms, in group 1, which had the focus$/);
  assert.equal(w.front.take(uriOf('a', 'New conversation'), () => {}), false, 'a restored tab is looked at once');
});

test('in a group that is not the active one, it keeps the focus where it is; a preview stays a preview, a sticky tab sticky', async () => {
  const w = world();
  assert.equal(w.front.take(uriOf('b', 'New conversation'), () => {}), true);
  assert.equal(w.front.take(uriOf('p', 'New conversation'), () => {}), true);
  await settle();
  assert.deepEqual(w.calls.map((c) => [c.path, c.column, c.opts]), [
    ['/b/Title b', 1, { index: 1, pinned: true, sticky: true, preserveFocus: true, inactive: true, activation: 3 }],
    ['/p/Title p', 0, { index: 3, pinned: false, sticky: false, preserveFocus: true, inactive: true, activation: 3 }],
  ]);
  assert.deepEqual(w.focused, [], 'the focus is not moved');
  assert.deepEqual(names(w.g2), [['/b/Title b', true], ['/c/Title c', false]]);
  assert.deepEqual(w.g2.tabs[0].isPinned, true);
});

test('a tab gets its page where it is when its resource already has the title, its title is not known, or it was not restored', async () => {
  const w = world();
  assert.equal(w.front.take(uriOf('c', 'Title c'), () => {}), false, 'its resource has its title already');
  assert.equal(w.front.take(uriOf('f', 'file'), () => {}), false, 'not a chat tab of a conversation');
  w.tab(w.g1, 'n', 'New conversation');
  assert.equal(w.front.take(uriOf('n', 'New conversation'), () => {}), false, 'a new conversation\'s, whose title is not known');
  assert.equal(w.front.take(uriOf('z', 'New conversation'), () => {}), false, 'one with no tab, as the sidebar\'s page');
  assert.deepEqual(w.said(), [], 'nothing is logged for a tab whose resource has its title, nor for a new conversation\'s');
  const u = world({ unknown: true });
  assert.equal(u.front.take(uriOf('u', 'New conversation'), () => {}), false, 'a restored one whose title is not known');
  assert.deepEqual(u.said(), ['the restored tab of u gets its page under "New conversation": its conversation\'s title is not known yet']);
  assert.equal(w.calls.length, 0);
});

test('when no tab opens under its title, the restored tab gets its own page', async () => {
  const w = world({ open: false });
  let kept = 0;
  assert.equal(w.front.take(uriOf('a', 'New conversation'), () => { kept++; }), true);
  await new Promise((r) => setTimeout(r, 150));
  assert.deepEqual([kept, w.closed], [1, []]);
  assert.match(w.said()[0], /gets its page where it is/);
});

test('when the new tab\'s page takes the focus to its group a moment later, the focus is put back', async () => {
  const k = world();
  k.front.take(uriOf('b', 'New conversation'), () => {});
  await settle();
  assert.deepEqual(k.focused, [], 'where it stays, nothing is done');
  /* And a moment later, as the new tab's page is made there. */
  const later = world();
  later.front.take(uriOf('b', 'New conversation'), () => {});
  await settle();
  later.g1.isActive = false;
  later.g2.isActive = true;
  assert.ok(await (async () => { for (let i = 0; i < 40 && !later.focused.length; i++) await new Promise((r) => setTimeout(r, 25)); return later.focused.length; })(), 'when the focus moves there later, it is put back too');
  assert.deepEqual([later.focused, later.g1.isActive], [[1], true]);
  assert.match(later.said().pop(), /^the focus went to group 2 as the page of b was made there, and was put back in group 1$/);
});

test('a restored tab takes the title the window knows, or the title in the record when the window only knows New conversation', () => {
  assert.equal(titleFor('Port the parser', 'Older name'), 'Port the parser');
  assert.equal(titleFor('New conversation', 'Port the parser'), 'Port the parser', 'a list read before the conversation\'s own title says New conversation');
  assert.equal(titleFor('', 'Port the parser'), 'Port the parser');
  assert.equal(titleFor('', 'New conversation'), '', 'when the window knows no title and the record says New conversation, there is none');
  assert.equal(titleFor('', ''), '');
});
