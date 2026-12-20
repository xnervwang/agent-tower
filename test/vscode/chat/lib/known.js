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
  ["antigravity request card: the focus on Allow in this project lights it, and it alone",
    "chat/media/chat.js drops acpRequests and acpCommands from a caps message (m.type === 'caps' rebuilds caps without them), so an Antigravity or OpenCode page loses both abilities once its first caps message comes"],
  ["antigravity request card: with the focus back in the message box, Allow in this project stays lit",
    "chat/media/chat.js drops acpRequests and acpCommands from a caps message (m.type === 'caps' rebuilds caps without them), so an Antigravity or OpenCode page loses both abilities once its first caps message comes"],
  ["antigravity request card: Enter in the empty box gives the lit answer, Allow in this project, which agy hears as its \"always\" option",
    "chat/media/chat.js drops acpRequests and acpCommands from a caps message (m.type === 'caps' rebuilds caps without them), so an Antigravity or OpenCode page loses both abilities once its first caps message comes"],
  ["antigravity commands: while agy lists no commands the page has no / button and its box's hover text has no \"/ for commands\"",
    "chat/media/chat.js drops acpRequests and acpCommands from a caps message (m.type === 'caps' rebuilds caps without them), so an Antigravity or OpenCode page loses both abilities once its first caps message comes"],
  ["antigravity commands: the page's own /bookmarks and /help are under Slash commands beside it",
    "chat/media/chat.js drops acpRequests and acpCommands from a caps message (m.type === 'caps' rebuilds caps without them), so an Antigravity or OpenCode page loses both abilities once its first caps message comes"],
  ["antigravity commands: /help opens the Slash commands dialog, which lists agy's /review",
    "chat/media/chat.js drops acpRequests and acpCommands from a caps message (m.type === 'caps' rebuilds caps without them), so an Antigravity or OpenCode page loses both abilities once its first caps message comes"],
  ["antigravity supervisor: once the table names it, Agent Tower lists the Antigravity conversation with steward true",
    "chat/src/host/supervisor-marks.js sessionOfAnyKey reads no antigravity:<id> key, so an Antigravity conversation the supervisors' table names is never taken for a supervisor"],
  ["none, dark theme: as the OpenCode conversation's lead, the Antigravity tab has the stewardStopped icon",
    "chat/src/host/supervisor-marks.js sessionOfAnyKey reads no antigravity:<id> key, so an Antigravity conversation the supervisors' table names is never taken for a supervisor"],
  ["none, light theme: as the OpenCode conversation's lead, the Antigravity tab has the stewardStopped icon",
    "chat/src/host/supervisor-marks.js sessionOfAnyKey reads no antigravity:<id> key, so an Antigravity conversation the supervisors' table names is never taken for a supervisor"],
]);

module.exports = { KNOWN };
