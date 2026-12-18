// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The messages sent in Codex conversations, oldest first, which Up brings back in the message box of a Codex
 * conversation that has no message of its own yet, as Codex's new chat page brings back the prompts sent in any of its
 * chats (its prompt-history). They are kept in the extension's global state (KEY), shared by every window and
 * conversation: at most MAX, and a message the same as the latest one is not kept twice in a row. Only what the user
 * typed is kept: not a message another conversation or a supervisor sent, a wake-up's or one the extension added.
 *
 * createPromptHistory({ memo }) gives { list(), record(text) }; `memo` is the global state, or null to keep nothing.
 */
const brand = require('../brand');

const KEY = `${brand.prefix}.codexPromptHistory`;
const MAX = 100;
const MAX_TEXT = 20000;

/* `list` with `text` after it, the latest MAX kept. */
function withPrompt(list, text) {
  const kept = (Array.isArray(list) ? list : []).filter((t) => typeof t === 'string' && t.trim());
  const t = typeof text === 'string' ? text.slice(0, MAX_TEXT) : '';
  if (!t.trim() || kept[kept.length - 1] === t) return kept.slice(-MAX);
  return [...kept, t].slice(-MAX);
}

/* Whether a conversation's `userMessage` event is one the user typed. */
const typed = (ev) => !!ev && ev.type === 'userMessage' && typeof ev.text === 'string' && !ev.synthetic && !ev.sender && !ev.supervisor && !ev.wakeup;

function createPromptHistory({ memo = null } = {}) {
  const read = () => { try { const v = memo && typeof memo.get === 'function' ? memo.get(KEY, []) : []; return Array.isArray(v) ? v.filter((t) => typeof t === 'string') : []; } catch (_) { return []; } };
  return {
    list: () => read().slice(-MAX),
    record(text) {
      if (!memo || typeof memo.update !== 'function') return;
      const next = withPrompt(read(), text);
      if (JSON.stringify(next) === JSON.stringify(read())) return;
      Promise.resolve(memo.update(KEY, next)).catch(() => {});
    },
  };
}

module.exports = { createPromptHistory, withPrompt, typed, KEY, MAX };
