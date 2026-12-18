// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the file a Read's, an Edit's or a Write's row names on a Claude Code or OpenCode page, which is a link from
 * the moment the row is drawn, as the Claude Code panel's new look draws it, also while a Write that makes the file
 * still waits for its answer (media/claude-file-name-link.js, its wiring in media/chat.js paintToolFile), and for what
 * a click on it says while the file is not there (src/host/claude-missing-file.js, src/ui/chat-panel.js openFile).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const FL = require('../../media/claude-file-name-link.js');
const missing = require('../../src/host/claude-missing-file');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const order = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

test('a Read, an Edit and a Write name their file as a link before it is known to be there, on a Claude Code or OpenCode page only', () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    for (const name of ['Read', 'Edit', 'Write', 'read', 'edit', 'write']) assert.equal(FL.linksAlways(agent, name), true, `${agent} ${name}`);
    for (const name of ['Grep', 'Glob', 'Bash', 'MultiEdit', 'WebFetch', 'list', 'patch', '', undefined, null]) {
      assert.equal(FL.linksAlways(agent, name), false, `${agent} ${String(name)}: linked once the file is known to be there`);
    }
  }
  assert.equal(FL.linksAlways('Claude Code', 'NotebookEdit'), true, 'a NotebookEdit\'s notebook is linked at once');
  assert.equal(FL.linksAlways('OpenCode', 'NotebookEdit'), false, 'OpenCode does not link it at once');
  for (const name of ['Read', 'Edit', 'Write', 'read', 'edit', 'write']) assert.equal(FL.linksAlways('Codex', name), false, `Codex ${name}`);
});

test('the page loads the rule before chat.js, and a row it names links its file whether or not the file is there yet', () => {
  assert.ok(order.at('claude-file-name-link.js') >= 0, 'the page loads it');
  assert.ok(order.at('claude-file-name-link.js') < order.at('chat.js'), 'before chat.js');
  assert.match(PAGE, /const FL = window\.ClaudeFileNameLink \|\| null;/);
  assert.match(PAGE, /function paintToolFile\(entry, ended\) \{[\s\S]{0,400}const ok = !!f && \(fileOk\(f\.path\) \|\| \(!!FL && FL\.linksAlways\(AGENT, entry\.item\.name\)\)\);/,
    'the file is still checked, and the rule links it meanwhile');
  assert.match(PAGE, /function paintToolFile\(entry, ended\) \{[\s\S]{0,700}entry\.summary\.classList\.toggle\('file-link', ok\);\n\s*if \(ok\) \{\n\s*entry\.summary\.dataset\.path = f\.path;/,
    'a linked row carries the path a click opens');
  assert.match(PAGE, /const file = target\.closest\('\.file-link'\);\n\s*if \(file && file\.dataset\.path\) \{\n\s*e\.preventDefault\(\);\n\s*api\.postMessage\(\{ type: 'openFile', path: file\.dataset\.path,/,
    'a click on it asks the extension to open the file');
});

test('on hover the link keeps the link colour and is underlined; in a high contrast theme it is underlined without hover; with keyboard focus it reaches 2px past its text; none of this on a Codex page', () => {
  const sheet = fs.readFileSync(path.join(ROOT, 'media', 'claude-file-name-link.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), decls: m[2].trim().replace(/\s+/g, ' ') }));
  assert.deepEqual(rules, [
    { sel: 'body:not([data-agent="Codex"]) .tool-head .tool-summary.file-link:hover', decls: 'color: var(--vscode-textLink-foreground);' },
    { sel: 'body.vscode-high-contrast:not([data-agent="Codex"]) .tool-head .tool-summary.file-link', decls: 'text-decoration: underline;' },
    { sel: 'body:not([data-agent="Codex"]) .tool-head .tool-summary.file-link:focus-visible', decls: 'padding-inline: 2px; margin-inline: -2px;' },
  ]);
  assert.ok(order.at('claude-file-name-link.css') > order.at('chat.css'), 'after chat.css, whose rules for the link it replaces');
  const chat = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
  assert.match(chat, /\.md a\.file-link:hover, \.tool-summary\.file-link:hover, \.plan-link:hover \{\n\s*color: var\(--vscode-textLink-activeForeground\);\n\s*text-decoration: underline;/,
    'the rule it replaces underlines it already');
});

test('a file named by the last part of its path, a long name cut in its middle, as the Claude Code panel names it', () => {
  assert.equal(missing.notFoundWords('/work/demo/notes-new.txt'), 'Couldn’t find notes-new.txt. It may have been moved or deleted.');
  assert.equal(missing.notFoundWords('src/report.js'), 'Couldn’t find report.js. It may have been moved or deleted.', 'a path relative to the workspace');
  assert.equal(missing.shortName('/a/12345678901234567890123456789.txt'), '12345678901234567890123456789.txt'.slice(0, 17) + '…' + '12345678901234567890123456789.txt'.slice(-12),
    'more than 29 characters: the first 17 and the last 12');
  assert.equal(missing.shortName('/a/12345678901234567890123456789'), '12345678901234567890123456789', '29 characters stay whole');
  const emoji = '😀'.repeat(30) + '.md';
  const cut = missing.shortName(`/notes/${emoji}`);
  assert.equal(Array.from(cut).length, 17 + 1 + 12, 'counted in characters');
  assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(cut) && !/(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(cut), 'no character split');
  assert.equal(missing.notFoundWords('/a/[x](y).md'), 'Couldn’t find [x] (y).md. It may have been moved or deleted.', 'no link made of the name');
});

/* A Claude Code panel over a fake conversation in folder `root`. */
function setup(root) {
  const vscode = createFakeVscode();
  vscode.workspace.workspaceFolders = [{ uri: Uri.file(root) }];
  vscode.ViewColumn = { Active: -1, Beside: -2 };
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = 'claude';
  conversation.cwd = root;
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
  return { vscode, panel, chat };
}

test('a click on the file of a Write still waiting for its answer warns that it cannot be found, and opens it once it is written', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-file-link-'));
  const file = path.join(root, 'notes-new.txt');
  const { vscode, panel, chat } = setup(root);
  try {
    panel.fromPage({ type: 'ready' });
    const opened = () => vscode.rec.commands.filter((c) => c[0] === 'vscode.open');
    const warned = vscode.rec.warnings.length;
    const errors = vscode.rec.errors.length;
    await chat.openFile(file, 0, 0);
    assert.equal(opened().length, 0, 'nothing is opened');
    assert.deepEqual(vscode.rec.warnings.slice(warned).map((w) => w[0]), ['Couldn’t find notes-new.txt. It may have been moved or deleted.'], 'a warning in the panel\'s words');
    assert.equal(vscode.rec.errors.length, errors, 'and no error');
    assert.deepEqual(panel.posted.filter((m) => m.type === 'paths').pop().results, [{ path: file, ok: false }], 'the page is told the file is not there');

    fs.writeFileSync(file, 'hello\n');
    await chat.openFile(file, 0, 0);
    assert.equal(opened().length, 1, 'once written, the same click opens it');
    assert.equal(opened()[0][1].fsPath, file);
    assert.equal(vscode.rec.warnings.length, warned + 1, 'with no second warning');
  } finally { chat.dispose(); fs.rmSync(root, { recursive: true, force: true }); }
});
