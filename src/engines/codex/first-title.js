// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The name a Codex conversation gets with its first message, as Codex's own page gives it (thread/name/set) when the
 * message starts a conversation: the message's text as it goes to Codex, with the start of each long paste it goes
 * with after it (pasted.js excerptOf), taken from the last "## My request:" on, so that the user's words come first and
 * the pastes after them, and the files' list before them is left out, and without the line that names who sent a message
 * another conversation or a supervisor sent (mapper.js wordsOf); cut to its first 2000 characters, made one line
 * of plain words (oneLine), and cut to 60 characters, the last of them "…". A message with no words and no paste gives
 * no name.
 *
 * Codex's page then asks a model for a shorter title, whatever the model provider: on an OpenAI account its own title
 * model, elsewhere the catalog's default model at low effort, in a temporary thread. It keeps that title when the model
 * gives one and the conversation still has the name above; when it gives none, the name above is the one Codex keeps.
 * This engine does the same (model-title.js, conversation.js shorten()), and asks for the name above before the
 * message's turn starts, so that the conversation's list shows the name from the moment the conversation is in it
 * (Codex starts it here when its tab opens, not with its first message, as its page does).
 *
 *   titleOf(text, excerpts)        the name, '' for none
 *   wordsFor(text, excerpts)       the words the name is made from, at most 2000 characters, which a model's title is
 *                                  asked about
 *   nameFirst(request, id, name)   asks Codex to keep `name`; resolves whether it did
 */
const { requestOf, wordsOf } = require('./mapper');

const MAX_CHARS = 60;
const TEXT_CHARS = 2000;
/* The name a conversation sent no message yet is given when it moves to another channel (index.js moveTo): Codex writes
   a thread to disk with its first turn or with a name, and only one on disk can be resumed by another app-server. These
   are the words the chat pages show for a conversation with no title. The conversation does not take them for its title,
   and its first message names it as any first message does. */
const UNSENT_NAME = 'New conversation';
/* How long the message waits for Codex to keep the name before its turn starts anyway. */
const NAME_TIMEOUT_MS = 5000;
/* What Codex answers to a name for a thread it has not written down yet; Codex's page tries once more after RETRY_MS. */
const NOT_WRITTEN = /rollout[\s\S]*is empty/i;
const RETRY_MS = 500;

/* A line as it reads in plain words, as Codex's page tells one that needs no markdown taken out of it. */
const PLAIN = /^(?:[a-zA-Z0-9 .,!?'"()/_-]|: |[^\p{ASCII}\s\p{Cc}\p{Co}])+$/u;
const plainLine = (s) => PLAIN.test(s) && !/(?:^|[^a-z0-9])_|_(?![a-z0-9])/i.test(s) && !s.startsWith('-') && !/^\d+[.)](?: |$)/.test(s);

/* The words of one line of markdown, its marks taken out: links and images by their words, code by its text, emphasis,
   tags and escapes dropped, a table's bars as spaces. */
function inlineWords(s) {
  return s.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<(https?:\/\/[^>\s]+)>/g, '$1')
    .replace(/(`+)([\s\S]*?)\1/g, '$2')
    .replace(/<\/?[A-Za-z][^>]*>/g, '')
    .replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, '$2')
    .replace(/(^|[^\w*])\*(?=\S)([^*]*?\S)\*(?!\w)/g, '$1$2')
    .replace(/(^|[^\w])_(?=\S)([^_]*?\S)_(?!\w)/g, '$1$2')
    .replace(/~~(?=\S)([\s\S]*?\S)~~/g, '$1')
    .replace(/\|/g, ' ')
    .replace(/\\([!-/:-@[-`{-~])/g, '$1');
}

/* Markdown as Codex's page reads it out for a name, block by block: a fence's lines as they are, a heading, a quote or
   an item without its mark, a rule and a table's line of dashes left out. */
function markdownWords(text) {
  const out = [];
  let fence = '';
  for (const line of text.split('\n')) {
    const open = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (fence) {
      if (open && open[1][0] === fence[0] && open[1].length >= fence.length && /^ {0,3}[`~]+\s*$/.test(line)) fence = '';
      else out.push(line);
      continue;
    }
    if (open) { fence = open[1]; continue; }
    if (/^ {0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line) || /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(line)) continue;
    out.push(inlineWords(line.replace(/^ {0,3}#{1,6}(?:\s+|$)/, '').replace(/\s+#+\s*$/, '').replace(/^(?:\s*>)+\s?/, '')
      .replace(/^\s*(?:[-*+]|\d{1,9}[.)])\s+(?:\[[ xX]\]\s+)?/, '')));
  }
  return out.join(' ');
}

/* `text` as one line of plain words: as it is, its lines and spaces run together, when every line already reads as
   plain words; its markdown read out otherwise. */
function oneLine(text) {
  const t = String(text == null ? '' : text).replace(/\uE200[^\uE201]*\uE201/g, '').trim();
  const plain = t.includes('\n') ? t.split('\n').every((l) => l === '' || (!l.startsWith(' ') && plainLine(l))) : t === '' || plainLine(t);
  return plain ? t.replace(/[ \n]+/g, ' ') : markdownWords(t).replace(/\s+/g, ' ').trim();
}

/* `text` trimmed, its white space as single spaces, and cut to `max` characters, the last of them "…". */
function cut(text, max) {
  const t = String(text == null ? '' : text).trim().replace(/\s+/g, ' ');
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1).replace(/[\uD800-\uDFFF]$/, '').trimEnd()}…`;
}

function wordsFor(text, excerpts = []) {
  const all = [String(text == null ? '' : text), ...(Array.isArray(excerpts) ? excerpts : [])].join('\n\n').trim();
  return wordsOf(requestOf(all)).trim().slice(0, TEXT_CHARS);
}

function titleOf(text, excerpts = []) {
  const words = wordsFor(text, excerpts);
  return words ? cut(oneLine(words), MAX_CHARS) : '';
}

async function nameFirst(request, id, name, { log = () => {}, wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  if (!name) return false;
  const ask = () => request('thread/name/set', { threadId: id, name }, { timeoutMs: NAME_TIMEOUT_MS });
  try {
    await ask();
    return true;
  } catch (e) {
    let err = e;
    if (NOT_WRITTEN.test(String((e && e.message) || ''))) {
      await wait(RETRY_MS);
      try { await ask(); return true; } catch (again) { err = again; }
    }
    log(`codex did not keep the name of conversation ${id} from its first message: ${(err && err.message) || err}`);
    return false;
  }
}

module.exports = { titleOf, wordsFor, oneLine, cut, nameFirst, MAX_CHARS, UNSENT_NAME };
