// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The @ references the editor puts into a chat page's message box (Alt+K, Add to Conversation, Fix with OpenCode, files
 * dropped from the Explorer or an editor tab):
 * `@<path>` for a file and `@<path>#L<from>-<to>` for lines of it, the path relative to the workspace folder it is in,
 * or absolute outside them, always with forward slashes. The page sends a file as a link that OpenCode reads itself,
 * and lines as their text, which the extension reads (rangeText) when the message is sent, so the model gets the lines
 * as they are at that moment.
 */
const fs = require('fs');
const path = require('path');

const MAX_CHARS = 100000;
const MAX_DIAGNOSTICS = 5;

/* The path shown and typed for `file`: relative to the first of `folders` it is in, else absolute. */
function relOf(file, folders) {
  for (const root of Array.isArray(folders) ? folders : []) {
    if (!root) continue;
    const rel = path.relative(root, file);
    if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) return rel.split(path.sep).join('/');
  }
  return file.split(path.sep).join('/');
}

/*
 * { token, path, name, rel, startLine?, endLine? } for `file`, with 1-based lines `startLine`..`endLine` when given.
 * Null for a path that is not absolute.
 */
function refFor(file, { folders, startLine, endLine } = {}) {
  if (typeof file !== 'string' || !path.isAbsolute(file)) return null;
  const rel = relOf(file, folders);
  const out = { path: file, name: path.basename(file), rel, token: `@${rel}` };
  const from = Math.floor(Number(startLine) || 0);
  if (from > 0) {
    const to = Math.max(from, Math.floor(Number(endLine) || from));
    out.startLine = from;
    out.endLine = to;
    out.token = `@${rel}#L${from}${to > from ? `-${to}` : ''}`;
  }
  return out;
}

/* Paths a note names: up to three, then how many more, as a chat page names files (media/composer.js namesShown). */
const pathsShown = (list) => (list.length <= 3 ? list.join(', ') : `${list.slice(0, 3).join(', ')} and ${list.length - 3} more`);

/*
 * What a drop of files says of those it did not add: the paths that are not on this machine (`missing`), those that
 * could not be read (`unread`), and `more`, how many past the `max` a drop takes were not looked at; '' when none was
 * left out, and 'There is no file to add.' when nothing was added (`added` 0) and none of those says why.
 */
function leftOutNote({ added = 0, missing = [], unread = [], more = 0, max = 0 } = {}) {
  const out = [];
  if (missing.length === 1) out.push(`This path is not on this machine, so it was not added: ${missing[0]}.`);
  else if (missing.length) out.push(`${missing.length} paths are not on this machine, so they were not added: ${pathsShown(missing)}.`);
  if (unread.length === 1) out.push(`This path could not be read, so it was not added: ${unread[0]}.`);
  else if (unread.length) out.push(`${unread.length} paths could not be read, so they were not added: ${pathsShown(unread)}.`);
  if (more > 0) out.push(`Only the first ${max} were looked at; ${more} more ${more === 1 ? 'was' : 'were'} not added.`);
  if (!out.length && !added) return 'There is no file to add.';
  return out.join(' ');
}

/*
 * The @ references for `files` (absolute paths), each with the lines `linesIn(file)` returns ({} for the whole file),
 * as Add to Conversation and a drop on the chat page use them. A folder is added as @<folder>/ (`folder: true`), as
 * Claude Code's panel adds one; `folders` counts them. A path that is not on this machine or cannot be read is left
 * out, and `note` names it (leftOutNote), as it says how many `more` a drop had past the `max` it takes; '' when every
 * one was added.
 */
function refsOfFiles(files, { folders, linesIn = () => ({}), stat = fs.statSync, more = 0, max = 0 } = {}) {
  const refs = [];
  const missing = [];
  const unread = [];
  let dirs = 0;
  for (const file of Array.isArray(files) ? files : []) {
    let info = null;
    try { info = stat(file); } catch (e) {
      (e && (e.code === 'ENOENT' || e.code === 'ENOTDIR') ? missing : unread).push(file);
      continue;
    }
    if (info.isDirectory()) {
      const ref = refFor(file, { folders });
      if (ref && !(Array.isArray(folders) && folders.includes(file))) { dirs++; refs.push({ ...ref, token: `${ref.token}/`, folder: true }); }
      continue;
    }
    const ref = refFor(file, { folders, ...linesIn(file) });
    if (ref) refs.push(ref);
  }
  const note = leftOutNote({ added: refs.length, missing, unread, more: Number(more) > 0 ? Number(more) : 0, max: Number(max) || 0 });
  return { refs, folders: dirs, note };
}

