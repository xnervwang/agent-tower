// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the chat pages keep for each conversation, for test/vscode/chat/run.js on the fake backend. First the sidebar,
 * which shows one conversation at a time in one view with one saved state (chat/media/view-state.js): the list of the
 * user's messages left open in one conversation does not open in the next one the sidebar shows, and is open again when
 * the sidebar comes back to the first. Then words not sent in a tab and in the sidebar while the extension host alone
 * starts again (Developer: Restart Extension Host): VS Code keeps the tab's page, which the new host cannot answer, so
 * the chat opens the tab again (chat/src/host/orphan-tabs.js), and the new page's box holds those words, from what the
 * window recorded (chat/src/host/kept-drafts.js); the sidebar's page, which VS Code builds again with its saved state,
 * holds its own. It restarts the extension host, so only steps that open the pages they look at come after it.
 * The secondary side bar is left shown or closed as the step found it (lib/editor-room.js).
 */
const { VIEWS } = require('./sidebar');
const { sideLeftAsFound } = require('./editor-room');
const PARTS = { [VIEWS[0]]: '#workbench\\.parts\\.sidebar', [VIEWS[1]]: '#workbench\\.parts\\.auxiliarybar' };
const TAB_WORDS = 'Words in a tab, kept across a restart.';
const SIDE_WORDS = 'Words in the sidebar, kept across a restart.';

/*
 * What a page shows of the list of the user's messages, and whether it is the page marked before the restart. The
 * page's HTML has the box and the conversation's id before its scripts have run, and a key pressed in the box then
 * does nothing; `status` is set once they have run and the host has answered the page's 'ready' with the conversation
 * (media/chat.js applyHead). `saved` is whether the page's saved state has its list open (media/view-state.js), read
 * only from a page whose scripts have run, which take the VS Code API object first.
 */
function look() {
  const o = document.getElementById('outline');
  const b = document.getElementById('navBtn');
  const conversation = document.body.dataset.conversation || '';
  const status = document.body.dataset.status || '';
  const own = status && window.ViewState && typeof window.ChatVsCodeApi === 'function'
    ? window.ViewState.own(window.ChatVsCodeApi().getState(), conversation, document.body.dataset.agent || 'OpenCode') : {};
  return { open: !!o && !o.hidden, button: !!b && !b.hidden, pressed: b ? b.getAttribute('aria-pressed') : null,
    box: (document.getElementById('input') || {}).value, conversation, status, saved: own.outline === true,
    users: document.querySelectorAll('#log .msg.user').length, replies: document.querySelectorAll('#log .msg.reply').length,
    marked: window.__keptMark === true };
}

/* Clicks button `sel` of the rail in page frame `f` as the user does. On a narrow page, as the sidebar mostly is, the
   rail is drawn and takes clicks only while the pointer is over its place (media/rail-peek.js, claude-row-look.css), so
   the pointer goes there first and the click waits until the rail is drawn. */
async function railClick(page, f, sel, until) {
  const box = await f.locator(sel).first().boundingBox().catch(() => null);
  if (box) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await until(() => f.evaluate(() => {
    const r = document.getElementById('rail');
    return !!r && parseFloat(getComputedStyle(r).opacity) > 0.99 && getComputedStyle(r).pointerEvents !== 'none';
  }).catch(() => false), 5000, 50);
  await f.click(sel);
}

