// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/host/opencode-store.js: an OpenCode page's /permissions, /mcp, /skills and /instructions, run against stand-ins
 * for VS Code's quick pick and input box that answer from a script, and for the backend's savedData().
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createOpenCodeStore, COMMANDS } = require('../../src/host/opencode-store');

/* A VS Code whose quick picks take the next of `picks` (a function of the items, giving the item, or { item, button },
   or null), whose input boxes and modals take the next of `inputs` and `modals`. As in VS Code, a quick pick's hide()
   only asks for it to be hidden: its onDidHide comes a moment later, once the window has hidden it. `shown.order` is
   the order of the hides and the calls that open a file. The first `refocus` editors shown lose the focus right after
   they get it, as when the window puts it back on the page that had it before the pick. `focusTo(editor)` makes
   `editor` (undefined for the page) the active one later, firing onDidChangeActiveTextEditor. With `tabs`, the window
   has tab groups: each file shown gets a tab, and `closeTabs(tabsFirst)` closes them all as Close All Editors does,
   the tabs gone before the active editor changes to none, or after it with `tabsFirst` false. With `page` as well, the
   page is the tab of a group of its own, locked as a chat tab's is, the files open in another, the active one once one
   is shown, and `pageToFront()` makes the page's group the active one with the file still the active text editor, as
   the window does when the page takes the focus back in a moment after the file had it. */
function fakeVscode({ picks = [], inputs = [], modals = [], quick = [], refocus = 0, tabs = false, page = false } = {}) {
  const shown = { picks: [], inputs: [], modals: [], opened: [], shows: [], written: [], order: [] };
  const active = [];
  const tabbing = [];
  const grouping = [];
  const group = { tabs: [], viewColumn: 2, activeTab: null };
  const pageGroup = { tabs: [{ input: { uri: { toString: () => 'agenttowerchat-session:/ses_page' }, viewType: 'agentTower.chat.chat' } }], viewColumn: 1 };
  pageGroup.activeTab = pageGroup.tabs[0];
  const Uri = {
    file: (p) => ({ scheme: 'file', fsPath: p, path: p, with(o) { return { ...this, ...o }; }, toString() { return `${this.scheme}:${this.path}`; } }),
  };
  const vscode = {
    Uri,
    ThemeIcon: class { constructor(id) { this.id = id; } },
    QuickPickItemKind: { Separator: -1 },
    workspace: {
      fs: {
        stat: async (u) => { shown.order.push('stat'); if (!fs.existsSync(u.fsPath)) throw new Error('ENOENT'); return {}; },
        writeFile: async (u) => { shown.written.push(u.fsPath); },
      },
      openTextDocument: async (u) => { shown.order.push('openTextDocument'); return { uri: u }; },
    },
    window: {
      activeTextEditor: undefined,
      onDidChangeActiveTextEditor(f) { active.push(f); return { dispose: () => { const i = active.indexOf(f); if (i >= 0) active.splice(i, 1); } }; },
      createQuickPick() {
        const h = { accept: [], button: [], hide: [] };
        let hidden = false;
        const hideNow = () => { if (hidden) return; hidden = true; shown.order.push('hidden'); h.hide.forEach((f) => f()); };
        const q = {
          items: [], selectedItems: [], title: '', placeholder: '',
          onDidAccept: (f) => h.accept.push(f), onDidTriggerItemButton: (f) => h.button.push(f), onDidHide: (f) => h.hide.push(f),
          hide: () => { shown.order.push('hide'); setImmediate(hideNow); }, dispose() {},
          show() {
            shown.picks.push({ title: q.title, placeholder: q.placeholder, items: q.items.map((i) => ({ ...i })) });
            const next = picks.shift();
            setImmediate(() => {
              const r = next ? next(q.items) : null;
              if (!r) { hideNow(); return; }
              if (r.button) { h.button.forEach((f) => f({ item: r.item, button: r.button })); return; }
              q.selectedItems = [r]; h.accept.forEach((f) => f());
            });
          },
        };
        return q;
      },
      showQuickPick: async (items, o) => { shown.picks.push({ title: o && o.title, items }); const f = quick.shift(); return f ? f(items) : undefined; },
      showInputBox: async (o) => {
        const v = inputs.shift();
        if (v !== undefined && o.validateInput) assert.equal(o.validateInput(v), '', `"${v}" is taken by ${o.prompt}`);
        shown.inputs.push({ prompt: o.prompt, value: v });
        return v;
      },
      showWarningMessage: async (text, o, ...buttons) => { shown.modals.push({ text, detail: o && o.detail, buttons }); return modals.shift(); },
      async showTextDocument(doc, options = {}) {
        shown.order.push('showTextDocument');
        shown.opened.push(doc.uri);
        shown.shows.push({ ...options });
        const editor = { document: doc, viewColumn: options.viewColumn || 2 };
        if (tabs && !group.tabs.some((t) => String(t.input.uri) === String(doc.uri))) group.tabs.push({ input: { uri: doc.uri } });
        if (tabs) { group.activeTab = group.tabs.find((t) => String(t.input.uri) === String(doc.uri)); vscode.window.tabGroups.activeTabGroup = group; }
        vscode.window.activeTextEditor = refocus > 0 ? (refocus--, undefined) : editor;
        return editor;
      },
    },
  };
  if (tabs) {
    vscode.window.tabGroups = {
      all: page ? [pageGroup, group] : [group],
      activeTabGroup: page ? pageGroup : group,
      onDidChangeTabs(f) { tabbing.push(f); return { dispose: () => { const i = tabbing.indexOf(f); if (i >= 0) tabbing.splice(i, 1); } }; },
      onDidChangeTabGroups(f) { grouping.push(f); return { dispose: () => { const i = grouping.indexOf(f); if (i >= 0) grouping.splice(i, 1); } }; },
    };
  }
  const pageToFront = () => { vscode.window.tabGroups.activeTabGroup = pageGroup; for (const f of grouping.slice()) f({ opened: [], closed: [], changed: [pageGroup, group] }); };
  const focusTo = (editor) => { vscode.window.activeTextEditor = editor; for (const f of active.slice()) f(editor); };
  const dropTabs = () => { const closed = group.tabs.splice(0); for (const f of tabbing.slice()) f({ opened: [], closed, changed: [] }); };
  const closeTabs = (tabsFirst = true) => { if (tabsFirst) dropTabs(); focusTo(undefined); if (!tabsFirst) dropTabs(); };
  return { vscode, shown, focusTo, closeTabs, pageToFront, listening: () => active.length + tabbing.length + grouping.length };
}

