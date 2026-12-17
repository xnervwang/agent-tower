// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat view in the side bar while New Conversation starts Claude Code and Claude Code has no sign-in, for
 * test/vscode/chat/run.js on the fake backend (step claude-sidebar-signin). With no conversation in it the view holds a
 * new Claude Code conversation waiting for its first message, with no tab of its own, and that conversation's page is
 * covered by the sign-in page as soon as it is up, as Claude Code's panel in the side bar is its sign-in page: the
 * "Claude Code" wordmark, "How do you want to sign in?", the three ways in and Cancel, the rest of the page out of
 * reach. Cancel shows that conversation's page, its message box in reach. The conversation's channel is the launcher
 * named claude of lib/t5-signin.js, so it runs on Linux and macOS only. New Conversation, the channels and the
 * view's conversation are put back as they were.
 * The secondary side bar is left shown or closed as the step found it (lib/editor-room.js).
 */
const path = require('path');
const s = require('./t5-signin');
const { VIEWS } = require('./sidebar');
const { sideLeftAsFound } = require('./editor-room');

const SCHEME = 'agenttowerchat-session:';
const PARTS = { 'agentTower.chat.sidebar': '#workbench\\.parts\\.sidebar', 'agentTower.chat.sidebarSecondary': '#workbench\\.parts\\.auxiliarybar' };

/* t: { page, call, ext, check, shot, until, sleep, folder, root, chatUris } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, root, chatUris } = t;
  if (process.platform === 'win32') {
    console.log('  note  claude-sidebar-signin runs on Linux and macOS: its channel needs a program named claude, which on Windows would be a .cmd launcher');
    return;
  }
  const k = s.kit(t);
  const state = () => ext('return api.test.sidebar();');
  const where = await state();
  if (!check(!!where && VIEWS.includes(where.viewId), 'the chat pages have a sidebar view', where)) return;
  const part = PARTS[where.viewId];
  const was = await k.channelsNow();
  const engineWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.engine").globalValue;');
  const program = s.launcher(path.join(root, 'claude-sidebar-bin'), path.join(root, 'claude-sidebar-auth.log'));
  /* The page of conversation `id` whose webview lies over the view's part of the window. */
  const inView = (id, ms) => until(async () => {
    const area = await page.locator(part).first().boundingBox().catch(() => null);
    if (!area) return null;
    for (const fr of page.frames()) {
      try {
        if (!(await fr.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x, id))) continue;
        let top = fr;
        while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
        const el = top.parentFrame() ? await top.frameElement() : null;
        const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
        if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width && b.y + b.height / 2 >= area.y && b.y + b.height / 2 <= area.y + area.height) return fr;
      } catch (_) { /* not ready, or gone */ }
    }
    return null;
  }, ms);
  try {
    await k.setting('agentTower.chat.claude.channels', [{ name: s.CHANNEL, program, args: [], env: { ...s.NO_SIGN_IN, CLAUDE_STAND_IN_LOG: path.join(root, 'claude-sidebar-stand-in.jsonl') } }]);
    if (!await k.trust()) return;
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
    if ((await state() || {}).current) await k.exec('agentTower.chat.closeSidebarConversation').catch(() => {});

    // CB1. New Conversation starts Claude Code: the empty view holds a new conversation, covered by the sign-in page.
    await k.setting('agentTower.chat.engine', 'claude');
    await k.exec('agentTower.chat.openSidebar').catch(() => {});
    const standby = await until(async () => ((await state()) || {}).standby || null, 20000);
    if (!check(!!standby, 'with Claude Code for new conversations, the empty view holds a new conversation', await state())) return;
    check(!(await chatUris()).some((u) => u.startsWith(`${SCHEME}/${standby}`)), 'and no tab opens for it', await chatUris());
    const f = await inView(standby, 30000);
    if (!check(!!f, "its chat page shows in the view")) return;
    const read = () => f.evaluate(s.readSignIn);
    const shown = await until(async () => { const r = await read(); return r.shown && r.ways.length ? r : null; }, 30000);
    const r = shown || await read();
    check(!!shown && r.agent === 'Claude Code' && r.title === 'Claude Code' && r.question === 'How do you want to sign in?' && JSON.stringify(r.ways) === JSON.stringify(s.WAYS)
      && JSON.stringify(r.buttons) === JSON.stringify(['Cancel']) && !r.error.length,
    'with no sign-in found, the page in the view is the sign-in page: the wordmark, "How do you want to sign in?", the three ways in and Cancel', r);
    check(r.inert > 0 && r.inert === r.others, 'the conversation\'s page under it is out of reach', r);
    const wm = r.wordmark, high = wm ? Math.min(1.5 * wm.fs, 0.11 * wm.vw) : 0;
    check(!!wm && Math.abs(wm.h - high) <= 0.5 && Math.abs(wm.w - high * 172 / 24) <= 0.5 && Math.abs(wm.under - 14) <= 0.5 && wm.ink === wm.strong,
      `in the view too its heading is Claude Code's official wordmark, ${Math.round(high * 100) / 100}px high, with 14px under it, as in the Claude Code panel`, wm);
    await k.still(f);
    await shot('claude-sidebar-signin-01', { features: ['claude-sidebar-signin'], part,
      expect: 'The side bar holds the chat view, whose whole page is the sign-in page, narrower than in a tab: the Claude Code panel\'s welcome art (a pixel-art night scene: an orange figure standing on a dotted ground line, grey clouds, a white crescent moon and small stars), under it the heading, Claude Code\'s official wordmark (its orange starburst and "Claude Code" in its own serif lettering), "How do you want to sign in?", the filled card "Claude.ai subscription" with "Individual, Team, or Enterprise", the bordered box with "Anthropic Console" (its line wrapping in the narrow view) and "Bedrock, Foundry, or Vertex" with "Setup guide" and an arrow-out-of-a-box icon, and the outlined "Cancel" button. No "Chats" heading, no "Do anything" box and no message box. The view\'s title bar, "Agent Tower Chat", has the history (a clock) and plus buttons, and after a divider the side bar\'s own maximize and × buttons; no button that closes a conversation.' });

    // CB2. Cancel shows the waiting conversation's page, its message box in reach.
    await f.locator('#clSignIn .signin-button', { hasText: 'Cancel' }).first().click();
    const gone = await until(async () => { const x = await read(); return !x.shown ? x : null; }, 10000);
    const placeholder = await f.evaluate(() => (document.getElementById('input') || {}).placeholder || '');
    check(!!gone && gone.inert === 0 && gone.inInput && placeholder === 'Ask Claude', 'Cancel shows the new conversation\'s page in the view, its message box "Ask Claude" in reach and with the keyboard', { gone, placeholder });
  } finally {
    await k.setting('agentTower.chat.engine', engineWas).catch(() => {});
    await k.setting('agentTower.chat.claude.channels', was).catch(() => {});
    await until(async () => (!((await state()) || {}).standby) || null, 15000).catch(() => null);
    await sleep(500);
  }
}

module.exports = { run: sideLeftAsFound(run) };