/*
 * Whether Claude Code would read `@<p>` as some other mention, or not as this path, so that it cannot be mentioned, as
 * Claude Code's panel tells it: a double quote, '#', a space before an @, @terminal: or @browser in it, a space at
 * either end, ~ or ~/ at its start, " (agent)" at its end.
 */
function misreadByClaude(p) {
  const s = String(p == null ? '' : p);
  return s === '' || s.includes('"') || s.includes('#') || /\s@/.test(s) || /@terminal:|@browser(?=[:\s]|$)/.test(s)
    || /^\s|\s$/.test(s) || s === '~' || s.startsWith('~/') || s.endsWith(' (agent)');
}
/* What a page says of references `refused` (their paths) that were not added to a Claude Code message, as Claude Code's
   panel says it: the path itself when there is one, the count when there are more. */
function misreadNote(refused) {
  const list = Array.isArray(refused) ? refused : [];
  if (!list.length) return '';
  if (list.length === 1) return `This path can't be @-mentioned, because Claude Code would read it as a different mention: ${list[0]}`;
  return `${list.length} paths were not added to the message box. Some paths can\u2019t be @-mentioned, such as one with # or a double quote in it. Describe the file or folder in your message instead.`;
}

/*
 * The words before a notebook's reference that say which part of it Insert @-Mention means, as Claude Code's does:
 * "cell 2 of", "cell 2, line 4 of" or "cell 2, lines 1 to 3 of" for cell `index` (0-based) with a selection `lines`
 * ({ startLine, endLine }, 1-based) of its `lineCount` lines; '' with no selection.
 */
function cellWords(index, lines, lineCount) {
  if (!lines || !(lines.startLine > 0)) return '';
  const from = lines.startLine, to = Math.max(from, lines.endLine || from);
  const span = from === 1 && to === lineCount ? '' : from === to ? `, line ${from}` : `, lines ${from} to ${to}`;
  return `cell ${index + 1}${span} of`;
}

/* 1-based lines of a selection; one that ends at the start of a line does not take that line (as selection.js). */
function linesOf(sel) {
  const start = sel.start.line + 1;
  const end = sel.end.line + 1 - (sel.end.character === 0 && sel.end.line > sel.start.line ? 1 : 0);
  return { startLine: start, endLine: Math.max(start, end) };
}

/*
 * The text of lines `startLine`..`endLine` of `file`: from `open` (the text of the file as the editor holds it, or
 * null) or else from disk; at most `maxChars` characters. Null when the file cannot be read or has no such lines.
 */
function rangeText(file, startLine, endLine, { open = null, maxChars = MAX_CHARS } = {}) {
  let text = typeof open === 'string' ? open : null;
  if (text === null) {
    try { text = fs.readFileSync(file, 'utf8'); } catch (_) { return null; }
  }
  const all = text.split(/\r?\n/);
  const from = Math.max(1, Math.floor(Number(startLine) || 1));
  const to = Math.max(from, Math.floor(Number(endLine) || from));
  if (from > all.length) return null;
  const out = all.slice(from - 1, to).join('\n');
  return out.length > maxChars ? out.slice(0, maxChars) : out;
}

const SEVERITY = ['Error', 'Warning', 'Information', 'Hint'];

/*
 * The draft Fix with OpenCode puts in the message box for diagnostics of one file: where they are and what the editor
 * says, for the user to read before sending. `diagnostics` is [{ severity, message, line, source?, code? }], lines
 * 1-based.
 */
function fixDraft(ref, diagnostics) {
  const list = (Array.isArray(diagnostics) ? diagnostics : []).filter((d) => d && typeof d.message === 'string').slice(0, MAX_DIAGNOSTICS);
  const lines = list.map((d) => {
    const where = d.line > 0 ? `line ${d.line}` : 'the file';
    const from = [d.source, d.code !== undefined && d.code !== '' ? String(d.code) : ''].filter(Boolean).join(' ');
    return `- ${SEVERITY[d.severity] || 'Problem'} at ${where}${from ? ` (${from})` : ''}: ${d.message.replace(/\s+/g, ' ').trim()}`;
  });
  return `Fix ${list.length === 1 ? 'this problem' : 'these problems'} in ${ref.token}:\n${lines.join('\n')}`;
}

module.exports = { refFor, relOf, refsOfFiles, leftOutNote, misreadByClaude, misreadNote, cellWords, linesOf, rangeText, fixDraft, MAX_CHARS, MAX_DIAGNOSTICS };
