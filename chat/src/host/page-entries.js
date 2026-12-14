// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Page commands for what Claude Code's panel opens from its menu: the folder's instructions file (CLAUDE.md for Claude
 * Code, AGENTS.md for Codex and OpenCode), this extension's settings, and its help.
 *   instructionsFile(engine, folder)   the instructions file of `folder` for the agent, '' without a folder
 *   openInstructions(vscode, file)     opens it, made empty first when there is none
 *   claudeFiles(kind, home, folder)    for /hooks and /permissions ('settings'), Claude Code's settings files of the
 *                                      user (`home`, its config folder), the project and the project's local ones;
 *                                      for /memory ('memory'), its CLAUDE.md files: [{ label, description, file, empty }]
 *   pickAndOpen(vscode, choices, title) one of them, picked, opened, made with its `empty` text first when there is none
 */
const path = require('path');

const INSTRUCTIONS = Object.freeze({ claude: 'CLAUDE.md', codex: 'AGENTS.md', opencode: 'AGENTS.md' });
const DOCS_URL = 'https://github.com/xnervwang/agent-tower/blob/main/docs/chat.md';

function instructionsFile(engine, folder) {
  const dir = typeof folder === 'string' ? folder : '';
  return dir && path.isAbsolute(dir) ? path.join(dir, INSTRUCTIONS[engine] || INSTRUCTIONS.opencode) : '';
}

async function openInstructions(vscode, file) {
  if (!file) return false;
  const uri = vscode.Uri.file(file);
  try { await vscode.workspace.fs.stat(uri); } catch (_) { await vscode.workspace.fs.writeFile(uri, new Uint8Array()); }
  await vscode.window.showTextDocument(uri, { preview: false });
  return true;
}

function claudeFiles(kind, home, folder) {
  const out = [];
  const add = (label, file, empty) => { if (file) out.push({ label, description: file, file, empty }); };
  const dir = typeof folder === 'string' && path.isAbsolute(folder) ? folder : '';
  if (kind === 'memory') {
    add('User memory', home ? path.join(home, 'CLAUDE.md') : '', '');
    add('Project memory', dir ? path.join(dir, 'CLAUDE.md') : '', '');
    add('Local project memory', dir ? path.join(dir, 'CLAUDE.local.md') : '', '');
  } else {
    add('User settings', home ? path.join(home, 'settings.json') : '', '{}\n');
    add('Project settings', dir ? path.join(dir, '.claude', 'settings.json') : '', '{}\n');
    add('Local project settings', dir ? path.join(dir, '.claude', 'settings.local.json') : '', '{}\n');
  }
  return out;
}

async function pickAndOpen(vscode, choices, title) {
  const list = Array.isArray(choices) ? choices : [];
  if (!list.length) return false;
  const picked = await vscode.window.showQuickPick(list.map((c) => ({ label: c.label, description: c.description, choice: c })), { title, placeHolder: title });
  if (!picked) return false;
  const uri = vscode.Uri.file(picked.choice.file);
  try { await vscode.workspace.fs.stat(uri); } catch (_) {
    await vscode.workspace.fs.createDirectory(vscode.Uri.file(path.dirname(picked.choice.file)));
    await vscode.workspace.fs.writeFile(uri, Buffer.from(picked.choice.empty || '', 'utf8'));
  }
  await vscode.window.showTextDocument(uri, { preview: false });
  return true;
}

module.exports = { INSTRUCTIONS, DOCS_URL, instructionsFile, openInstructions, claudeFiles, pickAndOpen };
