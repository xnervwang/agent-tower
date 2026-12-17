// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A step that opens a conversation in the secondary side bar leaves the side bar as it found it, for the steps after
 * it in the window of test/vscode/chat/run.js, which share that window: with the side bar closed as the step begins,
 * New Conversation in Side Bar shows it, and closing the conversation alone leaves it shown, a column of about 300px
 * beside the editor area; lib/editor-room.js sideLeftAsFound() then closes it. A Claude Code page in a tab is then laid
 * out 742px wide beside an empty group (a screen pixel off where the window is zoomed out), which the editor area of
 * the run's window gives only without the side bar.
 * The layout and the tab are put back as they were.
 */
const common = require('./t3-replies-common');
const { sideLeftAsFound, sideShown, widthTo } = require('./editor-room');
const SP = require('./screen-px');

const WIDTH = 742;
/* How far the page may be from WIDTH: under a pixel, or a screen pixel where the window is zoomed out and the page is
   laid out to whole screen pixels (screen-px.js). */
const close = (w, px) => SP.near(w, WIDTH, px, 0.99);

/* t: { page, call, ext, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  /* The side bar closed as the step begins, as the steps that open a conversation in it now find it. */
  if (await sideShown(page)) {
    await call('await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); return true;').catch(() => {});
    await until(async () => !(await sideShown(page)) || null, 10000, 100);
  }
  check(!(await sideShown(page)), 'the secondary side bar is closed as the step begins', await sideShown(page));

  /* What those steps do: a conversation in the side bar, closed again at the end. */
  let left = null;
  await sideLeftAsFound(async () => {
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return vscode.commands.executeCommand("agentTower.chat.newConversationInSidebar");').catch(() => {});
    const shown = await until(async () => (await sideShown(page)) || null, 15000, 100);
    check(!!shown, 'New Conversation in Side Bar shows the secondary side bar', shown);
    await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    left = await sideShown(page);
    check(left, 'closing the conversation alone leaves the side bar shown, as it would be left to the steps after', left);
  })(t);
  check(!(await sideShown(page)), 'once the step is done the side bar is closed again, as the step found it', await sideShown(page));

  const c = await common.open(t, 'side-left-as-found');
  if (!c) return;
  try {
    const px = await SP.screenPx(page);
    const sized = await widthTo(t, () => (c.f && !c.f.isDetached() ? c.f : c.again(5000)), WIDTH, { hit: (w) => close(w, px) });
    await c.again(5000);
    check(close(sized.width, px), `a Claude Code page in a tab is then laid out ${WIDTH}px wide beside an empty group, the room the side bar would take free`, sized);
    await shot('claude-side-left-as-found-01-room', { features: ['claude-side-left-as-found'],
      expect: `The whole window: on the left of the editor area a Claude Code chat tab about ${WIDTH} pixels wide with its empty message box, on the right an empty editor group. At the window's right edge no secondary side bar: no chat page or "Agent Tower" view beside the editor area there. Not: a column at the right with a chat page or a home page in it, or the chat tab narrower than the empty group.` });
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
  }
}

module.exports = { run };
