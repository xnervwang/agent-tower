// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code panel's two languages, contributed under its ids (package.json), and where a chat page's texts open
 * in them (chat/src/host/open-content.js, chat/src/ui/chat-panel.js): a call's IN or OUT box, a web fetch's Fetched,
 * and the changed parts of an edit in a diff. Run against the chat tests' fake editor, with made-up ids.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ bad, eq, root, tmp }) => {
  const oc = require(path.join(root, 'chat', 'src', 'host', 'open-content.js'));
  const vm = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const { ChatPanel } = require(path.join(root, 'chat', 'src', 'ui', 'chat-panel.js'));
  const { createFakeVscode, createFakePanel, Uri } = require(path.join(root, 'chat', 'test', 'ui', 'fake-vscode.js'));
  const { createFakeConversation } = require(path.join(root, 'chat', 'test', 'ui', 'fake-conversation.js'));
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

  /* The languages and their defaults, as the Claude Code panel contributes them. */
  eq([oc.WRAPPED_TEXT, oc.CHANGED_PARTS], ['claude-wrapped-text', 'claude-changed-parts'], 'the languages are under the Claude Code panel\'s ids');
  eq(pkg.contributes.languages.filter((l) => l.id === oc.WRAPPED_TEXT || l.id === oc.CHANGED_PARTS),
    [{ id: 'claude-wrapped-text', aliases: ['Plain Text (wrapped)'] }, { id: 'claude-changed-parts', aliases: [] }],
    'Plain Text (wrapped) is named in the editor\'s list of languages; the changed parts are not');
  eq(pkg.contributes.configurationDefaults, {
    '[claude-wrapped-text]': { 'editor.wordWrap': 'on', 'editor.unicodeHighlight.ambiguousCharacters': false, 'editor.unicodeHighlight.invisibleCharacters': false },
    '[claude-changed-parts]': { 'editor.lineNumbers': 'off' },
  }, 'the wrapped text wraps and marks no ambiguous or invisible characters; the changed parts show no line numbers; nothing else has a default');

  /* Which parts ask to wrap. */
  const long = `${Array(400).fill('word').join(' ')}\n${Array.from({ length: 60 }, (_, i) => String(i)).join('\n')}`;
  const prose = 'The build failed because the test runner could not find its fixtures folder.\nMoving them back under the package fixed it, and every test passes again.';
  const json = '{\n  "id": "f3a91c07",\n  "state": "done"\n}';
  const pw = (tool, part, text) => oc.partWraps({ tool, part, text });
  eq([pw('Bash', 'input', '{\n"command": "ls"\n}'), pw('Read', 'input', '{}'), pw('exec_command', 'input', 'x\ny')], [true, true, true],
    'a call\'s input always asks to wrap');
  eq(['Bash', 'bash', 'shell', 'exec_command', 'TaskOutput'].map((t) => pw(t, 'output', long)), [false, false, false, false, false],
    'what a shell printed does not, as Claude Code, OpenCode and Codex name their shell calls');
  eq(['Bash', 'exec_command'].map((t) => [pw(t, 'output', prose), pw(t, 'output', json)]), [[false, false], [false, false]],
    'not even prose or JSON a shell printed');
  eq(['Agent', 'Task', 'WebFetch', 'webfetch', 'web_search', 'Skill', 'ScheduleWakeup', 'EnterPlanMode'].map((t) => pw(t, 'output', 'one\n  two\tthree')),
    [true, true, true, true, true, true, true, true], 'the output of a tool whose output is prose does, whatever it looks like');
  eq([pw('mcp__notes__read', 'output', prose), pw('Read', 'output', prose), pw('mcp__notes__read', 'output', json), pw('Read', 'output', '[1, 2]')],
    [true, true, true, true], 'any other output does when it reads as prose or is JSON');
  const code = '     1\tconst a = 1;\n     2\tmodule.exports = { a };';
  const listing = '-rw-r--r--  1 dev  staff   4096 Dec  1 10:00 README.md\n-rw-r--r--  1 dev  staff  12034 Dec  1 10:00 package.json';
  const table = '| name | state |\n| the first of the two rows in this table of results | done |';
  const indented = 'Some words come before the code that follows below it here.\n    if (ready) start();';
  const drawn = 'The steps of the release, one after another, as the pipeline runs:\nbuild \u2500\u2500> test \u2500\u2500> deploy';
  eq([code, listing, table, indented, drawn, 'short words\nonly here'].map((t) => pw('Read', 'output', t)), [false, false, false, false, false, false],
    'nor code, a listing in columns, a table, indented code, a drawing, or lines too short to tell');
  eq([oc.readsAsProse('- The first item of the list is a sentence long enough to be read.\n- And the second one, which is about as long as that.'),
    oc.readsAsProse('> A quoted line that is long enough to count among the lines that are read.'),
    oc.readsAsProse('\u8fd9\u662f\u4e00\u6bb5\u8db3\u591f\u957f\u7684\u4e2d\u6587\u8bf4\u660e\uff0c\u7528\u6765\u786e\u8ba4\u4e2d\u6587\u7684\u6210\u6bb5\u6587\u5b57\u540c\u6837\u88ab\u5f53\u6210\u6587\u5b57\uff0c\u800c\u4e0d\u662f\u4ee3\u7801\u6216\u8868\u683c\u3002')],
  [true, true, true], 'a list, a quote and Chinese prose read as prose');
  const page = Array(300).fill('Each of these lines is a sentence of plain words, as long as most are.').join('\n');
  eq([page.length > 20000, oc.readsAsProse(`${page}\n| a | b |`), oc.readsAsProse(`| a | b |\n${page}`)], [true, true, false],
    'only the first 20000 characters are read: a table after them is not seen');

  /* Opening: the language before it shows, plain text left as it is otherwise. */
  const opener = (opts = {}) => {
    const seen = { opened: [], set: [], shown: [] };
    const vscode = {
      Uri: { from: (o) => ({ ...o, toString: () => `${o.scheme}:${o.path}?${o.query}` }) },
      workspace: {
        registerTextDocumentContentProvider: () => ({ dispose() {} }),
        openTextDocument: async (uri) => { seen.opened.push(uri.path); return { uri, languageId: opts.guessed || 'plaintext' }; },
      },
      languages: {
        setTextDocumentLanguage: async (doc, id) => {
          seen.set.push(id);
          if (opts.refuse) throw new Error(`Unknown language id: ${id}`);
          return { ...doc, languageId: id };
        },
      },
      window: { showTextDocument: async (doc) => { seen.shown.push(doc.languageId); } },
    };
    return { vscode, seen };
  };
  const a = opener();
  await oc.openContent(a.vscode, { title: 'Bash output', text: long, wraps: false });
  await oc.openContent(a.vscode, { title: 'Bash output', text: Array(400).fill('word').join(' '), wraps: false });
  await oc.openContent(a.vscode, { title: 'Agent output', text: 'a\nb', wraps: true });
  eq(a.seen.shown, ['plaintext', 'claude-wrapped-text', 'claude-wrapped-text'],
    'printed lines open as plain text; one line, or a text that asks to wrap, in Plain Text (wrapped)');
  const refused = opener({ refuse: true });
  eq([await oc.openContent(refused.vscode, { title: 'x', text: 'one line' }), refused.seen.shown], [true, ['plaintext']],
    'an editor that does not know the language shows the text as plain text');
  const other = opener({ guessed: 'shellscript' });
  await oc.openContent(other.vscode, { title: 'x', text: '#!/bin/sh', wraps: true });
  eq([other.seen.set, other.seen.shown], [[], ['shellscript']], 'a text the editor took for another language keeps it');

  /* The chat page's three ways in, through the panel. */
  const vscode = createFakeVscode();
  const docs = [];
  vscode.languages = { setTextDocumentLanguage: async (doc, id) => { docs.push([doc.uri.path, id]); return { ...doc, languageId: id }; } };
  vscode.workspace.openTextDocument = async (uri) => ({ uri, languageId: /\.py$/.test(uri.path) ? 'python' : 'plaintext' });
  const shown = [];
  /* The tab's label: the last part of the document's path, without the space after the name. The letters that tell
     two documents apart are in the folder above it (chat/src/host/open-content.js). */
  vscode.window.showTextDocument = async (doc) => { shown.push([doc.uri.path.split('/').pop().trimEnd(), doc.languageId]); };
  const panel = createFakePanel();
  const conversation = Object.assign(createFakeConversation({ turns: [] }), { engine: 'claude' });
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(path.join(root, 'chat')), conversation, listModels: async () => [], respond() {} });
  const until = async (done) => { for (const end = Date.now() + 30000; !done() && Date.now() < end;) await new Promise((r) => setTimeout(r, 20)); };
  try {
    panel.fromPage({ type: 'ready' });
    const T = 1700000000000;
    let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
    s = vm.reduceAll([
      { type: 'turnStart', turnId: 't1', at: T },
      { type: 'toolCall', id: 'b1', name: 'Bash', input: { command: 'python3 print_words.py', description: 'Print words' }, at: T + 1 },
      { type: 'toolResult', id: 'b1', content: long, at: T + 2 },
      { type: 'toolCall', id: 'w1', name: 'WebFetch', input: { url: 'https://example.com/a', prompt: 'Summarize it' }, at: T + 3 },
      { type: 'toolResult', id: 'w1', content: 'An example page.\nIts second line.', fetched: true, at: T + 4 },
    ], s, T + 4);
    chat.state = s;
    const idOf = (name) => chat.state.items.find((i) => i.kind === 'tool' && i.name === name).id;
    panel.fromPage({ type: 'openToolPart', itemId: idOf('Bash'), part: 'output' });
    await until(() => shown.length >= 1);
    panel.fromPage({ type: 'openToolPart', itemId: idOf('Bash'), part: 'input' });
    await until(() => shown.length >= 2);
    panel.fromPage({ type: 'openFetched', itemId: idOf('WebFetch') });
    await until(() => shown.length >= 3);
    eq(shown, [['Bash output', 'plaintext'], ['Bash input', 'claude-wrapped-text'], ['Web fetch output', 'claude-wrapped-text']],
      'a command\'s long output of many lines opens as plain text, as the Claude Code panel opens it; its input and a fetched page in Plain Text (wrapped)');

    const dir = tmp('changed-parts');
    const file = path.join(dir, 'app.py');
    fs.writeFileSync(file, 'top = 1\nvalue = 3\n');
    const edit = (input) => {
      let t = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
      t = vm.reduceAll([{ type: 'turnStart', turnId: 't2', at: T }, { type: 'toolCall', id: 'e1', name: 'Edit', input, at: T + 1 }], t, T + 1);
      return t;
    };
    const diffs = () => vscode.rec.commands.filter((c) => c[0] === 'vscode.diff');
    docs.length = 0;
    chat.state = edit({ file_path: file, old_string: 'value = 1', new_string: 'value = 2' });
    panel.fromPage({ type: 'openToolDiff', itemId: chat.state.items.find((i) => i.kind === 'tool').id });
    await until(() => diffs().length >= 1);
    const parts = diffs()[0];
    eq([parts && parts[3], docs.map((d) => [d[0].replace(/^\/[^/]+\//, ''), d[1]])],
      ['app.py (Claude\u2019s edit, changed parts)', [['edit-before/app.py', 'claude-changed-parts'], ['edit-after/app.py', 'claude-changed-parts']]],
      'an edit whose new text the file no longer holds: both sides of its changed parts without line numbers, set before the diff opens');
    docs.length = 0;
    chat.state = edit({ file_path: file, old_string: 'value = 2', new_string: 'value = 3' });
    panel.fromPage({ type: 'openToolDiff', itemId: chat.state.items.find((i) => i.kind === 'tool').id });
    await until(() => diffs().length >= 2);
    eq([diffs()[1] && diffs()[1][3], docs], ['app.py (Claude\u2019s edit)', []], 'the whole file keeps its own language and line numbers');
  } catch (err) {
    bad(`the chat panel opened its texts: ${err && err.stack ? err.stack.split('\n').slice(0, 3).join(' | ') : err}`);
  } finally { chat.dispose(); }
};