function backendOf(answers) {
  const calls = [];
  return { calls, savedData: async (op, args) => { calls.push([op, args]); const a = answers[op]; return typeof a === 'function' ? a(args, calls) : a; } };
}
const named = (label) => (items) => items.find((i) => i.label === label);

test('the commands: all four on OpenCode 2, /instructions alone on OpenCode 1, as the Claude Code page names them', () => {
  const mk = (two) => createOpenCodeStore({ vscode: fakeVscode().vscode, backend: backendOf({}), twoHere: () => two });
  assert.deepEqual(mk(true).pageCommands().map((c) => c.name), ['mcp', 'instructions', 'permissions', 'skills']);
  assert.deepEqual(mk(false).pageCommands().map((c) => c.name), ['instructions']);
  assert.equal(mk(false).runs('mcp'), false, 'OpenCode 1\'s /mcp stays `opencode mcp list`');
  assert.equal(mk(false).runs('permissions'), false);
  assert.deepEqual(COMMANDS.map((c) => c.icon), ['server', 'note', 'law', 'library']);
});

test('/permissions names the project in the title and the confirmation, removes the picked rule once confirmed, and reads the rules again', async () => {
  let rules = [{ id: 'psv_1', action: 'shell', resource: 'echo *', created: 0 }, { id: 'psv_2', action: 'webfetch', resource: 'https://e.example/*', created: 0 }];
  const backend = backendOf({
    permissions: () => ({ project: { id: 'p1', directory: '/work/proj' }, rules: rules.slice() }),
    removePermission: (a) => { rules = rules.filter((r) => r.id !== a.id); return true; },
  });
  const notes = [];
  const { vscode, shown } = fakeVscode({
    picks: [(items) => ({ item: items[0], button: items[0].buttons[0] }), (items) => ({ item: items[0], button: items[0].buttons[0] }), () => null],
    modals: [undefined, 'Remove'],
  });
  const store = createOpenCodeStore({ vscode, backend, cwd: () => '/work/proj/sub', twoHere: () => true, note: (t) => notes.push(t) });
  await store.run('permissions');
  assert.match(shown.picks[0].title, /the project at \/work\/proj/);
  /* The line over the list says where the rules came from, the card's answer named as such, and that a picked rule is
     removed only once the user confirms. */
  assert.match(shown.picks[0].placeholder, /\bwith Allow in this project\b/, 'the card\'s answer named as what saved them');
  assert.match(shown.picks[0].placeholder, /\bconfirm/i, 'a picked rule is removed only once confirmed');
  assert.deepEqual(shown.picks[0].items.map((i) => i.label), ['shell: echo *', 'webfetch: https://e.example/*']);
  assert.match(shown.modals[0].detail, /the project at \/work\/proj/, 'the confirmation says where the rule allows');
  assert.match(shown.modals[0].detail, /open now too/);
  assert.deepEqual(backend.calls.filter((c) => c[0] === 'removePermission').map((c) => c[1].id), ['psv_1'], 'declined once, removed the second time');
  assert.deepEqual(shown.picks[2].items.map((i) => i.label), ['webfetch: https://e.example/*'], 'the list read again');
  assert.deepEqual(backend.calls.map((c) => c[1].cwd), backend.calls.map(() => '/work/proj/sub'), 'for the conversation\'s folder');
  assert.match(notes[0], /Removed the permission rule "shell: echo \*"/);
});