/* t: { page, call, ext, check, shot, until, hostUp } */
async function run(t) {
  const { page, call, ext, check, shot, until, hostUp } = t;
  const state = () => ext('return api.test.sidebar();').catch(() => null);
  /* The chat page of conversation `id`, whichever frame it is in, once its scripts have run (look). */
  const pageOf = async (id) => {
    for (const f of page.frames()) {
      try { if (await f.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x && !!document.body.dataset.status, id)) return f; } catch (_) { /* not ready */ }
    }
    return null;
  };
  const shown = (id, ms = 30000) => until(() => pageOf(id), ms);
  /* The fake backend answers "Reply with only the word <word>." with the word alone. The user's own message holds the
     word too, so only a reply counts: the turn has run once a reply with the word is there and the page is idle. */
  const answered = (f, word) => until(() => f.evaluate((w) => (document.body.dataset.status === 'idle' && [...document.querySelectorAll('#log .msg.reply')].some((m) => m.innerText.includes(w))) || null, word).catch(() => null), 30000);
  const sendIn = async (f, word) => {
    await f.fill('#input', `Reply with only the word ${word}.`);
    await f.press('#input', 'Enter');
    const ran = await answered(f, word);
    check(!!ran, 'its turn runs', ran || await f.evaluate(look).catch(() => null));
    return !!ran;
  };
  /* What the page shows once it has drawn its rows: the button comes with the first one, in the same pass that opens
     the list or leaves it closed as the page's saved state has it (media/chat.js renderSide). */
  const drawn = (f) => until(async () => { const l = await f.evaluate(look); return l.button ? l : null; }, 10000);
  const inSidebar = async (other) => {
    await call('return vscode.commands.executeCommand("agentTower.chat.newConversationInSidebar");').catch(() => {});
    return until(async () => { const s = (await state()) || {}; return s.current && s.current !== other ? s.current : null; }, 20000);
  };
  /* The conversations of the window's chat tabs. */
  const chatTabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs)
    .filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.scheme === "agenttowerchat-session").map((x) => x.input.uri.path.split("/")[1]);`).catch(() => null);
  const where = await state();
  const part = PARTS[(where || {}).viewId] || null;
  /* The step before may have just reloaded the window: a moment after it starts, Agent Tower opens again the chat tabs
     VS Code did not restore, which would undo the closing below and leave other conversations' pages beside the ones
     this step opens. The step begins once that is done. */
  const settled = await ext('return api.test.startTabs ? api.test.startTabs() : true;', undefined, 60000).catch(() => null);
  check(settled === true, "the window's chat tabs are done with what Agent Tower does to them at the start", settled);
  await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});

  // K1. The list of the user's messages left open in the sidebar's conversation stays with it.
  const a = await inSidebar('');
  const fa = a ? await shown(a) : null;
  check(!!fa, 'a conversation starts in the sidebar', await state());
  if (!fa) return;
  await sendIn(fa, 'alpha');
  await railClick(page, fa, '#navBtn', until);
  /* The page saves its list open as it opens it (media/chat.js keep). The next conversation comes by a command, so
     nothing is clicked in this page, which keeps its list open. */
  const openA = await until(async () => { const l = await fa.evaluate(look); return l.open && l.saved ? l : null; }, 5000);
  check(!!openA, 'the list of your messages opens in it', openA || await fa.evaluate(look).catch(() => null));
  const b = await inSidebar(a);
  const fb = b ? await shown(b) : null;
  check(!!fb, 'another conversation takes the sidebar', await state());
  if (!fb) return;
  await sendIn(fb, 'beta');
  const inB = await drawn(fb);
  check(!!inB && !inB.open && inB.pressed === 'false', 'its list of your messages is not open: the one the conversation before left open stays with that one', inB || await fb.evaluate(look).catch(() => null));
  await shot('kept-01-sidebar-next', { features: ['sidebar state per conversation'], part,
    expect: 'The side bar shows a conversation with the user\'s message "Reply with only the word beta." and the reply "beta"; no list of the user\'s messages is open over the page.' });
  await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
  const home = await until(async () => { for (const f of page.frames()) { try { if (await f.evaluate(() => !!document.getElementById('homeInput'))) return f; } catch (_) { /* not ready */ } } return null; }, 15000);
  const row = home ? await until(async () => { const r = home.locator('.home-row', { hasText: 'alpha' }).first(); return (await r.count()) ? r : null; }, 15000) : null;
  check(!!row, 'the home page lists the first conversation', home ? await home.evaluate(() => document.body.innerText).catch(() => null) : null);
  if (!row) return;
  await row.click();
  const fa2 = await until(async () => (((await state()) || {}).current === a ? pageOf(a) : null), 20000);
  const backA = fa2 ? await drawn(fa2) : null;
  check(!!backA && backA.open, 'back in the first conversation, its own list is open again', backA || (fa2 ? await fa2.evaluate(look).catch(() => null) : null));
  await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});

  // K2. Words not sent in a tab and in the sidebar, then the extension host alone restarts.
  /* The tab is the one the command adds, by its conversation: a page of another conversation may still be open. */
  const tabsBefore = (await chatTabs()) || [];
  await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
  const tabId = await until(async () => ((await chatTabs()) || []).find((x) => x && !tabsBefore.includes(x)) || null, 30000);
  const tabFrame = tabId ? await shown(tabId) : null;
  const tabPage = tabFrame ? { f: tabFrame, id: tabId } : null;
  check(!!tabPage, 'a new conversation opens in a tab', { tabId, tabsBefore });
  if (!tabPage) return;
  await sendIn(tabPage.f, 'restart');
  await tabPage.f.fill('#input', TAB_WORDS);
  const s = await inSidebar('');
  const fside = s ? await shown(s) : null;
  check(!!fside, 'and another in the sidebar beside it', await state());
  if (!fside) return;
  await sendIn(fside, 'side');
  await fside.fill('#input', SIDE_WORDS);
  /* Each page saves its draft 300 ms after the last key and tells its panel, which puts it in the window's record of
     drafts in the extension's global state (chat/src/host/kept-drafts.js); the pages after the restart take theirs
     from there. The extension host hands a change of its global state to the window at once, ahead of the restart
     asked for below. The pages from before the restart are marked. */
  const kept = await until(async () => {
    const d = await ext('return [api.test.keptDraft(arg[0]), api.test.keptDraft(arg[1])];', [tabPage.id, s]).catch(() => null);
    return d && d[0] === TAB_WORDS && d[1] === SIDE_WORDS ? d : null;
  }, 10000);
  check(!!kept, "before the restart the window's record of drafts holds the words in the tab and in the sidebar",
    kept || await ext('return [api.test.keptDraft(arg[0]), api.test.keptDraft(arg[1])];', [tabPage.id, s]).catch(() => null));
  for (const f of [tabPage.f, fside]) await f.evaluate(() => { window.__keptMark = true; }).catch(() => {});
  const t0 = Date.now();
  await call('setTimeout(() => vscode.commands.executeCommand("workbench.action.restartExtensionHost"), 200); return true;').catch(() => {});
  let up = true;
  try { await hostUp(t0); } catch (e) { up = String((e && e.message) || e); }
  check(up === true, 'the extension host starts again, the window staying', up);
  await until(() => ext('return !!(api && api.test);').catch(() => null), 60000);
  const after = async (id) => { const f = await pageOf(id); const l = f ? await f.evaluate(look).catch(() => null) : null; return l && !l.marked ? l : null; };
  const tabAfter = await until(async () => { const l = await after(tabPage.id); return l && l.box ? l : null; }, 40000);
  check(!!tabAfter && tabAfter.box === TAB_WORDS, "the tab is opened again with a new page, and its box still holds the words not sent", tabAfter || await after(tabPage.id));
  const sideAfter = await until(async () => { const l = await after(s); return l && l.box ? l : null; }, 20000);
  check(!!sideAfter && sideAfter.box === SIDE_WORDS, "the sidebar's new page holds its own words", sideAfter || await after(s));
  await shot('kept-02-after-restart', { features: ['draft across an extension host restart'],
    expect: `The editor has a chat tab whose message box holds "${TAB_WORDS}" under the reply "restart", and the side bar a chat page whose box holds "${SIDE_WORDS}" under the reply "side".` });
}

/* The step, its conversations closed afterwards whatever happened in it: a conversation it leaves in the sidebar would be
   what the sidebar shows in the steps after it. */
async function runClosing(t) {
  try { await run(t); } finally {
    await t.call('await vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation"); return vscode.commands.executeCommand("workbench.action.closeAllEditors");').catch(() => {});
  }
}

module.exports = { run: sideLeftAsFound(runClosing), railClick, TAB_WORDS, SIDE_WORDS };
