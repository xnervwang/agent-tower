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
 * holds its own. Run last: it restarts the extension host.
 */
const { VIEWS } = require('./sidebar');
const PARTS = { [VIEWS[0]]: '#workbench\\.parts\\.sidebar', [VIEWS[1]]: '#workbench\\.parts\\.auxiliarybar' };
const TAB_WORDS = 'Words in a tab, kept across a restart.';
const SIDE_WORDS = 'Words in the sidebar, kept across a restart.';

/* What a page shows of the list of the user's messages, and whether it is the page marked before the restart. */
function look() {
  const o = document.getElementById('outline');
  const b = document.getElementById('navBtn');
  return { open: !!o && !o.hidden, button: !!b && !b.hidden, pressed: b ? b.getAttribute('aria-pressed') : null,
    box: (document.getElementById('input') || {}).value, conversation: document.body.dataset.conversation || '', marked: window.__keptMark === true };
}

/* t: { page, call, ext, check, shot, until, sleep, hostUp } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, hostUp } = t;
  const state = () => ext('return api.test.sidebar();').catch(() => null);
  /* The chat page of conversation `id`, whichever frame it is in. */
  const pageOf = async (id) => {
    for (const f of page.frames()) {
      try { if (await f.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x, id)) return f; } catch (_) { /* not ready */ }
    }
    return null;
  };
  const shown = (id, ms = 30000) => until(() => pageOf(id), ms);
  const answered = (f, word) => until(() => f.evaluate((w) => (document.body.dataset.status === 'idle' && [...document.querySelectorAll('#log .msg')].some((m) => m.innerText.includes(w))) || null, word).catch(() => null), 30000);
  const sendIn = async (f, word) => { await f.fill('#input', `Reply with only the word ${word}.`); await f.press('#input', 'Enter'); return answered(f, word); };
  const inSidebar = async (other) => {
    await call('return vscode.commands.executeCommand("agentTower.chat.newConversationInSidebar");').catch(() => {});
    return until(async () => { const s = (await state()) || {}; return s.current && s.current !== other ? s.current : null; }, 20000);
  };
  const where = await state();
  const part = PARTS[(where || {}).viewId] || null;
  await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});

  // K1. The list of the user's messages left open in the sidebar's conversation stays with it.
  const a = await inSidebar('');
  const fa = a ? await shown(a) : null;
  check(!!fa, 'a conversation starts in the sidebar', await state());
  if (!fa) return;
  check(!!(await sendIn(fa, 'alpha')), 'its turn runs');
  await fa.click('#navBtn');
  const openA = await until(async () => { const l = await fa.evaluate(look); return l.open ? l : null; }, 5000);
  check(!!openA, 'the list of your messages opens in it', openA);
  /* The next conversation comes by a command, so nothing is clicked in this page, which keeps its list open. */
  await sleep(800);
  const b = await inSidebar(a);
  const fb = b ? await shown(b) : null;
  check(!!fb, 'another conversation takes the sidebar', await state());
  if (!fb) return;
  check(!!(await sendIn(fb, 'beta')), 'its turn runs');
  await sleep(1000);
  const inB = await fb.evaluate(look);
  check(inB.button && !inB.open && inB.pressed === 'false', 'its list of your messages is not open: the one the conversation before left open stays with that one', inB);
  await shot('kept-01-sidebar-next', { features: ['sidebar state per conversation'], part,
    expect: 'The side bar shows a conversation with the user\'s message "Reply with only the word beta." and the reply "beta"; no list of the user\'s messages is open over the page.' });
  await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
  const home = await until(async () => { for (const f of page.frames()) { try { if (await f.evaluate(() => !!document.getElementById('homeInput'))) return f; } catch (_) { /* not ready */ } } return null; }, 15000);
  const row = home ? await until(async () => { const r = home.locator('.home-row', { hasText: 'alpha' }).first(); return (await r.count()) ? r : null; }, 15000) : null;
  check(!!row, 'the home page lists the first conversation', home ? await home.evaluate(() => document.body.innerText).catch(() => null) : null);
  if (!row) return;
  await row.click();
  const fa2 = await until(async () => (((await state()) || {}).current === a ? pageOf(a) : null), 20000);
  await sleep(1500);
  const backA = fa2 ? await fa2.evaluate(look) : null;
  check(!!backA && backA.open, 'back in the first conversation, its own list is open again', backA);
  await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});

  // K2. Words not sent in a tab and in the sidebar, then the extension host alone restarts.
  await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
  const tabPage = await until(async () => { for (const f of page.frames()) { try { const l = await f.evaluate(look); if (l.conversation && l.box !== undefined && l.conversation !== a && l.conversation !== b) return { f, id: l.conversation }; } catch (_) { /* not ready */ } } return null; }, 30000);
  check(!!tabPage, 'a new conversation opens in a tab');
  if (!tabPage) return;
  check(!!(await sendIn(tabPage.f, 'restart')), 'its turn runs');
  await tabPage.f.fill('#input', TAB_WORDS);
  const s = await inSidebar('');
  const fside = s ? await shown(s) : null;
  check(!!fside, 'and another in the sidebar beside it', await state());
  if (!fside) return;
  check(!!(await sendIn(fside, 'side')), 'its turn runs');
  await fside.fill('#input', SIDE_WORDS);
  /* Each page saves its draft a moment after the last key; the pages from before the restart are marked. */
  await sleep(1500);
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
  await call('await vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation"); return vscode.commands.executeCommand("workbench.action.closeAllEditors");').catch(() => {});
}

module.exports = { run, TAB_WORDS, SIDE_WORDS };
