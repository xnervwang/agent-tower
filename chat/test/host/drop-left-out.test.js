// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Files dropped on a chat page from VS Code's Explorer: the @ references made of them name in their note each path
 * left out, the paths not on this machine and those that could not be read, also when others went in, and how many
 * past the limit of a drop were not looked at (src/host/mentions.js refsOfFiles, leftOutNote); the page's panel hands
 * the limit and the count of those past it to addFiles. A drag VS Code took from the page because Shift was not held
 * ('dropHint') has VS Code say to hold Shift, in the Claude Code panel's words with the page's agent named.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const mentions = require('../../src/host/mentions');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');

const ROOT = path.join(__dirname, '..', '..');

test('the note of a drop names the paths that are not on this machine and those that could not be read, also beside those that went in', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drop-left-out-'));
  try {
    const here = path.join(dir, 'notes.txt');
    fs.writeFileSync(here, 'notes\n');
    const gone = path.join(dir, 'gone', 'report.txt');
    const all = mentions.refsOfFiles([gone], { folders: [dir] });
    assert.deepEqual(all.refs, []);
    assert.equal(all.note, `This path is not on this machine, so it was not added: ${gone}.`);
    const mixed = mentions.refsOfFiles([here, gone], { folders: [dir] });
    assert.deepEqual(mixed.refs.map((r) => r.token), ['@notes.txt']);
    assert.equal(mixed.note, `This path is not on this machine, so it was not added: ${gone}.`, 'one left out beside one that went in is named too');
    assert.equal(mentions.refsOfFiles([here], { folders: [dir] }).note, '', 'nothing to say when every one went in');
    const denied = (p) => { const e = new Error('denied'); e.code = p.endsWith('locked.txt') ? 'EACCES' : 'ENOENT'; throw e; };
    const two = mentions.refsOfFiles(['/x/a.txt', '/x/b.txt', '/x/locked.txt'], { stat: denied });
    assert.equal(two.note, '2 paths are not on this machine, so they were not added: /x/a.txt, /x/b.txt. This path could not be read, so it was not added: /x/locked.txt.');
    assert.equal(mentions.refsOfFiles([dir], { folders: [dir] }).note, 'There is no file to add.', 'the workspace folder itself adds nothing, with nothing to name');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the note says how many past the limit of a drop were not looked at, and names at most three paths', () => {
  assert.equal(mentions.leftOutNote({ added: 20, more: 5, max: 20 }), 'Only the first 20 were looked at; 5 more were not added.');
  assert.equal(mentions.leftOutNote({ added: 20, more: 1, max: 20 }), 'Only the first 20 were looked at; 1 more was not added.');
  assert.equal(mentions.leftOutNote({ missing: ['/a', '/b', '/c', '/d', '/e'] }), '5 paths are not on this machine, so they were not added: /a, /b, /c and 2 more.');
  assert.equal(mentions.leftOutNote({ added: 3 }), '');
});

/* A panel of a conversation of `engine` whose addFiles is `addFiles`. */
function panelOf(engine, addFiles) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = { engine, on: () => () => {}, send() {}, abort() {}, setModel: async () => {}, dispose() {}, attachments: () => ({ files: true }) };
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {}, addFiles });
  panel.fromPage({ type: 'ready' });
  return { vscode, panel, chat };
}

test('a drop of more files than a drop takes hands addFiles the first MAX_FILES and how many more, and the page gets its note beside the references', async () => {
  let asked = null;
  const { panel, chat } = panelOf('opencode', async (paths, o) => { asked = { paths, o }; return mentions.refsOfFiles(paths, { stat: () => ({ isDirectory: () => false }), folders: ['/w'], ...o }); });
  try {
    const paths = Array.from({ length: 23 }, (_, i) => `/w/f${i + 1}.txt`);
    panel.fromPage({ type: 'dropFiles', paths: [...paths, paths[0]] });
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(asked.paths.length, 20);
    assert.deepEqual(asked.o, { more: 3, max: 20 });
    assert.equal(panel.posted.filter((m) => m.type === 'compose')[0].refs.length, 20);
    assert.deepEqual(panel.posted.filter((m) => m.type === 'note').map((m) => m.text), ['Only the first 20 were looked at; 3 more were not added.']);
  } finally { chat.dispose(); }
});

test('a drag VS Code took because Shift was not held has VS Code say to hold Shift, naming the page\'s agent', () => {
  const said = {};
  for (const engine of ['claude', 'codex', 'opencode', 'antigravity']) {
    const { vscode, panel, chat } = panelOf(engine, null);
    try {
      panel.fromPage({ type: 'dropHint' });
      said[engine] = vscode.rec.infos.slice();
    } finally { chat.dispose(); }
  }
  assert.deepEqual(said, {
    claude: ['Start dragging, then hold Shift to drop files into Claude Code'],
    codex: ['Start dragging, then hold Shift to drop files into Codex'],
    opencode: ['Start dragging, then hold Shift to drop files into OpenCode'],
    antigravity: ['Start dragging, then hold Shift to drop files into Antigravity'],
  });
});
