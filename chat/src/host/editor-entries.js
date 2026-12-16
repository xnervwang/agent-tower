// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the editor's menus put in a chat page's message box, as Claude Code's panel puts it, beside Add to
 * Conversation's references (src/host/mentions.js):
 *   urisOf(args, isUri)        the files a menu command was given: Uris, lists of them, the resource states of the
 *                              Source Control view (their resourceUri) and its resource groups (their resourceStates),
 *                              each once
 *   cellDraft(cell)            Add Cell to Chat on a page that takes no text files: the cell { index, text, outputs,
 *                              error, file }, as the cell's number, its notebook's reference, its source and what it
 *                              printed (a page that takes them gets a card, src/host/editor-attachments.js)
 *   testFixDraft(ref, failure) Fix with Agent Tower on a failed test, on a page that takes no text files: the failure
 *                              { label, at, message, expected, actual } after "Fix this test failure in" the test's
 *                              reference
 *   mergeDraft(refs)           Resolve Merge Conflicts: "Resolve the merge conflicts in" and each file's reference
 *   codexLines(selection)      Add to Codex Chat: the lines it adds of an editor's selection { start, end, isEmpty }
 *                              (0-based positions { line, character }), as Codex's own command takes them: the lines
 *                              selected, without a last line the selection ends at the start of, or the cursor's line
 *                              with nothing selected; { startLine, endLine } 1-based
 */
const MAX_TEXT = 20000;
const cut = (s) => { const t = String(s == null ? '' : s); return t.length > MAX_TEXT ? `${t.slice(0, MAX_TEXT)}\n…` : t; };

function urisOf(args, isUri) {
  const out = [];
  const seen = new Set();
  const add = (u) => { if (u && isUri(u) && !seen.has(String(u))) { seen.add(String(u)); out.push(u); } };
  const walk = (a, depth) => {
    if (!a || depth > 3) return;
    if (isUri(a)) add(a);
    else if (Array.isArray(a)) a.forEach((x) => walk(x, depth + 1));
    else if (typeof a === 'object') {
      if (a.resourceUri) add(a.resourceUri);
      if (Array.isArray(a.resourceStates)) a.resourceStates.forEach((x) => walk(x, depth + 1));
    }
  };
  (Array.isArray(args) ? args : []).forEach((a) => walk(a, 0));
  return out;
}

function fence(text) {
  const t = cut(text);
  const ticks = (t.match(/`{3,}/g) || []).reduce((n, m) => Math.max(n, m.length + 1), 3);
  return `${'`'.repeat(ticks)}\n${t}\n${'`'.repeat(ticks)}`;
}

/* `cell`: { index (0-based), text, outputs: [text], error: whether an output is an error, ref: the notebook's @ token }. */
function cellDraft(cell) {
  const n = (Number(cell && cell.index) || 0) + 1;
  const where = cell && cell.ref ? ` of ${cell.ref}` : '';
  const lines = [`${cell && cell.error ? `Fix the error in cell ${n}` : `Cell ${n}`}${where}:`, fence(cell && cell.text)];
  const outputs = (cell && Array.isArray(cell.outputs) ? cell.outputs : []).filter((o) => typeof o === 'string' && o.trim());
  if (outputs.length) lines.push('Output:', fence(outputs.join('\n')));
  return lines.join('\n');
}

function testFixDraft(ref, failure) {
  const f = failure || {};
  const head = ref ? `Fix this test failure in ${ref.token}` : 'Fix this test failure';
  const parts = [f.label ? `Test: ${f.label}` : '', f.at ? `Failed at: ${f.at}` : '', typeof f.message === 'string' ? cut(f.message) : '',
    f.expected !== undefined && f.expected !== null ? `Expected:\n${cut(f.expected)}` : '', f.actual !== undefined && f.actual !== null ? `Actual:\n${cut(f.actual)}` : ''].filter(Boolean);
  return parts.length ? `${head}:\n\n${parts.join('\n\n')}` : head;
}

function mergeDraft(refs) {
  return `Resolve the merge conflicts in ${(Array.isArray(refs) ? refs : []).map((r) => r.token).join(' ')}`;
}

function codexLines(selection) {
  const sel = selection || {};
  const start = sel.start || { line: 0, character: 0 };
  const end = sel.end || start;
  if (sel.isEmpty || (start.line === end.line && start.character === end.character)) return { startLine: end.line + 1, endLine: end.line + 1 };
  const last = end.line > start.line && end.character === 0 ? end.line - 1 : end.line;
  return { startLine: start.line + 1, endLine: last + 1 };
}

module.exports = { urisOf, cellDraft, testFixDraft, mergeDraft, codexLines, MAX_TEXT };
