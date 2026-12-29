// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Rewinding a conversation to before one of the user's messages (OpenCode 2's /api, which OpenCode calls
 * experimental, and the engines of Claude Code and Codex): which message the engine means, and what the confirmations
 * say. An engine whose rewindModes() offers one confirms it (OpenCode's, in a host of an earlier build, takes back the
 * files and the conversation together); one that offers more (src/engines/contract.js) gets the choices of Claude
 * Code's panel, in its words: Code and conversation, Conversation only and Code only, Rewind code to here and Fork
 * session and rewind code. The steps themselves are the backend's (src/host/backend.js rewindStage, rewindCommit,
 * rewindClear).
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
/* On the conversation's first message, or while the conversation holds work (a turn, or what its background pill
   counts), the Claude Code panel goes on in a new conversation beside this one, which it leaves as it is. */
const FIRST = 'The session will be forked.';
function choiceText(mode, forks, beside = false) {
  if (mode === 'code') return 'The conversation will be unchanged.';
  const lead = forks ? (beside ? FIRST : FORKED) : REMOVED;
  return mode === 'conversation' ? `${lead} The code will be unchanged.` : lead;
}
/* The choices of `modes` (rewindModes()), in Claude Code's order: { mode, label, description }. `first` is whether
   the message is the conversation's first, `held` whether the conversation holds work. */
