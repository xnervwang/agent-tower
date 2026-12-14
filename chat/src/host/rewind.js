// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Rewinding a conversation to before one of the user's messages (OpenCode 2's /api, which OpenCode calls
 * experimental, and the engines of Claude Code and Codex): which message the engine means, and what the confirmations
 * say. OpenCode takes back the files and the conversation together; an engine whose rewindModes() offers more
 * (src/engines/contract.js) gets the choices of Claude Code's panel, in its words: Code and conversation, Conversation
 * only and Code only, Rewind code to here and Fork session and rewind code. The steps themselves are the backend's
 * (src/host/backend.js rewindStage, rewindCommit, rewindClear).
 */

const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim();

/*
 * `target` is { messageId, text, ordinal }, the ordinal being its place among the user's own messages; `users` is
 * OpenCode's list ([{ id, text }], oldest first). A replayed message carries its id. A live one is looked up by its
 * ordinal, and only when the text there is the same (OpenCode may have added a selection's text after it), so a list
 * that has moved on rewinds nothing rather than the wrong message. '' when it cannot be told.
 */
function messageOf(target, users) {
  if (target && typeof target.messageId === 'string' && target.messageId) return target.messageId;
  const list = Array.isArray(users) ? users : [];
  const want = norm(target && target.text);
  if (!want) return '';
  const same = (u) => u && typeof u.id === 'string' && norm(u.text).startsWith(want);
  const at = Number(target && target.ordinal);
  if (Number.isInteger(at) && at >= 0 && same(list[at])) return list[at].id;
  const matches = list.filter(same);
  return matches.length === 1 ? matches[0].id : '';
}

/* What staging does to each file, by the status it reports. */
const STATUS = Object.freeze({ deleted: 'removed', added: 'restored', modified: 'changed back' });

/*
 * The confirmation of a staged rewind. `staged.conversationOnly` is set by an engine whose rewind takes back the
 * conversation alone (Claude Code's and Codex's): the files stay as they are, and none of OpenCode's words apply.
 */
function confirmation(staged) {
  const files = staged && Array.isArray(staged.files) ? staged.files : [];
  const lines = ['This message and all messages after it will be removed from the conversation.'];
  if (staged && staged.conversationOnly === true) {
    lines.push('', 'Only the conversation is rewound: files changed after this message stay as they are now.');
    return { message: 'Rewind the conversation to before this message?', detail: lines.join('\n') };
  }
  if (staged && staged.tracked === false) {
    lines.push('', 'Only the conversation is rewound: this folder is not a git repository, so OpenCode keeps no snapshots of its files.');
  } else if (!files.length) {
    lines.push('', 'No files were changed after this message.');
  } else {
    lines.push('', `OpenCode has already restored these files to how they were before this message; Cancel undoes that:`);
    for (const f of files.slice(0, 20)) {
      const counts = [f.additions ? `+${f.additions}` : '', f.deletions ? `-${f.deletions}` : ''].filter(Boolean).join(' ');
      lines.push(`  ${f.file}: ${STATUS[f.status] || f.status}${counts ? ` (${counts})` : ''}`);
    }
    if (files.length > 20) lines.push(`  and ${files.length - 20} more`);
  }
  lines.push('', 'Rewinding is experimental in OpenCode.');
  return { message: 'Rewind the conversation to before this message?', detail: lines.join('\n') };
}

/* Claude Code's panel's choices of what a rewind takes back, in its order. `forks` is whether the engine goes on in a
   new conversation (its staging says `forks`), as that panel does; otherwise the later messages go. */
const CHOICES = Object.freeze([
  Object.freeze({ mode: 'both', label: 'Code and conversation' }),
  Object.freeze({ mode: 'conversation', label: 'Conversation only' }),
  Object.freeze({ mode: 'code', label: 'Code only' }),
]);
const FORKED = 'The session will be forked.';
const REMOVED = 'This message and the later ones will be removed.';
function choiceText(mode, forks) {
  if (mode === 'code') return 'The conversation will be unchanged.';
  const first = forks ? FORKED : REMOVED;
  return mode === 'conversation' ? `${first} The code will be unchanged.` : first;
}
/* The choices of `modes` (rewindModes()), in Claude Code's order: { mode, label, description }. */
function choicesOf(modes, { forks = false } = {}) {
  const want = new Set(Array.isArray(modes) ? modes : []);
  return CHOICES.filter((c) => want.has(c.mode)).map((c) => ({ ...c, description: choiceText(c.mode, forks) }));
}
const touchesCode = (mode) => mode === 'both' || mode === 'code';

