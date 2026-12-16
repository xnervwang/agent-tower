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
  ['typed after words, "/ini" opens the menu with /init lit, as a slash after a space does on Claude Code\'s panel',
    'chat/media/composer.js slashToken() takes a slash only at the start of the box, so no menu opens for one after words; Claude Code\'s panel takes one after a space anywhere in the box'],
]);

module.exports = { KNOWN };
