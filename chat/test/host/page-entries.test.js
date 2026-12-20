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
const { instructionsFile, openInstructions, INSTRUCTIONS } = require('../../src/host/page-entries');

const HOST = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');

test("each agent's instructions file of the folder the conversation works in", () => {
  assert.equal(instructionsFile('claude', '/w/app'), path.join('/w/app', 'CLAUDE.md'));
  assert.equal(instructionsFile('codex', '/w/app'), path.join('/w/app', 'AGENTS.md'));
  assert.equal(instructionsFile('opencode', '/w/app'), path.join('/w/app', 'AGENTS.md'));
  assert.equal(instructionsFile('claude', ''), '', 'no folder, no command');
  assert.equal(instructionsFile('claude', 'relative'), '');
  assert.deepEqual(Object.keys(INSTRUCTIONS).sort(), ['antigravity', 'claude', 'codex', 'opencode']);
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

test('the three commands are on every page, Agent Tower\'s settings too, and run what they say', () => {
  assert.match(HOST, /\n\s*list\.push\(\{ name: 'extension-settings', description: engine === 'codex' \? "Open Agent Tower's settings" : 'Open extension settings', icon: 'gear' \}\);\n\s*list\.push\(\{ name: 'docs', description: "Open Agent Tower's help", icon: 'question' \},/);
  assert.match(HOST, /if \(name === 'extension-settings'\) return vscode\.commands\.executeCommand\('workbench\.action\.openSettings', `@ext:/);
  assert.match(HOST, /if \(name === 'docs'\) return vscode\.env\.openExternal\(vscode\.Uri\.parse\(DOCS_URL\)\);/);
  assert.match(HOST, /const instructionsFolder = \(\) => conv\.cwd \|\| folderPaths\(\)\[0\] \|\| '';/);
});

test("a Claude Code conversation's /instructions is its Memory dialog's, which takes the folder's file's place", () => {
  assert.match(HOST, /if \(instructionsFile\(engine, instructionsFolder\(\)\) && !\(clExtras && clExtras\.runs\('instructions'\)\) && !\(ocStore && ocStore\.runs\('instructions'\)\)\) \{/);
  assert.doesNotMatch(HOST, /Open a Claude Code settings file/, 'no picker of settings files for /hooks and /permissions');
});