test('/permissions in a folder outside a git repository says the rules apply to every such folder; a note says when none is saved', async () => {
  const notes = [];
  const store = createOpenCodeStore({ vscode: fakeVscode().vscode, backend: backendOf({ permissions: { project: { id: 'global', directory: '/tmp/x' }, rules: [] } }), twoHere: () => true, note: (t) => notes.push(t) });
  await store.run('permissions');
  assert.deepEqual(notes, ['OpenCode has no permission rules saved with Allow in this project for every folder outside a git repository.']);
});

test('/mcp lists the configured servers with their files and no state, and Add server… runs mcp add with what was asked', async () => {
  const servers = [{ name: 'docs', type: 'remote', url: 'https://d.example/mcp', disabled: false, file: '/home/u/.config/opencode/opencode.json' },
    { name: 'fs', type: 'local', command: ['npx', 'fs'], disabled: true, file: '' }];
  const backend = backendOf({ mcpServers: () => ({ servers: servers.slice(), project: '/work/proj/opencode.json', global: '/home/u/.config/opencode/opencode.json' }),
    addMcpServer: (a) => { servers.push({ name: a.name, type: 'local', command: a.command, disabled: false, file: '/work/proj/opencode.json' }); return { file: '/work/proj/opencode.json' }; } });
  const notes = [];
  const { vscode, shown } = fakeVscode({
    picks: [named('$(add) Add server…'), () => null],
    quick: [named('This folder'), named('Local')],
    inputs: ['srv', 'node "my server.js" --flag', 'TOKEN=abc'],
  });
  const store = createOpenCodeStore({ vscode, backend, cwd: () => '/work/proj', twoHere: () => true, note: (t) => notes.push(t) });
  await store.run('mcp');
  const first = shown.picks[0].items;
  assert.deepEqual(first.filter((i) => i.server).map((i) => [i.label, i.description]), [['docs', 'remote'], ['fs', 'local, disabled']]);
  assert.ok(first.every((i) => !/connected|failed|needs/i.test(`${i.description || ''} ${i.detail || ''}`)), 'no connection state');
  assert.match(first.find((i) => i.label === 'fs').detail, /inline configuration/);
  const add = backend.calls.find((c) => c[0] === 'addMcpServer')[1];
  assert.deepEqual({ name: add.name, global: add.global, command: add.command, environment: add.environment }, { name: 'srv', global: false, command: ['node', 'my server.js', '--flag'], environment: { TOKEN: 'abc' } });
  assert.match(notes[0], /Added the MCP server srv to \/work\/proj\/opencode\.json/);
  assert.ok(shown.picks.at(-1).items.some((i) => i.label === 'srv'), 'the list read again shows it');
  assert.equal(shown.picks[0].title, 'MCP servers for /work/proj', 'titled with the folder, as /skills and /instructions are');
});

