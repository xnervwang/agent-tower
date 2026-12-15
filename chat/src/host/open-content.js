// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A tool call's input or output opened in an editor, as the Claude Code panel opens one: a read-only document named
 * after the call, with a few letters that tell two apart, its text as the page has it. One of a single line, or a
 * command, opens with its lines wrapped, as the panel's claude-wrapped-text does: the editor's word wrap is turned on
 * for it when the setting has it off. A language with configurationDefaults of its own would do the same for every
 * such editor, but VS Code then registers none of this extension's settings.
 */
const SCHEME = 'agent-tower-content';
/* The documents kept to open again, the latest first out. */
const KEPT = 200;
const MAX = 2000000;

const texts = new Map();
let provider = null;

/* Whether `text` opens as WRAPPED_TEXT: a command, or text of one line. */
const wraps = (text, command) => command === true || !String(text || '').trimEnd().includes('\n');

/* Opens `text` titled `title`; false when there is nothing to open or the editor cannot. `subscriptions`, when given,
   takes the provider of the documents. */
async function openContent(vscode, { title, text, command = false, subscriptions } = {}) {
  const ws = vscode && vscode.workspace;
  const w = vscode && vscode.window;
  const body = typeof text === 'string' ? text.slice(0, MAX) : '';
  if (!body || !ws || !w || !vscode.Uri || typeof ws.openTextDocument !== 'function' || typeof w.showTextDocument !== 'function') return false;
  if (!provider && typeof ws.registerTextDocumentContentProvider === 'function') {
    provider = ws.registerTextDocumentContentProvider(SCHEME, { provideTextDocumentContent: (uri) => texts.get(uri.query) || '' });
    if (Array.isArray(subscriptions)) subscriptions.push(provider);
  }
  const id = Math.random().toString(36).slice(2, 8);
  texts.set(id, body);
  while (texts.size > KEPT) texts.delete(texts.keys().next().value);
  const name = `${String(title || 'Agent Tower').replace(/[\\/]/g, ' ').slice(0, 80)} (${id})`;
  const doc = await ws.openTextDocument(vscode.Uri.from({ scheme: SCHEME, path: `/${name}`, query: id }));
  await w.showTextDocument(doc, { preview: true });
  if (wraps(body, command) && typeof ws.getConfiguration === 'function' && vscode.commands && typeof vscode.commands.executeCommand === 'function') {
    const wrap = ws.getConfiguration('editor', doc.uri).get('wordWrap', 'off');
    if (wrap === 'off') await Promise.resolve(vscode.commands.executeCommand('editor.action.toggleWordWrap')).catch(() => {});
  }
  return true;
}

module.exports = { openContent, wraps, SCHEME };
