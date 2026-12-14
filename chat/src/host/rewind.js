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

/* What the rewind does to each file, by the status the engine reports: 'skipped' is a file it will not write (a link,
   a second hard link, a file whose folder moved since), 'unknown' one whose copy it cannot read. */
const STATUS = Object.freeze({ deleted: 'removed', added: 'restored', modified: 'changed back', skipped: 'left as it is', unknown: 'cannot be restored' });
/* Statuses of files the rewind lists but does not change. */
const UNCHANGED = new Set(['skipped', 'unknown']);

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
   new conversation (its staging says `forks`), as that panel does, the one it went on from, with the later messages,
   archived; otherwise the later messages go. */
const CHOICES = Object.freeze([
  Object.freeze({ mode: 'both', label: 'Code and conversation' }),
  Object.freeze({ mode: 'conversation', label: 'Conversation only' }),
  Object.freeze({ mode: 'code', label: 'Code only' }),
]);
const FORKED = 'The later messages stay in an archived copy.';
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

/* The lines a staging that puts files back is described with, as Claude Code's panel writes them under its choices:
   the staging's own totals when it gives them (the lines of the files it changes), else the files' lines added up. A
   file it lists but leaves as it is says why after its path. */
function fileLines(staged, cwd) {
  const files = staged && Array.isArray(staged.files) ? staged.files : [];
  if (!files.length) return ['No edits can be undone from here.', 'Changes by commands and agents aren\u2019t undone.'];
  const total = (key, per) => (Number.isFinite(staged[key]) ? staged[key]
    : files.reduce((n, f) => n + (UNCHANGED.has(f.status) ? 0 : Number(f[per]) || 0), 0));
  const removed = total('deletions', 'deletions');
  const added = total('insertions', 'additions');
  const lines = [`${plural(removed, 'line')} will be removed and ${plural(added, 'line')} will be added across ${plural(files.length, 'file')}:`];
  for (const f of files.slice(0, 20)) lines.push(`  ${shownPath(f.file, cwd)}${UNCHANGED.has(f.status) ? ` (${STATUS[f.status]})` : ''}`);
  if (files.length > 20) lines.push(`  and ${files.length - 20} more`);
  lines.push(`${files.length === 1 ? 'This file is' : 'These files are'} replaced or deleted, losing any later edits. Command and agent edits elsewhere stay.`);
  return lines;
}

/* Whether a staging of mode 'code' or 'both' lets commit put files back: by the modes it says commit can take when it
   gives them (Claude Code's), else by whether it lists a file. */
function putsBack(staged) {
  if (!staged || staged.tracked === false) return false;
  if (Array.isArray(staged.modes)) return staged.modes.some(touchesCode);
  return Array.isArray(staged.files) && staged.files.length > 0;
}

/*
 * The confirmation of a rewind with a choice (an engine whose rewindModes() has more than one): { message, detail,
 * buttons }, `buttons` [{ mode, label }] in Claude Code's order. `staged` is the staging of the first choice that puts
 * files back, or null when it failed with `error` (the engine's words) or there was none to stage. The choices are
 * those of the staging's `modes` when it gives them; otherwise the ones that put files back are left out when it
 * failed or found no file to put back. The program's reason for having no copy of the files (`staged.error`) is said.
 * `subject` is the message rewound to.
 */
function choiceConfirmation({ modes, staged = null, error = '', cwd = '', subject = '' } = {}) {
  const codeOk = putsBack(staged);
  const can = staged && Array.isArray(staged.modes) ? new Set(staged.modes) : null;
  const choices = choicesOf(modes, { forks: !!(staged && staged.forks) }).filter((c) => (can ? can.has(c.mode) : !touchesCode(c.mode) || codeOk));
  const lines = [];
  if (subject) lines.push(subject.length > 200 ? `${subject.slice(0, 199)}\u2026` : subject, '');
  for (const c of choices) lines.push(`${c.label}: ${c.description}`);
  const why = error || (staged && typeof staged.error === 'string' ? staged.error : '');
  if (why) lines.push('', why);
  if (codeOk) lines.push('', ...fileLines(staged, cwd));
  return { message: 'Rewind', detail: lines.join('\n'), buttons: choices.map((c) => ({ mode: c.mode, label: c.label, description: c.description })) };
}

/* A choice confirmation's detail without the line of each of its `buttons` ("Code only: …"), for a page that writes
   each choice's words under it, and without the blank lines that leaves at its start. */
function withoutChoices(detail, buttons) {
  const heads = (Array.isArray(buttons) ? buttons : []).map((b) => `${b.label}: `);
  const lines = String(detail || '').split('\n').filter((l) => !heads.some((h) => l.startsWith(h)));
  while (lines.length && !lines[0].trim()) lines.shift();
  return lines.filter((l, i) => l.trim() || (i > 0 && lines[i - 1].trim())).join('\n');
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
  if (staged && typeof staged.error === 'string' && staged.error) lines.push(staged.error, '');
  lines.push(...fileLines(staged, cwd));
  const can = !!staged && staged.tracked !== false && (fork || putsBack(staged));
  return { message: fork ? 'Fork and rewind' : 'Rewind code', detail: lines.join('\n'), button: can ? (fork ? 'Fork and rewind' : 'Rewind') : '' };
}

/* What Claude Code's panel shows while it works out which files a rewind puts back. */
const CHECKING = 'Checking code changes\u2026';

module.exports = { messageOf, confirmation, choicesOf, choiceConfirmation, withoutChoices, codeConfirmation, fileLines, shownPath, touchesCode, putsBack, CHOICES, CHECKING, STATUS };
