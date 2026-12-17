// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where Open config.toml of the Codex Settings tab opens the file (src/host/codex-commands.js openConfig, from the tab's
 * openConfig and openFile messages in src/host/codex-settings-panel.js): Codex's own page opens it as one more tab in
 * the group of its settings page, with VS Code's `vscode.open` and no options, so a preview tab the editor takes the
 * focus of. The Codex Settings tab of a conversation whose group is locked opens in that locked group, so the file is
 * given that group's number: by ViewColumn.Active, VS Code would put it in a new group beside the locked one and squeeze
 * the tab to half its width. The stand-in window places an editor as VS Code does: the active group for no column or
 * ViewColumn.Active unless it is locked, then a new group to its side; the group of that number for a number, locked
 * or not.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fake = require('../host/fake-vscode');
const { createCodexCommands, COMMANDS } = require('../../src/host/codex-commands');

const CONFIG = '/home/someone/.codex/config.toml';
const RULES = '/home/someone/.codex/rules/default.rules';

/* A window of two groups: a file in the first, conversation cx-a's chat tab in front of the second, active and locked.
   Returns the window, the commands and what each showTextDocument was asked. */
function setup({ locked = true } = {}) {
  const { vscode, control } = fake.create();
  vscode.Range = class { constructor(a, b, c, d) { this.start = { line: a, character: b }; this.end = { line: c, character: d }; } };
  const groups = control.groups;
  groups.length = 0;
  const tabIn = (g, t) => ({ ...t, isActive: true, group: g });
  const g1 = { viewColumn: 1, tabs: [], activeTab: null, isActive: false, locked: false };
  g1.activeTab = tabIn(g1, control.fileTab('/w/a.js'));
  g1.tabs = [g1.activeTab];
  const g2 = { viewColumn: 2, tabs: [], activeTab: null, isActive: true, locked };
  g2.activeTab = tabIn(g2, control.chatTab('cx-a', vscode.Uri.from({ scheme: 'agenttowerchat-session', path: '/cx-a/Fix the parser' })));
  g2.tabs = [g2.activeTab];
  groups.push(g1, g2);
  const panels = [];
  /* The group VS Code opens an editor in for `column`, made when it opens one beside a locked group. */
  const groupFor = (column) => {
    if (column === undefined || column === vscode.ViewColumn.Active) {
      const active = groups.find((g) => g.isActive);
      if (!active.locked) return active;
      const beside = { viewColumn: groups.length + 1, tabs: [], activeTab: null, isActive: false, locked: false };
      groups.push(beside);
      return beside;
    }
    return groups.find((g) => g.viewColumn === column) || null;
  };
  const front = (group, tab) => {
    for (const g of groups) { g.isActive = g === group; for (const t of g.tabs) t.isActive = false; }
    group.tabs.push(tab);
    group.activeTab = tab;
    tab.isActive = true;
    for (const p of panels) p.active = p.viewColumn === group.viewColumn && group.activeTab === p.tab;
  };
  vscode.window.createWebviewPanel = (viewType, title, column) => {
    const group = groupFor(column);
    const p = {
      viewType, title, viewColumn: group.viewColumn, active: false, tab: { label: title, input: { viewType }, group },
      webview: { html: '', postMessage: async () => true, onDidReceiveMessage: () => ({ dispose() {} }), asWebviewUri: (u) => u, cspSource: 'x' },
      onDidDispose: () => ({ dispose() {} }), reveal() {}, dispose() {},
    };
    panels.push(p);
    front(group, p.tab);
    return p;
  };
  const shown = [];
  vscode.window.showTextDocument = async (uri, opts) => {
    const column = opts && typeof opts === 'object' ? opts.viewColumn : opts;
    const group = groupFor(column);
    shown.push({ path: uri.fsPath || uri.path, opts: opts === undefined ? undefined : { ...opts }, group: group ? group.viewColumn : 0 });
    if (group) front(group, { label: (uri.fsPath || uri.path).split('/').pop(), input: { uri }, group });
    return {};
  };
  const engine = { id: 'codex', configFile: async () => ({ path: CONFIG, exists: true, warnings: [] }) };
  const cmds = createCodexCommands({
    vscode, extensionUri: vscode.Uri.file('/x'), folder: () => '/w', front: () => 'cx-a', tell: () => {},
    conversation: (id) => (id === 'cx-a' ? { title: 'Fix the parser', cwd: '/w', options: () => [] } : null),
    backend: { engines: () => [{ id: 'codex', channels: () => [{ name: 'Default' }] }], engine: (id) => (id === 'codex' ? engine : null), engineOf: (id) => (id === 'cx-a' ? 'codex' : '') },
  });
  cmds.register();
  return { vscode, control, cmds, groups, shown, panels, run: (id, arg) => control.state.handlers[id](arg) };
}