test('a note of something done or of nothing there has a level of its own; a failure\'s note keeps none', async () => {
  const said = [];
  const note = (text, level) => said.push([text, level]);
  let rules = [{ id: 'psv_1', action: 'shell', resource: 'echo *', created: 0 }];
  const removing = createOpenCodeStore({ vscode: fakeVscode({ picks: [(items) => ({ item: items[0], button: items[0].buttons[0] })], modals: ['Remove'] }).vscode, twoHere: () => true, note,
    backend: backendOf({ permissions: () => ({ project: { id: 'p1', directory: '/w/p' }, rules: rules.slice() }), removePermission: (a) => { rules = rules.filter((r) => r.id !== a.id); return true; } }) });
  await removing.run('permissions');
  assert.deepEqual(said.splice(0), [['Removed the permission rule "shell: echo *". OpenCode asks again before doing that.', 'success'],
    ['OpenCode has no permission rules saved with Allow in this project for the project at /w/p.', 'info']]);
  const servers = [];
  const { vscode } = fakeVscode({ picks: [named('$(add) Add server…'), () => null], quick: [named('This folder'), named('Local')], inputs: ['srv', 'node s.js', ''] });
  await createOpenCodeStore({ vscode, twoHere: () => true, note, cwd: () => '/w/p',
    backend: backendOf({ mcpServers: () => ({ servers: servers.slice(), project: '/w/p/opencode.json', global: '' }), addMcpServer: (a) => { servers.push({ name: a.name, type: 'local', command: a.command, disabled: false, file: '/w/p/opencode.json' }); return { file: '/w/p/opencode.json' }; } }) }).run('mcp');
  assert.deepEqual(said.splice(0), [['Added the MCP server srv to /w/p/opencode.json.', 'success']]);
  await createOpenCodeStore({ vscode: fakeVscode().vscode, twoHere: () => true, note, backend: backendOf({ skills: { started: true, skills: [] } }) }).run('skills');
  assert.deepEqual(said.splice(0), [['OpenCode lists no skills for this folder.', 'info']]);
  const failed = [];
  await createOpenCodeStore({ vscode: fakeVscode().vscode, twoHere: () => true, note, fail: (what) => failed.push(what),
    backend: backendOf({ skills: () => { throw new Error('no server'); } }) }).run('skills');
  assert.deepEqual([failed, said], [['OpenCode\'s skills could not be read'], []], 'a failure goes to fail(), not to a note');
});

test('/skills lists them by where they come from and opens the SKILL.md picked', async () => {
  const backend = backendOf({ skills: { started: true, skills: [{ id: 'a', name: 'a', description: 'Project one', path: '/w/p/.opencode/skills/a/SKILL.md', scope: 'project' },
    { id: 'o', name: 'OpenCode', description: '', path: 'skill://opencode/SKILL.md', scope: 'builtin' }] } });
  const { vscode, shown } = fakeVscode({ picks: [named('a')] });
  await createOpenCodeStore({ vscode, backend, cwd: () => '/w/p', twoHere: () => true }).run('skills');
  assert.deepEqual(shown.picks[0].items.map((i) => i.label), ['Project', 'a', 'Built in', 'OpenCode']);
  assert.deepEqual(shown.opened.map((u) => [u.scheme, u.fsPath]), [['untitled', '/w/p/.opencode/skills/a/SKILL.md']], 'a SKILL.md that is not on this disk opens unsaved, not written');
  assert.deepEqual(shown.written, []);
});

test('/instructions: the folder\'s CLAUDE.md when OpenCode reads it in place of AGENTS.md; a file that is not there opens unsaved, nothing written', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-store-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const claude = path.join(dir, 'CLAUDE.md');
  fs.writeFileSync(claude, 'x');
  const globalFile = path.join(dir, 'config', 'AGENTS.md');
  const backend = backendOf({ instructions: { folders: [{ file: claude, exists: true, standsIn: true }], global: { file: globalFile, exists: false, standsIn: false }, claude: true } });
  const { vscode, shown } = fakeVscode({ picks: [named('CLAUDE.md'), named('AGENTS.md')] });
  const store = createOpenCodeStore({ vscode, backend, cwd: () => dir, twoHere: () => false });
  assert.ok(store.runs('instructions'), 'on OpenCode 1 too');
  await store.run('instructions');
  const items = shown.picks[0].items;
  assert.deepEqual(items.map((i) => i.label), ['Project', 'CLAUDE.md', 'Global', 'AGENTS.md']);
  assert.match(items[1].description, /reads it here, as this folder has no AGENTS\.md/);
  assert.equal(items[3].description, 'Every folder; none yet, so it opens as a new file', 'says what picking a file that is not there does');
  assert.deepEqual(shown.opened.map((u) => [u.scheme, u.fsPath]), [['file', claude]]);
  await store.run('instructions');
  assert.deepEqual(shown.opened.at(-1), { ...shown.opened.at(-1), scheme: 'untitled', fsPath: globalFile });
  assert.equal(fs.existsSync(globalFile), false);
  assert.deepEqual(shown.written, [], 'nothing is written before the user saves');
});

