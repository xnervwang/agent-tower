// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How Agent Tower names a conversation that has no title where it would quote the title, in the session list's
 * notices, lines and dialogs (src/session-list.js quoted(), src/temp-words.js): by its agent, "an untitled Codex
 * conversation", as the Conversations list shows such a row as (untitled) and its id nowhere. `kind` goes before the
 * agent, "an untitled temporary Codex conversation"; with no agent known, "an untitled conversation".
 *
 *   untitledName(agent, kind)   the words, in lower case as they stand inside a sentence
 */
function untitledName(agent = '', kind = '') {
  const words = [kind, agent].map((s) => String(s || '').trim()).filter(Boolean);
  return `an untitled ${words.map((s) => `${s} `).join('')}conversation`;
}

module.exports = { untitledName };
