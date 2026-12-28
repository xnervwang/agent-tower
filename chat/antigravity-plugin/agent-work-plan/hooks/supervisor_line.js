// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/hooks/supervisor_line.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * The first line of a message a supervisor sends for the user (Agent Tower's docs/protocol.md, "The supervisor's first
 * line"):
 *
 *     Sent by the supervisor "<title>" (<key>) for the user:
 *
 * <key> is a Claude Code session id, a UUID in lower case, or "<source id>:<session id>" for another agent's conversation.
 * Agent Tower puts the line before each message a supervisor passes on, and each agent reads it to tell such a
 * message from one the user typed.
 *
 * Earlier builds wrote "steward" for "supervisor"; parse_line() accepts either word. Letters outside the title and the key
 * match in any case. In "<source id>:<session id>" only a lower-case source id counts, and the session id keeps its case.
 * "claude-code:<session id>" names a Claude Code conversation too and reads as its bare session id. Agent Tower's
 * src/supervisor-line.js keeps the same rules, and the tests check the two against one set of examples. Both count
 * characters as code points, change the case of A to Z only, and use no regular expression class for white space, since
 * its members differ between Python and JavaScript.
 */
const { match } = require('./pycompat');

const HEAD = 'Sent by the supervisor ';
const TAIL = ' for the user:';
const WORDS = ['supervisor', 'steward'];
const MAX_TITLE = 200;
const CLAUDE = 'claude-code';
/* UUID and KEY end in $, which in Python's re also matches before a newline that ends the text: key_of() applies them
   through matchEnd() so that a key ending in one newline reads as it does there. */
const UUID = /^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$/;
const KEY = /^([a-z0-9][a-z0-9-]{0,63}):([A-Za-z0-9][A-Za-z0-9_-]{0,199})$/;
/* The marks the extensions draw with a title, each with an optional variation selector (as in messaging.js). Written from
   a string, so that its source holds the characters themselves. */
const MARKS = new RegExp('(?:\u{1F451}|\u{1F6CE}|\u{1F514}|\u{1F4E9}|\u2709|\u23F3)[\uFE0E\uFE0F]?', 'u');
const EVERY_MARK = new RegExp(MARKS.source, 'gu');
/* What sender_of() skips before the first line. */
const LEADING = ' \t\n\r\u000b\u000c';

/* re.match(`re`, `text`) for a pattern ending in $: also a match of `text` without the one newline that ends it, whose
   groups leave the newline out. */
function matchEnd(re, text) {
  return match(re, text) || (text.endsWith('\n') ? match(re, text.slice(0, -1)) : null);
}

/* A control character, or one of the line and paragraph separators. */
function breaks(c) {
  const n = c.codePointAt(0);
  return n < 0x20 || n === 0x7f || n === 0x85 || n === 0x2028 || n === 0x2029;
}

function fold(s) {
  return s.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32));
}

/* `s` without the characters of `chars` at its start and its end (str.strip(chars)); pycompat's strip() takes no
   `chars`. */
function strip(s, chars) {
  let i = 0;
  let j = s.length;
  while (i < j && chars.includes(s[i])) i += 1;
  while (j > i && chars.includes(s[j - 1])) j -= 1;
  return s.slice(i, j);
}

/* `s` without the characters of `chars` at its end (str.rstrip(chars)). */
function rstrip(s, chars) {
  let j = s.length;
  while (j > 0 && chars.includes(s[j - 1])) j -= 1;
  return s.slice(0, j);
}

/* The first `n` code points of `s`. */
function head(s, n) {
  let out = '';
  let count = 0;
  for (const c of s) {
    if (count >= n) break;
    out += c;
    count += 1;
  }
  return out;
}

function clean_title(title) {
  let s = (typeof title === 'string' ? title : '').replace(EVERY_MARK, ' ');
  let mapped = '';
  for (const c of s) mapped += breaks(c) ? ' ' : c === '"' ? "'" : c;
  s = strip(mapped.replace(/ {2,}/g, ' '), ' ');
  return strip(head(s, MAX_TITLE), ' ');
}

function key_of(key) {
  if (typeof key !== 'string') return '';
  if (matchEnd(UUID, key)) return key.toLowerCase();
  const m = matchEnd(KEY, key);
  if (!m) return '';
  if (m[1] === CLAUDE) return matchEnd(UUID, m[2]) ? m[2].toLowerCase() : '';
  return key;
}

function parts(key) {
  const at = key.indexOf(':');
  return at < 0 ? [CLAUDE, key] : [key.slice(0, at), key.slice(at + 1)];
}

/* The line for a message from supervisor `key`, without `title` when the cleaned title is empty or is the key;
   '' for an unusable key. */
function first_line(title, key) {
  const k = key_of(key);
  if (!k) return '';
  const t = clean_title(title);
  return `${HEAD}${t && t !== k ? `"${t}" ` : ''}(${k})${TAIL}`;
}

/* Whether `s` begins with the words of the first line before the title, for `word`, in any case. */
function opens(s, word) {
  const words = `sent by the ${word} `;
  return fold(s.slice(0, words.length)) === words;
}

/*
 * { key, title, sourceId, sessionId } when `line` is the whole first line, else null. Spaces and tabs at its end, then
 * one carriage return, are allowed. Only the words before the title and after the key match in any case, so only those
 * are folded, and a line that does not begin with those words is read no further.
 */
function parse_line(line) {
  if (typeof line !== 'string' || !WORDS.some((w) => opens(line, w))) return null;
  let s = line.endsWith('\r') ? line.slice(0, -1) : line;
  s = rstrip(s, ' \t');
  const word = WORDS.find((w) => opens(s, w));
  const tail = `)${fold(TAIL)}`;
  if (word === undefined || fold(s.slice(-tail.length)) !== tail) return null;
  const start = `sent by the ${word} `.length;
  if (s.length < start + tail.length) return null;
  const inner = s.slice(start, s.length - tail.length);
  const cut = inner.lastIndexOf('(');
  if (cut < 0) return null;
  const before = inner.slice(0, cut);
  const key = key_of(inner.slice(cut + 1));
  let title;
  if (before === '') title = '';
  else if (before.length >= 3 && before.startsWith('"') && before.endsWith('" ')) title = before.slice(1, -2);
  else return null;
  if (!key) return null;
  const [sourceId, sessionId] = parts(key);
  return { key, title, sourceId, sessionId };
}

/* [the first line of `text` after the white space before it, the rest after its newline]; null for what is no text. */
function first(text) {
  if (typeof text !== 'string') return null;
  let i = 0;
  while (i < text.length && LEADING.includes(text[i])) i += 1;
  const s = text.slice(i);
  const end = s.indexOf('\n');
  return end < 0 ? [s, ''] : [s.slice(0, end), s.slice(end + 1)];
}

function sender_of(text) {
  const got = first(text);
  return got ? parse_line(got[0]) : null;
}

function body_of(text) {
  if (typeof text !== 'string') return '';
  const got = first(text);
  return got && parse_line(got[0]) ? got[1] : text;
}

module.exports = { HEAD, TAIL, WORDS, MAX_TITLE, CLAUDE, UUID, KEY, MARKS, LEADING, clean_title, key_of, first_line, parse_line, sender_of, body_of };
