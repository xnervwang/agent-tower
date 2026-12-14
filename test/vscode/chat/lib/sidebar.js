// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat page in the side bar (chat/src/host/chat-sidebar.js), on the fake backend: a conversation started there runs
 * a turn, the session list's source says the sidebar shows it, opening it again brings the sidebar forward instead of
 * opening a tab, and closing it leaves the view's empty page. VS Code 1.106 and later show the view in the secondary side
 * bar ('agentTower.chat.sidebarSecondary'); earlier ones in its own activity bar container ('agentTower.chat.sidebar').
 */
const SCHEME = 'agenttowerchat-session:';
const VIEWS = ['agentTower.chat.sidebar', 'agentTower.chat.sidebarSecondary'];
const PARTS = { 'agentTower.chat.sidebar': '#workbench\\.parts\\.sidebar', 'agentTower.chat.sidebarSecondary': '#workbench\\.parts\\.auxiliarybar' };
const WORDS = 'Reply with only the word sidebar.';

/* t: { page, call, ext, check, shot, until, sleep, frameWith, chatUris } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, chatUris } = t;
  const state = () => ext('return api.test.sidebar();');
  const snapshot = (id) => ext('return api.test.snapshot(arg);', id);
  const where = await state();
  check(!!where && VIEWS.includes(where.viewId), 'the chat pages have a sidebar view', where);
  if (!where || !VIEWS.includes(where.viewId)) return;
  const part = PARTS[where.viewId];

  // S1. A conversation started in the sidebar, with no tab open beside it.
  await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversationInSidebar");').catch(() => {});
  const id = await until(async () => ((await state()) || {}).current || null, 20000);
  check(!!id, 'New Conversation in the Sidebar starts a conversation in the sidebar', await state());
  if (!id) return;
  check(!(await chatUris()).some((u) => u.startsWith(`${SCHEME}/${id}`)), 'and opens no chat tab for it', await chatUris());
  const f = await frameWith(page, '#input', 30000);
  check(!!f, "the sidebar shows the conversation's chat page");
  if (!f) return;
  await f.fill('#input', WORDS);
  await f.press('#input', 'Enter');
  const done = await until(() => f.evaluate(() => (document.body.dataset.status === 'idle' && document.body.innerText.includes('sidebar')) || null), 30000);
  check(!!done, 'a turn runs in the sidebar and its reply shows there');
  const shownIn = await ext('return api.test.source.shownIn(arg);', id);
  check(shownIn === 'sidebar', "the session list's source says the sidebar shows it", shownIn);
  await shot('sidebar-01-chat', { features: ['sidebar chat'], part,
    expect: 'The side bar holds the chat page of a conversation: its title bar names Agent Tower Chat with the conversation\'s title after it and has a plus and a close button; below are the user\'s message "Reply with only the word sidebar." and the reply "sidebar", and the message box with its model pill at the bottom. The page fits the side bar\'s width, with nothing cut off on the right.' });

  // S2. Opening it again brings the sidebar forward; no tab opens.
  await call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', id).catch(() => {});
  await sleep(800);
  check(!(await chatUris()).some((u) => u.startsWith(`${SCHEME}/${id}`)) && ((await state()) || {}).current === id,
    'opening the conversation again shows it in the sidebar, not in a second page', { tabs: await chatUris(), sidebar: await state() });

  // S3. Closed from the view's title bar: the conversation stops here and the view shows its empty page.
  await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
  check(!!await until(async () => (((await state()) || {}).current === '' && !(await snapshot(id))) || null, 10000),
    "Close the Sidebar's Conversation closes it in this window", { sidebar: await state(), snapshot: await snapshot(id) });
  const empty = await frameWith(page, '#start', 10000);
  check(!!empty, 'the sidebar shows its home page with a message box that starts a conversation');
  await shot('sidebar-02-empty', { features: ['sidebar chat'], part,
    expect: 'The side bar shows the chat view with no conversation, as Codex\'s sidebar home looks: at the top a dim "Chats" heading over up to three conversations, each a title with its time on the right, and a dim "View all (N)" link under them; at the bottom a rounded message box with the placeholder "Do anything" and a round send button with an up arrow in the theme\'s button colour. The title bar has a plus button and no close button.' });
}

module.exports = { run, VIEWS };
