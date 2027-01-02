// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a picture of a chat tab says of the tab and of the page's header when its step drew the page's log from a view
 * it gave the page itself (a 'reset' posted in the page, as the host posts a conversation's view), which run.js adds to
 * the picture's expect for a shot taken with `given: true`. The conversation Agent Tower has open in that tab runs no
 * turn of that log and keeps its own title and state: the tab's title and its icon, with or without a status dot, are
 * that conversation's and do not follow the log, and the header's title is only the one the step gave the view, if any.
 *
 * GIVEN_STEPS names, for each step file, the pictures of a tab it takes of such a log, which given-view.test.js checks
 * are shot with `given: true`.
 */
const GIVEN = 'The step gave the page this log itself, with no turn of it running in Agent Tower: the tab\'s title and its icon, '
  + 'with or without a status dot, are those of the conversation Agent Tower has open in the tab and do not follow the log, '
  + 'and the header\'s title is only the one the step gave the log, if any.';

/* The expect of a picture shot with `given: true`. */
function givenExpect(expect) {
  const e = typeof expect === 'string' ? expect.trim() : '';
  return e ? `${e} ${GIVEN}` : GIVEN;
}

/* The pictures of a tab whose log the step gave the page, by step file (lib/<file>.js). */
const GIVEN_STEPS = Object.freeze({
  'claude-tail-rows': ['ctr4-claude-calls-narrow', 'ctr5-claude-agent-caret'],
  'cx-composer': ['cx-composer-tobottom', 'cx-composer-effort-ink'],
  'cx-messages': ['cxm3-reply-breaks-table', 'cxm4-reply-copied', 'cxm7-history-failed', 'cxm7b-history-failed-redrawn', 'cxm8-edit-latest',
    'cxm8b-editing', 'cxm9-implement-changed-plan', 'cxm15-user-code-ink', 'cxm12-review-mode', 'cxm13-review-comment-card', 'cxm14-plugin-mention'],
  'cx-railcard': ['cx-railcard-1-edit-tab'],
  'cx-timeline-rows': ['cx-tl-plan-ask', 'cx-tl-plan-tab', 'cx-tl-plan-narrow', 'cx-tl-plan-mode-icon', 'cx-tl-plan-mode-words', 'cx-tl-plan-tab-541',
    'cx-tl-plan-tab-500', 'cx-tl-cards', 'cx-tl-files-open', 'cx-tl-fork-narrow', 'cx-tl-commands', 'cx-tl-bg-shown', 'cx-tl-req-permissions',
    'focus-back-03-codex', 'cx-tl-req-mcp', 'cx-tl-req-link', 'cx-tl-focus-folded', 'cx-tl-focus-open', 'cx-tl-skill', 'cx-tl-skill-reading',
    'turn-skills-codex'],
});

module.exports = { GIVEN, givenExpect, GIVEN_STEPS };