/* `file` as Claude Code's panel lists it: relative to the conversation's folder when inside it. */
function shownPath(file, cwd) {
  const f = String(file || '');
  const base = String(cwd || '').replace(/[\\/]+$/, '');
  if (base && (f.startsWith(`${base}/`) || f.startsWith(`${base}\\`))) return f.slice(base.length + 1);
  return f;
}
const plural = (n, word) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;

/* The lines a staging that puts files back is described with, as Claude Code's panel writes them under its choices. */
function fileLines(staged, cwd) {
  const files = staged && Array.isArray(staged.files) ? staged.files : [];
  if (!files.length) return ['No edits can be undone from here.', 'Changes by commands and agents aren\u2019t undone.'];
  const removed = files.reduce((n, f) => n + (Number(f.deletions) || 0), 0);
  const added = files.reduce((n, f) => n + (Number(f.additions) || 0), 0);
  const lines = [`${plural(removed, 'line')} will be removed and ${plural(added, 'line')} will be added across ${plural(files.length, 'file')}:`];
  for (const f of files.slice(0, 20)) lines.push(`  ${shownPath(f.file, cwd)}`);
  if (files.length > 20) lines.push(`  and ${files.length - 20} more`);
  lines.push(`${files.length === 1 ? 'This file is' : 'These files are'} replaced or deleted, losing any later edits. Command and agent edits elsewhere stay.`);
  return lines;
}

/*
 * The confirmation of a rewind with a choice (an engine whose rewindModes() has more than one): { message, detail,
 * buttons }, `buttons` [{ mode, label }] in Claude Code's order. `staged` is the staging of the first choice that puts
 * files back, or null when it failed with `error` (a message) or there was none to stage: the choices that put files
 * back are then left out, as they are when it found no file to put back. `subject` is the message rewound to.
 */
function choiceConfirmation({ modes, staged = null, error = '', cwd = '', subject = '' } = {}) {
  const codeOk = !!staged && staged.tracked !== false && Array.isArray(staged.files) && staged.files.length > 0;
  const choices = choicesOf(modes, { forks: !!(staged && staged.forks) }).filter((c) => !touchesCode(c.mode) || codeOk);
  const lines = [];
  if (subject) lines.push(subject.length > 200 ? `${subject.slice(0, 199)}\u2026` : subject, '');
  for (const c of choices) lines.push(`${c.label}: ${c.description}`);
  if (error) lines.push('', error);
  if (codeOk) lines.push('', ...fileLines(staged, cwd));
  return { message: 'Rewind', detail: lines.join('\n'), buttons: choices.map((c) => ({ mode: c.mode, label: c.label })) };
}

/*
 * The confirmation of Rewind code to here (`fork` false) or Fork session and rewind code (`fork` true), from the
 * staging of mode 'code': { message, detail, button }, `button` '' when there is nothing to confirm (no file to put
 * back, and no fork to make).
 */
function codeConfirmation(staged, { fork = false, cwd = '', subject = '' } = {}) {
  const lines = [];
  if (subject) lines.push(subject.length > 200 ? `${subject.slice(0, 199)}\u2026` : subject, '');
  if (fork) lines.push('A new forked session will be created after rewinding.', '');
  const files = staged && Array.isArray(staged.files) ? staged.files : [];
  lines.push(...fileLines(staged, cwd));
  const can = !!staged && staged.tracked !== false && (files.length > 0 || fork);
  return { message: fork ? 'Fork and rewind' : 'Rewind code', detail: lines.join('\n'), button: can ? (fork ? 'Fork and rewind' : 'Rewind') : '' };
}

/* What the page says once the files are back, as Claude Code's panel says it. */
const CODE_DONE = 'Code rewind successful';

module.exports = { messageOf, confirmation, choicesOf, choiceConfirmation, codeConfirmation, fileLines, shownPath, touchesCode, CHOICES, CODE_DONE };
