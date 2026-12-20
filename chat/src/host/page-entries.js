// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Page commands for what Claude Code's panel opens from its menu: the folder's instructions file (CLAUDE.md for Claude
 * Code, AGENTS.md for Codex and OpenCode, GEMINI.md for Antigravity, whose agy reads AGENTS.md as well), this
 * extension's settings, and its help.
 *   instructionsFile(engine, folder)   the instructions file of `folder` for the agent, '' without a folder or for an
 *                                      agent none of the engines is
 *   openInstructions(vscode, file)     opens it, made empty first when there is none
 */
const path = require('path');
const engineRegistry = require('../../../src/engines/registry');

/* Each agent's instructions file (src/engines/registry.js instructions). */
const INSTRUCTIONS = Object.freeze(Object.fromEntries(engineRegistry.ENGINES.map((d) => [d.id, d.instructions])));
const DOCS_URL = 'https://github.com/xnervwang/agent-tower/blob/main/docs/chat.md';

function instructionsFile(engine, folder) {
  const dir = typeof folder === 'string' ? folder : '';
  return dir && path.isAbsolute(dir) && INSTRUCTIONS[engine] ? path.join(dir, INSTRUCTIONS[engine]) : '';
}

async function openInstructions(vscode, file) {
  if (!file) return false;
  const uri = vscode.Uri.file(file);
  try { await vscode.workspace.fs.stat(uri); } catch (_) { await vscode.workspace.fs.writeFile(uri, new Uint8Array()); }
  await vscode.window.showTextDocument(uri, { preview: false });
  return true;
}

module.exports = { INSTRUCTIONS, DOCS_URL, instructionsFile, openInstructions };
