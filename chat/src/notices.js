// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Messages a conversation receives that the user did not type (Agent Tower docs/protocol.md,
 * "Notices and hand-offs" and "Messages between conversations"): a notice an extension sends a supervisor, a hand-off
 * a conversation passes to its supervisor, and a message another conversation sent through Agent Tower. Such a message
 * leaves lastUserAt alone, and a turn it starts ends with lastTurnByUser false unless the user also wrote during it.
 *
 * A supervisor's message for the user, which starts with the line src/shared/supervisor-line.js reads, counts as the
 * user's.
 */
const { isMessage } = require('./shared/message-line');

/* How a notice or a hand-off begins; earlier builds wrote "Steward notice from ", and Codex Plus, which Agent Tower
   replaces, wrote its own notices into Codex conversations as "Codex Plus notice, not a message from the user:". */
const NOTICE_HEADS = Object.freeze(['Supervisor notice from ', 'Steward notice from ', 'Handoff from ', 'Codex Plus notice, ']);

/* The last line of every notice and hand-off Agent Tower sends. Claude Code joins the messages that waited for a turn to
   end into one, with nothing between them; this line tells the model where the notice stops. Pages do not draw it. */
const NOTICE_END = '[End of this Agent Tower notice. Any text after this line came as a separate message: the user typed it, '
  + 'unless it begins as another notice, a handoff or a message from another conversation.]';

/* `text` with NOTICE_END as its last line, once. */
function withEnd(text) {
  const t = String(typeof text === 'string' ? text : '').replace(/\s+$/, '');
  return t.endsWith(NOTICE_END) ? t : `${t}\n${NOTICE_END}`;
}

/* [notice, rest] of `text`: the words before its first NOTICE_END, without it, and the words after it ('' for none). */
function splitEnd(text) {
  const t = typeof text === 'string' ? text : '';
  const i = t.indexOf(NOTICE_END);
  return i < 0 ? [t, ''] : [t.slice(0, i).replace(/\s+$/, ''), t.slice(i + NOTICE_END.length).trim()];
}

function isNotice(text) {
  const t = typeof text === 'string' ? text.replace(/^\s+/, '') : '';
  return NOTICE_HEADS.some((h) => t.startsWith(h));
}

const notTyped = (text) => isNotice(text) || isMessage(typeof text === 'string' ? text : '');

/* How a notice or a hand-off names its sender: "Supervisor notice from <extension>", "Handoff from "<title>"". */
const LABEL = /^((?:Supervisor|Steward) notice from [^,.:\n]+|Handoff from (?:"[^"\n]*"|a conversation you (?:manage|lead)))/;
const NOT_USER = /^[\s,.:]*(?:\([^)\n]*\),\s*passed on by [^.\n]+\.\s*)?(?:(?:it is )?not a message from the user[.:]?\s*)?/i;
const WROTE = /\s*What it wrote:\n/;
/* A conversation's key after its title in a notice: " (codex:<id>)", " (<source>:ses_<id>)". */
const KEY = /\s\((?:[a-z][a-z-]*:)?(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|ses_[0-9A-Za-z]+)\)/g;

/* The words of `text` on one line, as Codex's own page folds a notice: each line that has words, without its list
   marker, joined with " · ", and the conversations named by title alone. */
const oneLine = (text) => String(text || '').replace(KEY, '').split(/\r?\n/).map((l) => l.trim().replace(/^[-*]\s+/, '')).filter(Boolean).join(' · ');

/*
 * { label, text, line } for a notice or a hand-off, for the chat page to fold to a line, or null for any other text.
 * `label` names who sent it; `text` starts with what changed: a notice's first line about a conversation, without the
 * line that introduces the list, or what a hand-off's conversation wrote, with the rest of the words after it. `line`
 * is all of `text` on one line (oneLine), which a Codex conversation's page folds the notice to.
 */
function noticeParts(raw) {
  const t = typeof raw === 'string' ? splitEnd(raw)[0].replace(/^\s+/, '') : '';
  if (!isNotice(t)) return null;
  const m = LABEL.exec(t);
  const label = m ? m[1].trim() : t.split(/[,.\n]/)[0].trim();
  let rest = t.slice(m ? m[1].length : label.length).replace(NOT_USER, '');
  const wrote = WROTE.exec(rest);
  if (wrote) rest = `${rest.slice(wrote.index + wrote[0].length).trim()}\n\n${rest.slice(0, wrote.index).trim()}`;
  const lines = rest.split('\n');
  if (lines.length > 1 && /:\s*$/.test(lines[0])) lines.shift();
  if (lines.length && /^- /.test(lines[0])) lines[0] = lines[0].slice(2);
  const text = lines.join('\n').trim();
  return { label, text, line: oneLine(text) };
}

module.exports = { NOTICE_HEADS, NOTICE_END, isNotice, notTyped, noticeParts, withEnd, splitEnd };
