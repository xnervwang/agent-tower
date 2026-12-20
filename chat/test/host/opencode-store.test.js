// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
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
   or null), whose input boxes and modals take the next of `inputs` and `modals`. */
function fakeVscode({ picks = [], inputs = [], modals = [], quick = [] } = {}) {
  const shown = { picks: [], inputs: [], modals: [], opened: [], written: [] };
  const Uri = {
    file: (p) => ({ scheme: 'file', fsPath: p, path: p, with(o) { return { ...this, ...o }; } }),
  };
  const vscode = {
    Uri,
    ThemeIcon: class { constructor(id) { this.id = id; } },
    QuickPickItemKind: { Separator: -1 },
    workspace: {
      fs: { stat: async (u) => { if (!fs.existsSync(u.fsPath)) throw new Error('ENOENT'); return {}; }, writeFile: async (u) => { shown.written.push(u.fsPath); } },
      openTextDocument: async (u) => ({ uri: u }),
    },
    window: {
      createQuickPick() {
        const h = { accept: [], button: [], hide: [] };
        const q = {
          items: [], selectedItems: [], title: '', placeholder: '',
          onDidAccept: (f) => h.accept.push(f), onDidTriggerItemButton: (f) => h.button.push(f), onDidHide: (f) => h.hide.push(f),
          hide: () => h.hide.forEach((f) => f()), dispose() {},
          show() {
            shown.picks.push({ title: q.title, placeholder: q.placeholder, items: q.items.map((i) => ({ ...i })) });
            const next = picks.shift();
            setImmediate(() => {
              const r = next ? next(q.items) : null;
              if (!r) { q.hide(); return; }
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
      showTextDocument: async (doc) => { shown.opened.push(doc.uri); },
    },
  };
  return { vscode, shown };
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
  assert.match(items[3].description, /none yet/);
  assert.deepEqual(shown.opened.map((u) => [u.scheme, u.fsPath]), [['file', claude]]);
  await store.run('instructions');
  assert.deepEqual(shown.opened.at(-1), { ...shown.opened.at(-1), scheme: 'untitled', fsPath: globalFile });
  assert.equal(fs.existsSync(globalFile), false);
  assert.deepEqual(shown.written, [], 'nothing is written before the user saves');
});