function choicesOf(modes, { forks = false, first = false, held = false } = {}) {
  const want = new Set(Array.isArray(modes) ? modes : []);
  return CHOICES.filter((c) => want.has(c.mode)).map((c) => ({ ...c, description: choiceText(c.mode, forks, first || held) }));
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

/* The Claude Code panel's line on the files a rewind neither restores nor deletes because their backup failed (the
   staging's `skippedForFailedBackup`), as a list of one line or none. */
function backupLines(staged) {
  const n = staged ? Math.floor(Number(staged.skippedForFailedBackup)) || 0 : 0;
  return n > 0 ? [`${n} ${n === 1 ? 'file' : 'files'} won\u2019t be restored or deleted, because a backup failed.`] : [];
}

/* The lines a staging that puts files back is described with, as Claude Code's panel writes them under its choices:
   the staging's own totals when it gives them (the lines of the files it changes), else the files' lines added up. A
   file it lists but leaves as it is says why after its path. The files whose backup failed are said first. A staging
   that lists the files without their lines (`counted: false`, OpenCode's, staged only once the user picks) says how
   many files go back. */
function fileLines(staged, cwd) {
  const files = staged && Array.isArray(staged.files) ? staged.files : [];
  if (!files.length) return [...backupLines(staged), 'No edits can be undone from here.', 'Changes by commands and agents aren\u2019t undone.'];
  const total = (key, per) => (Number.isFinite(staged[key]) ? staged[key]
    : files.reduce((n, f) => n + (UNCHANGED.has(f.status) ? 0 : Number(f[per]) || 0), 0));
  const removed = total('deletions', 'deletions');
  const added = total('insertions', 'additions');
  const head = staged.counted === false
    ? `${plural(files.length, 'file')} will go back to how ${files.length === 1 ? 'it was' : 'they were'} before this message:`
    : `${plural(removed, 'line')} will be removed and ${plural(added, 'line')} will be added across ${plural(files.length, 'file')}:`;
  const lines = [...backupLines(staged), head];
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
 * `subject` is the message rewound to; `first` and `held` as choicesOf takes them.
 */
function choiceConfirmation({ modes, staged = null, error = '', cwd = '', subject = '', first = false, held = false } = {}) {
  const codeOk = putsBack(staged);
  const can = staged && Array.isArray(staged.modes) ? new Set(staged.modes) : null;
  const choices = choicesOf(modes, { forks: !!(staged && staged.forks), first, held }).filter((c) => (can ? can.has(c.mode) : !touchesCode(c.mode) || codeOk));
  const lines = [];
  if (subject) lines.push(subject.length > 200 ? `${subject.slice(0, 199)}\u2026` : subject, '');
  for (const c of choices) lines.push(`${c.label}: ${c.description}`);
  const why = error || (staged && typeof staged.error === 'string' ? staged.error : '');
  if (why) lines.push('', why);
  if (codeOk) lines.push('', ...fileLines(staged, cwd));
  else if (backupLines(staged).length) lines.push('', ...backupLines(staged));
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
  /* Where the program says why it cannot, its words alone, as the Claude Code panel has them. */
  if (staged && typeof staged.error === 'string' && staged.error) lines.push(staged.error, ...backupLines(staged));
  else lines.push(...fileLines(staged, cwd));
  const can = !!staged && staged.tracked !== false && (fork || putsBack(staged));
  return { message: fork ? 'Fork and rewind' : 'Rewind code', detail: lines.join('\n'), button: can ? (fork ? 'Fork and rewind' : 'Rewind') : '' };
}

/*
 * The questions above as a page asks them, the Claude Code panel's new look (ChatPanel ask): { title, detail, note,
 * choices, buttons }. `detail` is the lines under the quoted message, those about the files marked as such by the page
 * (its lines with counts, its indented files and its warning); `note` the program's own words, { kind: 'said' } in a
 * grey box or { kind: 'error' } in a red one; `choices` [{ label, description, code, picked }] a list of which one is
 * picked; `buttons` [{ label, disabled? }].
 *
 * choicePage: the choice of what goes back. The choices are a list, Code and conversation picked first (else
 * Conversation only); a choice that leaves the code says nothing of the files. With the conversation alone to take back,
 * no list but the one sentence of the Claude Code panel, how it goes on (a new conversation from the first message, a
 * fork of this one while it holds work, `held`, this one otherwise), and the program's words on the code, if any, in a
 * grey box.
 */
const ONLY_CONVERSATION = 'This rewinds only the conversation, not your files. It continues in';
function choicePage({ modes, staged = null, error = '', cwd = '', first = false, held = false } = {}) {
  const ask = choiceConfirmation({ modes, staged, error, cwd, first, held });
  const why = error || (staged && typeof staged.error === 'string' ? staged.error : '');
  const note = why ? { kind: 'said', text: why } : null;
  const forks = !!(staged && staged.forks);
  if (ask.buttons.length === 1 && ask.buttons[0].mode === 'conversation' && forks) {
    const goesOn = first ? 'a new session.' : held ? 'a fork of this session.' : `this session. ${FORKED}`;
    return { title: 'Rewind', detail: [`${ONLY_CONVERSATION} ${goesOn}`, ...backupLines(staged)].join('\n'), note, choices: [], buttons: [{ label: 'Rewind' }], only: 'conversation' };
  }
  const picked = (ask.buttons.find((b) => b.mode === 'both') || ask.buttons.find((b) => b.mode === 'conversation') || ask.buttons[0] || {}).mode;
  const choices = ask.buttons.map((b) => ({ label: b.label, description: b.description, code: touchesCode(b.mode), picked: b.mode === picked }));
  return { title: 'Rewind', detail: (putsBack(staged) ? fileLines(staged, cwd) : backupLines(staged)).join('\n'), note, choices, buttons: [{ label: 'Rewind' }] };
}
/* codePage: Rewind code to here (`fork` false) or Fork session and rewind code (`fork` true). Where the program cannot
   put the files back, only its words, in a red box, and the button greyed out. */
function codePage(staged, { fork = false, cwd = '' } = {}) {
  const label = fork ? 'Fork and rewind' : 'Rewind';
  const title = fork ? 'Fork and rewind' : 'Rewind code';
  const said = staged && typeof staged.error === 'string' ? staged.error : '';
  if (said) return { title, detail: [...(fork ? ['A new forked session will be created after rewinding.'] : []), ...backupLines(staged)].join('\n'), note: { kind: 'error', text: said }, choices: [], buttons: [{ label, disabled: true }] };
  const can = !!staged && staged.tracked !== false && (fork || putsBack(staged));
  const lines = [...(fork ? ['A new forked session will be created after rewinding.', ''] : []), ...fileLines(staged, cwd)];
  return { title, detail: lines.join('\n'), note: null, choices: [], buttons: [{ label, ...(can ? {} : { disabled: true }) }] };
}

/* What Claude Code's panel shows while it works out which files a rewind puts back. */
const CHECKING = 'Checking code changes\u2026';

module.exports = { messageOf, confirmation, choicesOf, choiceConfirmation, withoutChoices, codeConfirmation, choicePage, codePage, fileLines, backupLines, shownPath, touchesCode, putsBack, CHOICES, CHECKING, STATUS };
