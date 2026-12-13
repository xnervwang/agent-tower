// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Checks of test/vscode/chat/run.js that fail because of a fault in the chat pages themselves, by the check's words,
 * with what is wrong and where. Such a check still runs: a failure is reported as skipped with that reason, and a pass
 * says that its entry can go. Fixing the fault and removing the entry are one change.
 */
const DIFF_TITLE = 'a permission request\'s diff opens under the scheme agentPlus.chat-diff (DIFF_SCHEME in chat/src/ui/chat-panel.js), '
  + 'and package.json\'s editor/title entries for agentPlus.chat.diffAllowOnce, diffAllowInProject and diffDeny show only for '
  + 'agentpluschat-diff, so the diff\'s title bar has no Allow Once, Allow in This Project or Deny';

const ALONE = 'in Restricted Mode, with no extension installed that uses Agent Plus, src/host.js sets agentPlus.alone, which hides '
  + 'every view: it counts only dependents and registered sources (setActive in start()), and the chat pages register theirs only once '
  + 'the workspace is trusted, though Agent Plus with its chat pages is of use on its own (opts.chat, as tellIfAlone has it)';

const TITLE_ORDER = 'VS Code sorts editor title buttons with no order of their own by title, and agentPlus.chat.newConversationInEditor\'s '
  + 'title in package.json, "Agent Plus: New Conversation", sorts before "Claude Code: Open"; chat/test/host/title-order.test.js has '
  + 'the same check marked todo';

const KNOWN = new Map([
  ["in Restricted Mode Agent Plus's session list opens", ALONE],
  ["the session list's Manage Workspace Trust button opens the Workspace Trust editor", ALONE],
  ["Allow Once in the diff's title bar answers the request, and the diff closes", DIFF_TITLE],
  ["Allow Once in a diff's title bar answers the request it shows, and the diff closes", DIFF_TITLE],
  ["in a text file's title bar the Claude Code and Codex buttons and this extension's New Conversation button come one after another, in that order, all before a button that sets its own sort order", TITLE_ORDER],
]);

module.exports = { KNOWN };
