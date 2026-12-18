// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the OUT box of a Claude Code call shows once the user declined it, stopped it or it was interrupted, as the
 * Claude Code panel shows such a call's result (media/chat.js endedOut):
 *
 *   shown(text, forClaude)  the result's words, unless they are one of the sentences the program writes for such an end
 *                           (OWN: the call declined, stopped while it ran, stopped before it ran, interrupted, denied by
 *                           the settings), which the panel shows nothing for; the note the program adds after a refusal
 *                           about the user's next message (NOTE) left off first, and before that the parts the program
 *                           marks as written for the model alone (`forClaude`, a shell call's tool_result_meta
 *                           for_claude, each taken out once). The words the user gave with a refusal (after REASON or
 *                           SAID) are what remains of such a result.
 *   withoutForClaude(text, forClaude)  `text` with those parts taken out, as the panel shows a failed shell call's output.
 *   withoutNote(text)       `text` without NOTE at its end.
 *   reasonOf(text)          the words the user gave with a refusal, in either of the forms a result gives them in; ''
 *                           for none.
 *
 * Result words the panel does not know as one of those sentences (another build's, a hook's, a plugin's) show as they
 * are. It has no DOM, so the tests can require it; the page loads it as window.ClaudeEndedWords before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeEndedWords = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const REFUSED = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file).';
  const DECLINED = `${REFUSED} STOP what you are doing and wait for the user to tell you how to proceed.`;
  const CORRECTION = ' Correction to the text above: this call was stopped while running, not refused before it ran. It may have run in part or in full,';
  /* The sentences the program writes for a call that did not end on its own. */
  const OWN = new Set([
    DECLINED,
    `${DECLINED}${CORRECTION} and its changes may have been written. No permission prompt was involved. Work it started elsewhere (a remote command, a background process) may still be running, so check before starting the same work again. The instruction to stop and wait still stands.`,
    `${DECLINED}${CORRECTION} and files it sends may have reached the connector. Tell the user before sending any of them again. The instruction to stop and wait still stands.`,
    'Permission for this tool use was denied. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). Try a different approach or report the limitation to complete your task.',
    'The user doesn\'t want to take this action right now. STOP what you are doing and wait for the user to tell you how to proceed.',
    '[Request interrupted by user for tool use]',
    '[Tool call not completed: your task was stopped. The call may have run in part or in full. Run it again only if a later message tells you to continue.]',
    '[Tool call skipped: your task was stopped before this call ran. Run it only if a later message tells you to continue.]',
  ]);
  /* What the program adds at the end of a refusal's result. */
  const NOTE = '\n\nNote: The user\'s next message may contain a correction or preference. Pay close attention \u2014 if they explain what went wrong or how they\'d prefer you to work, consider saving that to memory for future sessions.';
  /* What comes before the words the user gave with a refusal, in either of the forms a result gives them in. */
  const REASON = `${REFUSED} The user provided the following reason for the rejection: `;
  const SAID = `${REFUSED} To tell you how to proceed, the user said:\n`;

  const parts = (forClaude) => (Array.isArray(forClaude) ? forClaude.filter((p) => typeof p === 'string' && p) : []);
  function withoutForClaude(text, forClaude) {
    return parts(forClaude).reduce((t, p) => t.replace(p, ''), String(text || ''));
  }

  const withoutNote = (text) => { const t = String(text || ''); return t.endsWith(NOTE) ? t.slice(0, -NOTE.length) : t; };

  function reasonOf(text) {
    const t = withoutNote(text);
    const lead = [REASON, SAID].find((l) => t.startsWith(l));
    return lead ? t.slice(lead.length).trim() : '';
  }

  function shown(text, forClaude) {
    const t = withoutNote(withoutForClaude(text, forClaude));
    if (OWN.has(t)) return '';
    const lead = [REASON, SAID].find((l) => t.startsWith(l));
    return (lead ? t.slice(lead.length) : t).trim();
  }

  return { shown, withoutForClaude, withoutNote, reasonOf, OWN, NOTE, REASON, SAID };
}));
