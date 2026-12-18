// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The @ list keeping up with files made, deleted or renamed outside VS Code (src/host/file-search.js clearOnFileChanges,
 * wired in index.js): once VS Code's file watcher reports a file created or deleted, or a workspace folder comes or
 * goes, the next search reads the workspace again rather than keeping the list it read for its 30 seconds; a change to
 * a file's contents leaves the list alone. A read under way when the list is cleared is neither kept nor read twice over.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const { vscode, control } = fake.create();
fake.install(vscode);
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-at-watch-'));
const ROOT = path.join(__dirname, '..', '..');
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const { createFileSearch, clearOnFileChanges } = require('../../src/host/file-search');

/* A workspace folder on disk with these files in it. */
function folderWith(t, names) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'na-at-watch-ws-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const n of names) {
    fs.mkdirSync(path.dirname(path.join(root, n)), { recursive: true });
    fs.writeFileSync(path.join(root, n), n);
  }
  return root;
}
/* Every file under `dirs`, as findFiles gives them. */
function walk(dirs) {
  const out = [];
  const go = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) go(p); else out.push(vscode.Uri.file(p));
    }
  };
  for (const d of dirs) go(d);
  return out;
}
/* The fake's workspace reading the disk: findFiles counts its calls and, while `gate` is set, reads the files at once
   and waits for it before it answers. */
function diskWorkspace() {
  const disk = { reads: 0, gate: null };
  vscode.workspace.findFiles = async () => {
    disk.reads += 1;
    const found = walk((vscode.workspace.workspaceFolders || []).map((f) => f.uri.fsPath));
    if (disk.gate) await disk.gate;
    return found;
  };
  vscode.workspace.asRelativePath = (u) => {
    const own = (vscode.workspace.workspaceFolders || []).map((f) => f.uri.fsPath).find((r) => u.fsPath.startsWith(r + path.sep));
    return own ? path.relative(own, u.fsPath).split(path.sep).join('/') : u.fsPath;
  };
  return disk;
}
const filesOf = (items) => items.filter((x) => !x.folder).map((x) => x.rel).sort();

test('a file made or deleted outside VS Code is in the @ list, or gone from it, at the next search once the watcher reports it', async (t) => {
  const root = folderWith(t, ['a.txt', 'src/main.js']);
  control.setFolders([root]);
  const disk = diskWorkspace();
  const files = createFileSearch({ vscode, ignoreGit: () => false, now: () => 0 });
  const watching = clearOnFileChanges({ vscode, files });
  const w = control.state.watchers.filter((x) => !x.disposed).pop();
  assert.ok(w, 'it watches the workspace');
  assert.equal(w.pattern, '**/*', 'with a glob of its own, which VS Code serves from the watcher it runs on the workspace folders');
  assert.deepEqual(w.ignores, { create: false, change: true, delete: false }, 'for files made and deleted, not for changes to their contents');
  const search = async () => filesOf(await files.search('', 100));

  assert.deepEqual(await search(), ['a.txt', 'src/main.js']);
  fs.writeFileSync(path.join(root, 'notes.md'), 'n');
  assert.deepEqual(await search(), ['a.txt', 'src/main.js'], 'with no word from the watcher, the list read is kept');
  control.fileEvent('create', vscode.Uri.file(path.join(root, 'notes.md')));
  assert.deepEqual(await search(), ['a.txt', 'notes.md', 'src/main.js'], 'once the watcher reports the file, the next search lists it');

  const reads = disk.reads;
  control.fileEvent('change', vscode.Uri.file(path.join(root, 'a.txt')));
  await search();
  assert.equal(disk.reads, reads, 'a change to a file\'s contents reads nothing again');

  fs.unlinkSync(path.join(root, 'a.txt'));
  control.fileEvent('delete', vscode.Uri.file(path.join(root, 'a.txt')));
  assert.deepEqual(await search(), ['notes.md', 'src/main.js'], 'a file deleted is gone at the next search');

  fs.renameSync(path.join(root, 'notes.md'), path.join(root, 'kept.md'));
  control.fileEvent('delete', vscode.Uri.file(path.join(root, 'notes.md')));
  control.fileEvent('create', vscode.Uri.file(path.join(root, 'kept.md')));
  assert.deepEqual(await search(), ['kept.md', 'src/main.js'], 'a rename, a delete and a create to the watcher, lists the new name alone');

  const other = folderWith(t, ['other.txt']);
  control.setFolders([root, other]);
  assert.deepEqual(await search(), ['kept.md', 'other.txt', 'src/main.js'], 'a workspace folder added is read at the next search');
  control.setFolders([root]);
  assert.deepEqual(await search(), ['kept.md', 'src/main.js'], 'and one taken away is gone from it');

  watching.dispose();
  assert.equal(w.disposed, true, 'disposing it lets the watcher go');
  fs.writeFileSync(path.join(root, 'late.txt'), 'l');
  control.fileEvent('create', vscode.Uri.file(path.join(root, 'late.txt')));
  assert.deepEqual(await search(), ['kept.md', 'src/main.js'], 'after which the list waits out its time again');
});

