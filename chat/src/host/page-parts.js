// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The parts of a chat page the user can turn off, each with a setting of the chat pages that is on by default:
 *
 *   timestamps              agentTower.chat.timestamps: the time before your messages and each row of a reply
 *   replyDuration           agentTower.chat.replyDuration: how long a turn took, in its figures
 *   turnFigures             agentTower.chat.turnFigures: the rest of a turn's figures, its context share, cost, model
 *                           and effort
 *   conversationNavigation  agentTower.chat.conversationNavigation: the rail on the right edge and the list of your
 *                           messages behind it
 *   userMessageEdge         agentTower.chat.userMessageEdge: the bar down the left edge of your messages and their fill
 *   infoButton              agentTower.chat.infoButton: the information button under the message box
 *   contextMeter            agentTower.chat.contextMeter: the context ring under the message box
 *   lowContextOutline       agentTower.chat.lowContextOutline: the ring's outline when the context runs low
 *
 * parts(vscode) gives them as { <part>: boolean }, which the chat page gets as 'show' { parts } (src/ui/chat-panel.js
 * postView): it leaves out what is off. The chimes are two more (chimes(vscode)): agentTower.chat.chime, the sounds,
 * and agentTower.chat.chimeButton, the note button that mutes them; the host decides both (chat/index.js sound).
 */
const brand = require('../brand');

const PARTS = Object.freeze(['timestamps', 'replyDuration', 'turnFigures', 'conversationNavigation', 'userMessageEdge', 'infoButton',
  'contextMeter', 'lowContextOutline']);
const CHIMES = Object.freeze(['chime', 'chimeButton']);

const on = (c, name) => c.get(name, true) !== false;

function parts(vscode) {
  const c = vscode.workspace.getConfiguration(brand.prefix);
  return Object.fromEntries(PARTS.map((p) => [p, on(c, p)]));
}

/* { sound, button }: whether the pages chime at all, and whether they show the button that mutes them. Without the
   chimes there is nothing for the button to mute, so it is not shown either. */
function chimes(vscode) {
  const c = vscode.workspace.getConfiguration(brand.prefix);
  const sound = on(c, 'chime');
  return { sound, button: sound && on(c, 'chimeButton') };
}

const affectsParts = (e) => PARTS.some((p) => e.affectsConfiguration(`${brand.prefix}.${p}`));
const affectsChimes = (e) => CHIMES.some((p) => e.affectsConfiguration(`${brand.prefix}.${p}`));

module.exports = { parts, chimes, affectsParts, affectsChimes, PARTS, CHIMES };
