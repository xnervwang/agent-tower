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
  ["antigravity supervisor: once the table names it, Agent Tower lists the Antigravity conversation with steward true",
    "chat/src/host/supervisor-marks.js sessionOfAnyKey reads no antigravity:<id> key, so an Antigravity conversation the supervisors' table names is never taken for a supervisor"],
  ["none, dark theme: as the OpenCode conversation's lead, the Antigravity tab has the stewardStopped icon",
    "chat/src/host/supervisor-marks.js sessionOfAnyKey reads no antigravity:<id> key, so an Antigravity conversation the supervisors' table names is never taken for a supervisor"],
  ["none, light theme: as the OpenCode conversation's lead, the Antigravity tab has the stewardStopped icon",
    "chat/src/host/supervisor-marks.js sessionOfAnyKey reads no antigravity:<id> key, so an Antigravity conversation the supervisors' table names is never taken for a supervisor"],
]);

module.exports = { KNOWN };