test('a read under way when the list is cleared is not kept, and the next read waits for it rather than running beside it', async (t) => {
  const root = folderWith(t, ['a.txt']);
  control.setFolders([root]);
  const disk = diskWorkspace();
  const files = createFileSearch({ vscode, ignoreGit: () => false, now: () => 0 });
  let open;
  disk.gate = new Promise((r) => { open = r; });
  const first = files.search('', 100);
  await new Promise((r) => setImmediate(r));
  assert.equal(disk.reads, 1, 'the first search reads the workspace');

  fs.writeFileSync(path.join(root, 'b.txt'), 'b');
  files.clear();
  const second = files.search('', 100);
  const third = files.search('', 100);
  await new Promise((r) => setImmediate(r));
  assert.equal(disk.reads, 1, 'searches after the clear wait for the read under way');

  disk.gate = null;
  open();
  await first;
  assert.deepEqual(filesOf(await second), ['a.txt', 'b.txt'], 'a search after the clear gets a list read after it');
  assert.deepEqual(filesOf(await third), ['a.txt', 'b.txt']);
  assert.equal(disk.reads, 2, 'read once more for both of them');
  assert.deepEqual(filesOf(await files.search('', 100)), ['a.txt', 'b.txt'], 'and that list is the one kept');
  assert.equal(disk.reads, 2);
});

test('the chat page\'s @ list, through the extension, lists a file made outside VS Code once the watcher reports it, and drops one deleted', async (t) => {
  const root = folderWith(t, ['a.txt']);
  control.setFolders([root]);
  diskWorkspace();
  control.state.config['agentTower.chat.respectGitIgnore'] = false;
  const extension = require('../../index');
  t.after(() => extension.deactivate());
  const memento = (m = new Map()) => ({ get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { if (v === undefined) m.delete(k); else m.set(k, v); }, keys: () => [...m.keys()] });
  const api = extension.activate({
    subscriptions: [], secrets: control.secrets, extensionPath: ROOT, extensionUri: vscode.Uri.file(ROOT),
    globalStorageUri: vscode.Uri.file(path.join(HOME, 'storage')), globalState: memento(), workspaceState: memento(),
    extension: { packageJSON: { version: '0.0.1' } },
  }, {});
  await api.test.registered;
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => opened.push(uri.toString());
  await control.state.handlers['agentTower.chat.newConversation']();
  const id = opened[0].slice('agenttowerchat-session:/'.length).split('/')[0];
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const panel = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${id}` })), panel);
  panel.fromPage({ type: 'ready' });
  let seq = 0;
  const atList = async () => {
    seq += 1;
    const mine = seq;
    panel.fromPage({ type: 'findFiles', query: '', seq: mine });
    const end = Date.now() + 10000;
    for (;;) {
      const m = panel.webview.posted.find((x) => x.type === 'files' && x.seq === mine);
      if (m) return filesOf(m.items);
      if (Date.now() > end) throw new Error(`no files message ${mine}`);
      await new Promise((r) => setTimeout(r, 20));
    }
  };

  assert.deepEqual(await atList(), ['a.txt']);
  fs.writeFileSync(path.join(root, 'made-outside.txt'), 'm');
  control.fileEvent('create', vscode.Uri.file(path.join(root, 'made-outside.txt')));
  assert.deepEqual(await atList(), ['a.txt', 'made-outside.txt'], 'the file made outside VS Code is listed at once');
  fs.unlinkSync(path.join(root, 'a.txt'));
  control.fileEvent('delete', vscode.Uri.file(path.join(root, 'a.txt')));
  assert.deepEqual(await atList(), ['made-outside.txt'], 'and the one deleted is gone');
  panel.dispose();
});
