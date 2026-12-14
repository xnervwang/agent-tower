// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the page commands that open what Claude Code's panel opens from its menu (src/host/page-entries.js):
 * /instructions opens the folder's instructions file, made empty when there is none; /extension-settings this
 * extension's settings; /docs its help.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { instructionsFile, openInstructions, INSTRUCTIONS, claudeFiles, pickAndOpen } = require('../../src/host/page-entries');

const HOST = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');

test("each agent's instructions file of the folder the conversation works in", () => {
  assert.equal(instructionsFile('claude', '/w/app'), path.join('/w/app', 'CLAUDE.md'));
  assert.equal(instructionsFile('codex', '/w/app'), path.join('/w/app', 'AGENTS.md'));
  assert.equal(instructionsFile('opencode', '/w/app'), path.join('/w/app', 'AGENTS.md'));
  assert.equal(instructionsFile('claude', ''), '', 'no folder, no command');
  assert.equal(instructionsFile('claude', 'relative'), '');
  assert.deepEqual(Object.keys(INSTRUCTIONS).sort(), ['claude', 'codex', 'opencode']);
});

test('/instructions opens the file, made empty when there is none, and leaves one there as it is', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-instructions-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const shown = [];
  const vscode = {
    Uri: { file: (p) => ({ fsPath: p }) },
    workspace: { fs: { stat: async (u) => fs.statSync(u.fsPath), writeFile: async (u, data) => fs.writeFileSync(u.fsPath, Buffer.from(data)) } },
    window: { showTextDocument: async (u, o) => { shown.push([u.fsPath, o]); } },
  };
  const file = path.join(dir, 'CLAUDE.md');
  assert.equal(await openInstructions(vscode, file), true);
  assert.equal(fs.readFileSync(file, 'utf8'), '');
  fs.writeFileSync(file, '# Rules\n');
  await openInstructions(vscode, file);
  assert.equal(fs.readFileSync(file, 'utf8'), '# Rules\n');
  assert.deepEqual(shown.map((x) => x[0]), [file, file]);
  assert.equal(await openInstructions(vscode, ''), false);
});

test('the three commands are on every page, and run what they say', () => {
  assert.match(HOST, /list\.push\(\{ name: 'extension-settings', description: "Open Agent Tower's settings", icon: 'gear' \},\n\s*\{ name: 'docs', description: "Open Agent Tower's help", icon: 'question' \},/);
  assert.match(HOST, /if \(name === 'extension-settings'\) return vscode\.commands\.executeCommand\('workbench\.action\.openSettings', `@ext:/);
  assert.match(HOST, /if \(name === 'docs'\) return vscode\.env\.openExternal\(vscode\.Uri\.parse\(DOCS_URL\)\);/);
  assert.match(HOST, /const instructionsFolder = \(\) => conv\.cwd \|\| folderPaths\(\)\[0\] \|\| '';/);
});

test("/hooks and /permissions open one of Claude Code's settings files, /memory one of its CLAUDE.md files", async (t) => {
  const settings = claudeFiles('settings', '/h/.claude', '/w/app');
  assert.deepEqual(settings.map((c) => [c.label, c.file]), [['User settings', path.join('/h/.claude', 'settings.json')],
    ['Project settings', path.join('/w/app', '.claude', 'settings.json')], ['Local project settings', path.join('/w/app', '.claude', 'settings.local.json')]]);
  assert.deepEqual(claudeFiles('memory', '/h/.claude', '').map((c) => c.label), ['User memory'], 'without a folder, the user one only');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-claude-files-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const shown = [];
  let pick = (items) => items[1];
  const vscode = {
    Uri: { file: (p) => ({ fsPath: p }) },
    window: { showQuickPick: async (items) => pick(items), showTextDocument: async (u) => { shown.push(u.fsPath); } },
    workspace: { fs: { stat: async (u) => fs.statSync(u.fsPath), createDirectory: async (u) => fs.mkdirSync(u.fsPath, { recursive: true }),
      writeFile: async (u, data) => fs.writeFileSync(u.fsPath, Buffer.from(data)) } },
  };
  assert.equal(await pickAndOpen(vscode, claudeFiles('settings', path.join(dir, 'home'), dir), 'x'), true);
  const made = path.join(dir, '.claude', 'settings.json');
  assert.equal(fs.readFileSync(made, 'utf8'), '{}\n', 'a settings file there is none of starts as an empty object');
  assert.deepEqual(shown, [made]);
  pick = () => undefined;
  assert.equal(await pickAndOpen(vscode, claudeFiles('memory', dir, dir), 'x'), false, 'nothing picked, nothing opened');
  assert.match(HOST, /if \(engine === 'claude'\) \{\n\s*list\.push\(\{ name: 'hooks', description: 'Open a Claude Code settings file to edit its hooks', icon: 'symbol-event', over: true \},/);
});
