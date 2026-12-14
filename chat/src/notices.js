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

/* How a notice or a hand-off begins; earlier builds wrote "Steward notice from ". */
const NOTICE_HEADS = Object.freeze(['Supervisor notice from ', 'Steward notice from ', 'Handoff from ']);

function isNotice(text) {
  const t = typeof text === 'string' ? text.replace(/^\s+/, '') : '';
  return NOTICE_HEADS.some((h) => t.startsWith(h));
}

const notTyped = (text) => isNotice(text) || isMessage(typeof text === 'string' ? text : '');

/* How a notice or a hand-off names its sender: "Supervisor notice from <extension>", "Handoff from "<title>"". */
const LABEL = /^((?:Supervisor|Steward) notice from [^,.:\n]+|Handoff from (?:"[^"\n]*"|a conversation you (?:manage|lead)))/;
const NOT_USER = /^[\s,.:]*(?:\([^)\n]*\),\s*passed on by [^.\n]+\.\s*)?(?:(?:it is )?not a message from the user[.:]?\s*)?/i;
const WROTE = /\s*What it wrote:\n/;

/*
 * { label, text } for a notice or a hand-off, for the chat page to fold to a line, or null for any other text. `label`
 * names who sent it; `text` starts with what changed: a notice's first line about a conversation, without the line that
 * introduces the list, or what a hand-off's conversation wrote, with the rest of the words after it.
 */
function noticeParts(raw) {
  const t = typeof raw === 'string' ? raw.replace(/^\s+/, '') : '';
  if (!isNotice(t)) return null;
  const m = LABEL.exec(t);
  const label = m ? m[1].trim() : t.split(/[,.\n]/)[0].trim();
  let rest = t.slice(m ? m[1].length : label.length).replace(NOT_USER, '');
  const wrote = WROTE.exec(rest);
  if (wrote) rest = `${rest.slice(wrote.index + wrote[0].length).trim()}\n\n${rest.slice(0, wrote.index).trim()}`;
  const lines = rest.split('\n');
  if (lines.length > 1 && /:\s*$/.test(lines[0])) lines.shift();
  if (lines.length && /^- /.test(lines[0])) lines[0] = lines[0].slice(2);
  return { label, text: lines.join('\n').trim() };
}

module.exports = { NOTICE_HEADS, isNotice, notTyped, noticeParts };
