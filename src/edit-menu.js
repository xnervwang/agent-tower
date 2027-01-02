// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Undo, Redo and Select All in the right-click menu of a box on Agent Tower's pages (chat/media/edit-keys.js). VS Code
 * draws the menu for the webview the box is in and runs the item's command in the extension, which knows no box: each
 * page tells its extension side as a box's menu opens (the message edit-keys.js MENU_MESSAGE), and the command goes
 * back to the webview that told it last (COMMAND_MESSAGE), where the page carries it out in that box. A webview's
 * extension side hands it to watch() once.
 */
const MENU_MESSAGE = 'agentTowerEditMenu';
const COMMAND_MESSAGE = 'agentTowerEditCommand';
/* The commands of the three items (package.json agentTower.editUndo and the others), by the name src/host.js registers
   them under, and what each asks the page to do. */
const COMMANDS = Object.freeze({ editUndo: 'undo', editRedo: 'redo', editSelectAll: 'selectAll' });

let last = null;

/* Notes a box's menu opening in `webview`. Returns a disposable. */
function watch(webview) {
  if (!webview || typeof webview.onDidReceiveMessage !== 'function') return { dispose() {} };
  const sub = webview.onDidReceiveMessage((m) => { if (m && m.type === MENU_MESSAGE) last = webview; });
  return { dispose() { if (last === webview) last = null; if (sub && typeof sub.dispose === 'function') sub.dispose(); } };
}

/* Runs command `name` (a key of COMMANDS) for the box whose menu opened last. Whether it went to a page. */
async function run(name) {
  const command = COMMANDS[name];
  const to = last;
  if (!command || !to) return false;
  try { return (await to.postMessage({ type: COMMAND_MESSAGE, command })) !== false; } catch (_) { return false; }
}

/* For the tests: forgets the webview noted last. */
function reset() { last = null; }

module.exports = { MENU_MESSAGE, COMMAND_MESSAGE, COMMANDS, watch, run, reset };
