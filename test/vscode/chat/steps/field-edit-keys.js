// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/* The editing keys and the right-click menu of the boxes on Agent Tower's pages other than the message box, pressed
   with each system's own shortcuts and read back with the clipboard: a conversation's name edited in the Conversations
   list and the list's search box, in a side bar webview, and the title and the Find bar of the conversation's tab, with
   that tab in front (lib/field-edit-keys.js). */
module.exports = {
  order: 4525,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep }) => require('../lib/field-edit-keys').run({ page, call, ext, check, shot, until, sleep }),
};
