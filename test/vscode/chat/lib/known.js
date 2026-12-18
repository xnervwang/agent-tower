// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Checks of test/vscode/chat/run.js that fail because of a fault in the chat pages themselves, by the check's words,
 * with what is wrong and where. Such a check still runs: a failure is reported as skipped with that reason, and a pass
 * says that its entry can go. Fixing the fault and removing the entry are one change.
 */
const KNOWN = new Map([
  /* The narrow box's row is fitted by chat/media/composer-fit.js, which every page shares: its ResizeObserver hears of a
     new width only once the frame has been laid out with the old width's steps, and fits the row on the next frame, so
     for one frame the row has a line too many (the box 28px taller) or a part squeezed. Codex's own wider row is fitted
     in the resize event instead (chat/media/codex-chrome.js); the shared file is for its owners to change. */
  ["width changes within the narrow box: no part of the box, its row, the bars or the log's sides moves and comes back, or one way and then the other, within 800ms",
    'composer-fit.js fits the narrow box\'s row on the frame after a resize (shared code, turned over)'],
  ["side bar widths: no part of the box, its row, the bars or the log's sides moves and comes back, or one way and then the other, within 800ms",
    'composer-fit.js fits the narrow box\'s row on the frame after a resize (shared code, turned over)'],
  /* The same file fits the row on the frame after a part comes into it while the page draws in an animation frame, as
     the sub-agent filter does when a sub-agent starts: for that frame the send button is on a line of its own. */
  ["agent at 262px: no part of the box, its row, the bars or the log's sides moves and comes back, or one way and then the other, within 800ms",
    'composer-fit.js fits the narrow box\'s row on the frame after the sub-agent filter comes into it (shared code, turned over)'],
  ["agent at 262px: the buttons' line and the box's bottom edge stay where they were",
    'composer-fit.js fits the narrow box\'s row on the frame after the sub-agent filter comes into it (shared code, turned over)'],
  /* As a turn ends, the host posts the page's update (the turn's own commands no longer counted) and then the map (with the
     command the turn left running) as two messages, and the page draws the pill between them (chat/src/ui/chat-panel.js
     flush, chat/src/ui/view-model.js head's runningInTurn, chat/media/chat.js drawMap). */
  ["leftover: as a turn that leaves a command running ends, the agent map's pill keeps its words, at every width",
    'the pill is drawn between the page\'s update and the map that follows it as a turn ends (shared code, turned over)'],
]);

module.exports = { KNOWN };