test('the Settings tab in a conversation\'s locked group opens config.toml as one more tab of that group, not in a new group beside it', async () => {
  const t = setup();
  const panel = t.cmds.settings.open({ sessionId: 'cx-a', section: 'configuration' });
  assert.equal(panel.viewColumn, 2, 'the Settings tab is in the conversation\'s group');
  assert.equal(t.groups.length, 2);
  await t.cmds.settings.onMessage({ type: 'openConfig' });
  assert.equal(t.shown.length, 1, 'config.toml is opened once');
  assert.equal(t.shown[0].path, CONFIG);
  assert.equal(t.shown[0].group, 2, 'in the Settings tab\'s group');
  assert.equal(t.groups.length, 2, 'no new group is made');
  assert.equal(t.shown[0].opts && t.shown[0].opts.viewColumn, 2, 'given by that group\'s number, which takes a locked group');
});

test('it opens as Codex\'s vscode.open with no options does: a preview tab as the user\'s settings have it, the focus in it', async () => {
  const t = setup();
  t.cmds.settings.open({ sessionId: 'cx-a', section: 'configuration' });
  await t.cmds.settings.onMessage({ type: 'openConfig' });
  const opts = t.shown[0].opts || {};
  assert.deepEqual(Object.keys(opts), ['viewColumn'], 'nothing but the group: no preview: false, no preserveFocus');
});

test('the file a Configuration warning names opens in the Settings tab\'s group too, at its line', async () => {
  const t = setup();
  t.cmds.settings.open({ sessionId: 'cx-a', section: 'configuration' });
  await t.cmds.settings.onMessage({ type: 'openFile', path: RULES, line: 3, column: 5 });
  assert.equal(t.shown.length, 1);
  assert.equal(t.shown[0].group, 2, 'in the Settings tab\'s group');
  assert.equal(t.groups.length, 2, 'no new group is made');
  const sel = t.shown[0].opts && t.shown[0].opts.selection;
  assert.ok(sel && sel.start.line === 2 && sel.start.character === 4, 'at the line and column the warning names');
});

test('Open Codex config.toml from the Command Palette with the Settings tab in front opens it in that tab\'s group', async () => {
  const t = setup();
  t.cmds.settings.open({ sessionId: 'cx-a' });
  assert.equal(t.panels[0].active, true);
  await t.run(COMMANDS.openConfig);
  assert.equal(t.shown[0].group, 2);
  assert.equal(t.groups.length, 2, 'no new group is made');
});

test('without the Settings tab in front, the command leaves the group to VS Code as before', async () => {
  const none = setup();
  await none.run(COMMANDS.openConfig);
  assert.equal(none.shown[0].opts, undefined, 'no Settings tab: no options');
  const behind = setup();
  behind.cmds.settings.open({ sessionId: 'cx-a' });
  behind.panels[0].active = false;
  await behind.run(COMMANDS.openConfig);
  assert.equal(behind.shown[0].opts, undefined, 'the Settings tab behind another: no options');
});

test('in a group that is not locked, the Settings tab still opens config.toml in its own group', async () => {
  const t = setup({ locked: false });
  t.cmds.settings.open({ sessionId: 'cx-a', section: 'configuration' });
  await t.cmds.settings.onMessage({ type: 'openConfig' });
  assert.equal(t.shown[0].group, 2);
  assert.equal(t.groups.length, 2);
});