/* An instructions file in a folder of its own, and a backend that lists it as the folder's one. */
function oneInstructionsFile(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-store-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const claude = path.join(dir, 'CLAUDE.md');
  fs.writeFileSync(claude, 'x');
  return { dir, claude, backend: backendOf({ instructions: { folders: [{ file: claude, exists: true, standsIn: true }], global: null, claude: true } }) };
}

test('/instructions opens the file picked only once the pick is hidden, and the editor takes the focus', async (t) => {
  const { dir, claude, backend } = oneInstructionsFile(t);
  const { vscode, shown } = fakeVscode({ picks: [named('CLAUDE.md')] });
  await createOpenCodeStore({ vscode, backend, cwd: () => dir }).run('instructions');
  const at = (what) => shown.order.indexOf(what);
  assert.ok(at('hidden') >= 0, `the pick is hidden: ${shown.order.join(' ')}`);
  for (const call of ['stat', 'openTextDocument', 'showTextDocument']) {
    assert.ok(at(call) > at('hidden'), `${call} comes after the pick is hidden, when the focus it had is back on the page: ${shown.order.join(' ')}`);
  }
  assert.deepEqual(shown.opened.map((u) => u.fsPath), [claude], 'shown once');
  assert.ok(shown.shows.every((o) => o.preserveFocus !== true), 'the editor takes the focus');
  assert.equal(vscode.window.activeTextEditor && vscode.window.activeTextEditor.document.uri.fsPath, claude);
});

/* Long enough for a store made with settleMs: SETTLE to look again. */
const SETTLE = 5;
const settled = () => new Promise((r) => setTimeout(r, SETTLE * 4));

test('/instructions shows the file again once when the page takes the focus back a moment after the editor has it, and leaves a move to another file', async (t) => {
  const { dir, claude, backend } = oneInstructionsFile(t);
  for (const tabs of [false, true]) {
    const { vscode, shown, focusTo, listening } = fakeVscode({ picks: [named('CLAUDE.md')], tabs });
    await createOpenCodeStore({ vscode, backend, cwd: () => dir, refocusMs: 1000, settleMs: SETTLE }).run('instructions');
    assert.equal(shown.opened.length, 1);
    focusTo(undefined);
    await settled();
    assert.deepEqual(shown.opened.map((u) => u.fsPath), [claude, claude], `shown a second time, once the page took the focus (${tabs ? 'with' : 'without'} tab groups)`);
    assert.equal(shown.shows[1].viewColumn, 2, 'in the column it opened in');
    assert.equal(vscode.window.activeTextEditor && vscode.window.activeTextEditor.document.uri.fsPath, claude, 'the file has the focus');
    assert.equal(listening(), 0, 'and it watches no more');
    focusTo(undefined);
    await settled();
    assert.equal(shown.opened.length, 2, 'the page taking the focus later is left alone');
  }

  const other = fakeVscode({ picks: [named('CLAUDE.md')] });
  await createOpenCodeStore({ vscode: other.vscode, backend, cwd: () => dir, refocusMs: 1000, settleMs: SETTLE }).run('instructions');
  other.focusTo({ document: { uri: { fsPath: path.join(dir, 'notes.txt') } }, viewColumn: 1 });
  other.focusTo(undefined);
  await settled();
  assert.equal(other.shown.opened.length, 1, 'a move to another file first is the user\'s, and nothing is shown again after it');

  const late = fakeVscode({ picks: [named('CLAUDE.md')] });
  await createOpenCodeStore({ vscode: late.vscode, backend, cwd: () => dir, refocusMs: 30, settleMs: SETTLE }).run('instructions');
  await new Promise((r) => setTimeout(r, 60));
  late.focusTo(undefined);
  await settled();
  assert.deepEqual([late.shown.opened.length, late.listening()], [1, 0], 'once the time is over the page may take the focus');
});

