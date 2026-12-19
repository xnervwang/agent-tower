// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Agent Tower says when it opens a conversation from a window it does not belong in (src/views.js openAnywhere):
 * the status bar line when another window opened it, and the notification when no window of its project is open; and
 * the notification that a supervisor opened a conversation's tab in the background (src/views.js afterOpen).
 */
const OPEN_HERE = 'Open Here';
const OPEN_NEW = 'Open Its Folder in a New Window';
/* How long the status bar line stays. */
const STATUS_MS = 5000;

const quote = (title) => `"${title}"`;
module.exports = {
  OPEN_HERE,
  OPEN_NEW,
  STATUS_MS,
  openedIn: (project) => `Opened in ${project}`,
  noWindow: (title, project) => `${quote(title)} belongs to ${project}, which has no VS Code window open.`,
  notTaken: (title, project) => `${quote(title)} did not open in the VS Code window for ${project}.`,
  noProject: (title) => `${quote(title)} is not open in any VS Code window on this machine, and Agent Tower cannot identify its project.`,
  notOpenedHere: (title) => `${quote(title)} could not be opened in this window.`,
  /* `by` the supervisor's title, `where` the window's name when it is another window. */
  openedBehind: (title, by, where) => `${by ? `The supervisor ${quote(by)}` : 'A supervisor'} opened ${title ? quote(title) : 'a conversation'} in a background tab`
    + `${where ? ` in the VS Code window ${quote(where)}` : ''}.`,
  notShownThere: (title, where) => `${quote(title)} could not be shown${where ? ` in the VS Code window ${quote(where)}` : ''}; it may have closed.`,
};
