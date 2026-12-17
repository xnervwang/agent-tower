// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Open diff on an edit's or a write's row, as Claude Code's panel has it: the change that call made in VS Code's diff,
 * the whole file where the file as it is now holds the edit, else the changed parts.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const P = require('../../media/chat.js');
const { toolDiffSides } = require('../../src/host/tool-diff');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const T = 1700000000000;
const settle = () => new Promise((r) => setTimeout(r, 30));
/* Waits until `done()` holds: the file is read on a loaded machine too, and the bound only ends a run that hangs, for
   the check after it to say what did not happen. */
const until = async (done) => { for (const end = Date.now() + 30000; !done() && Date.now() < end;) await settle(); };
const callOf = (name, input, engine = 'claude') => {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine });
  s = vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: T }, { type: 'toolCall', id: 'c1', name, input, at: T + 1 }], s, T + 1);
  return { s, item: s.items.find((i) => i.kind === 'tool') };
};

test('the sides: the whole file around an edit that is in it, else the changed parts; a write against nothing', () => {
  const edit = callOf('Edit', { file_path: '/w/a.js', old_string: 'let x = 1;', new_string: 'let x = 2;' }).item;
  assert.deepEqual(toolDiffSides(edit, 'a\nlet x = 2;\nb\n'), { before: 'a\nlet x = 1;\nb\n', after: 'a\nlet x = 2;\nb\n', whole: true });
  assert.deepEqual(toolDiffSides(edit, 'a\nchanged since\n'), { before: 'let x = 1;', after: 'let x = 2;', whole: false }, 'the file no longer holds it');
  assert.deepEqual(toolDiffSides(edit, 'let x = 2;\nlet x = 2;\n').whole, false, 'nor where it is there twice');
  assert.deepEqual(toolDiffSides(edit, null).whole, false, 'nor where the file cannot be read');
  const multi = callOf('MultiEdit', { file_path: '/w/a.js', edits: [{ old_string: 'one', new_string: 'ONE' }, { old_string: 'two', new_string: 'TWO' }] }).item;
  assert.deepEqual(toolDiffSides(multi, 'ONE and TWO'), { before: 'one and two', after: 'ONE and TWO', whole: true });
  assert.deepEqual(toolDiffSides(multi, ''), { before: 'one\n…\ntwo', after: 'ONE\n…\nTWO', whole: false });
  const write = callOf('Write', { file_path: '/w/n.txt', content: 'hello\n' }).item;
  assert.deepEqual(toolDiffSides(write, 'hello\n'), { before: '', after: 'hello\n', whole: true });
  const cut = { ...edit, input: '{"file_path": "/w/a.js", "old_st' };
  assert.deepEqual(toolDiffSides(cut, null), { before: 'let x = 1;', after: 'let x = 2;', whole: false }, 'an input cut short falls back on its change rows');
  assert.equal(toolDiffSides(callOf('Bash', { command: 'ls' }).item, ''), null);
});

test('the sides of an edit you declined are what it asked for, not the file read now, which it left as it was', () => {
  const edit = callOf('Edit', { file_path: '/w/a.js', old_string: 'let x = 1;', new_string: 'let x = 2;' }).item;
  const declined = { ...edit, state: 'error', result: "The user doesn't want to proceed with this tool use." };
  assert.deepEqual(toolDiffSides(declined, 'a\nlet x = 2;\nb\n'), { before: 'let x = 1;', after: 'let x = 2;', whole: false },
    'the file holding its new text once does not make it the whole file');
  assert.deepEqual(toolDiffSides(edit, 'a\nlet x = 2;\nb\n').whole, true, 'an edit that went through is the whole file');
});