test('/instructions shows the file again once when the page\'s group becomes the active one a moment after the file has the focus, the file still the active text editor', async (t) => {
  const { dir, claude, backend } = oneInstructionsFile(t);
  const { vscode, shown, pageToFront, listening } = fakeVscode({ picks: [named('CLAUDE.md')], tabs: true, page: true });
  await createOpenCodeStore({ vscode, backend, cwd: () => dir, refocusMs: 1000, settleMs: SETTLE }).run('instructions');
  assert.equal(shown.opened.length, 1);
  assert.equal(vscode.window.tabGroups.activeTabGroup.viewColumn, 2, 'the file opens in the group beside the page\'s, which has the focus');
  pageToFront();
  assert.equal(vscode.window.activeTextEditor && vscode.window.activeTextEditor.document.uri.fsPath, claude, 'the window still names the file the active text editor');
  await settled();
  assert.deepEqual(shown.opened.map((u) => u.fsPath), [claude, claude], 'shown a second time, once the page\'s group took the focus');
  assert.equal(shown.shows[1].viewColumn, 2, 'in the column it opened in');
  assert.equal(vscode.window.tabGroups.activeTabGroup.viewColumn, 2, 'its group is the active one again');
  assert.equal(listening(), 0, 'and it watches no more');
  pageToFront();
  await settled();
  assert.equal(shown.opened.length, 2, 'the page taking the focus later is left alone');
});

test('/instructions leaves the file closed when its tab is closed right after it opened, alone or with every editor, whichever the window reports first', async (t) => {
  const { dir, backend } = oneInstructionsFile(t);
  for (const tabsFirst of [true, false]) {
    const { vscode, shown, closeTabs, listening } = fakeVscode({ picks: [named('CLAUDE.md')], tabs: true });
    await createOpenCodeStore({ vscode, backend, cwd: () => dir, refocusMs: 1000, settleMs: SETTLE }).run('instructions');
    assert.equal(shown.opened.length, 1);
    closeTabs(tabsFirst);
    await settled();
    const when = tabsFirst ? 'the tabs gone before the active editor' : 'the active editor gone before the tabs';
    assert.deepEqual([shown.opened.length, vscode.window.tabGroups.all[0].tabs.length], [1, 0], `not shown again, ${when}`);
    assert.equal(listening(), 0, `and it watches no more, ${when}`);
  }
});

test('/instructions shows the file again, in the same column, when the focus went back to the page as it opened', async (t) => {
  const { dir, claude, backend } = oneInstructionsFile(t);
  const { vscode, shown } = fakeVscode({ picks: [named('CLAUDE.md')], refocus: 1 });
  await createOpenCodeStore({ vscode, backend, cwd: () => dir }).run('instructions');
  assert.deepEqual(shown.opened.map((u) => u.fsPath), [claude, claude], 'shown a second time');
  assert.equal(shown.shows[1].viewColumn, 2, 'in the column it opened in');
  assert.ok(shown.shows.every((o) => o.preserveFocus !== true), 'taking the focus each time');
  assert.equal(vscode.window.activeTextEditor && vscode.window.activeTextEditor.document.uri.fsPath, claude, 'the file has the focus');
});

test('/permissions\' question for a rule with a long command keeps to the screen, and Remove on the question asked again removes it', async () => {
  const { MORE } = require('../../../src/long-dialog');
  const { probe, problems } = require('../../../test/lib/long-dialog-probe');
  const resource = `node scripts/release.js ${'--channel stable --dry-run false --notes "a long note" '.repeat(20)}*`;
  let rules = [{ id: 'psv_1', action: 'shell', resource, created: 0 }];
  const backend = backendOf({
    permissions: () => ({ project: { id: 'p1', directory: `/work/${'deep/'.repeat(80)}proj` }, rules: rules.slice() }),
    removePermission: (a) => { rules = rules.filter((r) => r.id !== a.id); return true; },
  });
  const removeIt = (items) => ({ item: items[0], button: items[0].buttons[0] });
  const { vscode } = fakeVscode({ picks: [removeIt, removeIt, () => null] });
  vscode.Uri.from = (parts) => ({ ...parts, toString() { return `${parts.scheme}:${parts.path}?${parts.query}`; } });
  const p = probe(vscode);
  p.script(MORE, undefined, MORE, 'Remove');
  const store = createOpenCodeStore({ vscode, backend, cwd: () => '/work/proj', twoHere: () => true, note: () => {} });
  await store.run('permissions');
  const [first, again, third, fourth] = p.calls;
  assert.deepEqual(problems(first), [], 'the question keeps to what fits on the screen');
  assert.ok(first.buttons.includes(MORE), `and has ${MORE}`);
  assert.ok(p.docs[0] && p.docs[0].text.includes(resource), `${MORE} opens the whole rule`);
  assert.deepEqual([again.message, again.buttons], [first.message, first.buttons], 'then the same question is asked again');
  assert.deepEqual([third.message, fourth.message, rules.length], [first.message, first.message, 0], 'Cancel there leaves the rule; Remove on the question asked again removes it');
});
