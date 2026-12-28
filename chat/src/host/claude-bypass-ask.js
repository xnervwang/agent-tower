// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The warning a Claude Code conversation shows before it goes into Bypass permissions: picked in its mode menu while it
 * has not been in the mode (src/ui/chat-panel.js confirmOption), and the answers of "Switch to bypass permissions?" that
 * switch back to it (claude-extras.js). VS Code's own modal warning, with Enter and the Cancel VS Code adds; closing it
 * is Cancel.
 *
 *   BYPASS_ASK          { title, detail, enter }: its words
 *   askBypass(vscode)   resolves to whether Enter was chosen; false where the window cannot show the warning
 *
 * The conversation switches only with the confirmation this gives (src/engines/claude/conversation.js setOption).
 */
const BYPASS_ASK = Object.freeze({
  title: 'Enter Bypass permissions?',
  detail: 'This conversation will run every command without asking, including editing or deleting files, running scripts, and accessing the internet. '
    + 'It will also carry out requests from other conversations without asking. You can switch back at any time from the same menu. '
    + 'Enter switches to Bypass permissions; Cancel keeps the current mode.',
  enter: 'Enter',
});

function askBypass(vscode) {
  const w = vscode && vscode.window;
  if (!w || typeof w.showWarningMessage !== 'function') return Promise.resolve(false);
  return Promise.resolve().then(() => w.showWarningMessage(BYPASS_ASK.title, { modal: true, detail: BYPASS_ASK.detail }, BYPASS_ASK.enter))
    .then((pick) => pick === BYPASS_ASK.enter, () => false);
}

module.exports = { BYPASS_ASK, askBypass };