test('the sides of an edit that failed are what it asked to change, its old text against its new, as the panel opens them', () => {
  for (const engine of ['claude', 'opencode']) {
    const edit = callOf(engine === 'claude' ? 'Edit' : 'edit', engine === 'claude' ? { file_path: '/w/a.js', old_string: 'let x = 1;', new_string: 'let x = 2;' }
      : { filePath: '/w/a.js', oldString: 'let x = 1;', newString: 'let x = 2;' }, engine).item;
    const failed = { ...edit, state: 'error', result: 'String to replace not found in file.' };
    assert.deepEqual(toolDiffSides(failed, 'a\nlet x = 2;\nb\n'), { before: 'let x = 1;', after: 'let x = 2;', whole: false },
      `${engine}: the file it did not change says nothing of the edit, even where it holds the new text once`);
    assert.deepEqual(toolDiffSides(failed, null), { before: 'let x = 1;', after: 'let x = 2;', whole: false }, `${engine}: nor where it cannot be read`);
  }
});

test('the button is on an edit\'s or a write\'s row of a page other than Codex\'s, and asks the extension for that row', () => {
  const edit = callOf('Edit', { file_path: '/w/a.js', old_string: 'a', new_string: 'b' }).item;
  assert.equal(P.opensDiff(edit, 'Claude Code'), true);
  assert.equal(P.opensDiff(edit, 'OpenCode'), true);
  assert.equal(P.opensDiff(edit, 'Codex'), false, "Codex's page has its turn's change card");
  const failed = { ...edit, state: 'error', result: 'String to replace not found in file.' };
  assert.equal(P.opensDiff(failed, 'Claude Code'), true, 'an edit that failed opens what it asked to change, as the panel\'s row of it does');
  assert.equal(P.opensDiff({ ...callOf('edit', { filePath: '/w/a.js', oldString: 'a', newString: 'b' }, 'opencode').item, state: 'error', result: 'oldString not found in content' }, 'OpenCode'), true,
    'on an OpenCode page too');
  assert.equal(P.opensDiff(failed, 'Codex'), false);
  const write = callOf('Write', { file_path: '/w/n.txt', content: 'hello\n' }).item;
  assert.equal(P.opensDiff(write, 'Claude Code'), true);
  assert.equal(P.opensDiff({ ...write, state: 'error', result: 'EACCES: permission denied' }, 'Claude Code'), false,
    'a write that failed has none: the panel\'s row of one opens its text in an editor instead');
  assert.equal(P.opensDiff(callOf('Bash', { command: 'ls' }).item, 'Claude Code'), false);
  assert.match(PAGE, /if \(entry\.item && entry\.item\.id\) api\.postMessage\(\{ type: 'openToolDiff', itemId: entry\.item\.id \}\);/);
  assert.match(PAGE, /if \(entry\.diffAct\) entry\.diffAct\.hidden = !P\.opensDiff\(item, AGENT\) && !\(HR && HR\.opensDiff\(item, card, AGENT\)\);/);
});

test('the panel opens that change in VS Code\'s diff, named as Claude Code\'s panel names it', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tool-diff-'));
  const file = path.join(dir, 'a.js');
  fs.writeFileSync(file, 'top\nlet x = 2;\n');
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = Object.assign(createFakeConversation({ turns: [] }), { engine: 'claude' });
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
  try {
    panel.fromPage({ type: 'ready' });
    chat.state = callOf('Edit', { file_path: file, old_string: 'let x = 1;', new_string: 'let x = 2;' }).s;
    const id = chat.state.items.find((i) => i.kind === 'tool').id;
    panel.fromPage({ type: 'openToolDiff', itemId: id });
    await until(() => vscode.rec.commands.some((c) => c[0] === 'vscode.diff'));
    const diff = vscode.rec.commands.find((c) => c[0] === 'vscode.diff');
    assert.ok(diff, 'vscode.diff ran');
    assert.equal(diff[3], 'a.js (Claude’s edit)');
    panel.fromPage({ type: 'openToolDiff', itemId: 'nothing' });
    await settle();
    assert.equal(vscode.rec.commands.filter((c) => c[0] === 'vscode.diff').length, 1, 'a row it does not know opens nothing');
  } finally { chat.dispose(); }
});
