// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat page in the side bar (chat/src/host/chat-sidebar.js), on the fake backend: a conversation started there runs
 * a turn, the session list's source says the sidebar shows it, opening it again brings the sidebar forward instead of
 * opening a tab, and closing it leaves the view's empty page; a draft stays with its conversation when the sidebar goes
 * to another one and comes back to it from the home page; while New Conversation starts Claude Code, the empty view is a
 * new Claude Code conversation's page with no Close button, which neither Agent Tower's list of every conversation nor
 * the session list has while it has no message, though both list a new one opened in a tab. A reply that lands while
 * the view shows its conversation is read, also with a text editor as the tab in front, and one that lands while the
 * view is hidden is unread until the view shows it again; the view's history button is Session History, and Hide
 * Session History while its list is open, as Claude Code's. VS Code 1.106 and later show the view in the secondary side
 * bar ('agentTower.chat.sidebarSecondary'); earlier ones in its own activity bar container ('agentTower.chat.sidebar').
 * The secondary side bar is left shown or closed as the step found it (lib/editor-room.js), and Claude Code's channel
 * is the stand-in claude program while the step runs (lib/claude-program.js).
 */
const sessionList = require('./session-list');
const { settle } = require('./trust-ahead');
const { sideLeftAsFound } = require('./editor-room');
const { withClaudeProgram } = require('./claude-program');

const SCHEME = 'agenttowerchat-session:';
const VIEWS = ['agentTower.chat.sidebar', 'agentTower.chat.sidebarSecondary'];
const PARTS = { 'agentTower.chat.sidebar': '#workbench\\.parts\\.sidebar', 'agentTower.chat.sidebarSecondary': '#workbench\\.parts\\.auxiliarybar' };
const WORDS = 'Reply with only the word sidebar.';

/* t: { page, call, ext, check, shot, until, sleep, chatUris } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, chatUris, folder } = t;
  const state = () => ext('return api.test.sidebar();');
  const snapshot = (id) => ext('return api.test.snapshot(arg);', id);
  const where = await state();
  check(!!where && VIEWS.includes(where.viewId), 'the chat pages have a sidebar view', where);
  if (!where || !VIEWS.includes(where.viewId)) return;
  const part = PARTS[where.viewId];
  /* The frame of the view's own page that has `selector`, other than `not`: the one whose webview lies over the view's
     part of the window. Chat tabs in the editor area have pages with the same elements, among them the tabs Agent
     Tower opens again a moment after the window opens when VS Code did not restore them (src/host/tab-record.js). */
  const inView = (selector, ms, not = null) => until(async () => {
    const area = await page.locator(part).first().boundingBox().catch(() => null);
    if (!area) return null;
    for (const fr of page.frames()) {
      try {
        if (fr === not || !(await fr.$(selector))) continue;
        let top = fr;
        while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
        const el = top.parentFrame() ? await top.frameElement() : null;
        const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
        if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width
          && b.y + b.height / 2 >= area.y && b.y + b.height / 2 <= area.y + area.height) return fr;
      } catch (_) { /* detached */ }
    }
    return null;
  }, ms);

  // S1. A conversation started in the sidebar, with no tab open beside it. The step before may have just reloaded the
  // window: a moment after it starts, Agent Tower opens again the chat tabs VS Code did not restore, which would undo
  // the closing below and move the focus while the step types. The step begins once that is done.
  const settled = await ext('return api.test.startTabs ? api.test.startTabs() : true;', undefined, 60000).catch(() => null);
  check(settled === true, "the window's chat tabs are done with what Agent Tower does to them at the start", settled);
  await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversationInSidebar");').catch(() => {});
  const id = await until(async () => ((await state()) || {}).current || null, 20000);
  check(!!id, 'New Conversation in the Sidebar starts a conversation in the sidebar', await state());
  if (!id) return;
  check(!(await chatUris()).some((u) => u.startsWith(`${SCHEME}/${id}`)), 'and opens no chat tab for it', await chatUris());
  const f = await inView('#input', 30000);
  check(!!f, "the sidebar shows the conversation's chat page");
  if (!f) return;
  await f.fill('#input', WORDS);
  await f.press('#input', 'Enter');
  const done = await until(() => f.evaluate(() => (document.body.dataset.status === 'idle' && document.body.innerText.includes('sidebar')) || null), 30000);
  check(!!done, 'a turn runs in the sidebar and its reply shows there');
  const shownIn = await ext('return api.test.source.shownIn(arg);', id);
  check(shownIn === 'sidebar', "the session list's source says the sidebar shows it", shownIn);
  await shot('sidebar-01-chat', { features: ['sidebar chat'], part,
    expect: 'The side bar holds the chat page of a conversation: its title bar names Agent Tower Chat and shows the view\'s history and + buttons, or puts them under its … menu where they do not fit, and no close button of the view\'s; the conversation\'s title, which the view\'s description holds, may be left out where VS Code draws the view as a tab, as here; below are the user\'s message "Reply with only the word sidebar." and the reply "sidebar", and the message box with its model pill at the bottom. The page fits the side bar\'s width, with nothing cut off on the right.' });

  // S1b. Once the conversation has a title the sidebar's page draws the panel's header there, the title and Bookmarks
  // (claude-side-head.js): its Bookmarks opens the Bookmarks panel, which lists a reply bookmarked there.
  const headed = await until(() => f.evaluate(() => {
    const h = document.getElementById('pageHead');
    return !!h && h.hasAttribute('data-side-bar') && getComputedStyle(h).display !== 'none' && getComputedStyle(h).visibility === 'visible' && !!document.getElementById('headMarks') ? h.textContent : null;
  }), 20000);
  check(!!headed, "once the conversation has a title the sidebar's page draws its header, with Bookmarks", headed);
  const mark = () => f.evaluate(() => {
    const b = [...document.querySelectorAll('#log .reply-mark')].pop();
    if (!b) return null;
    const tip = b.title;
    b.click();
    return tip;
  });
  const tip = await mark();
  await f.click('#headMarks').catch(() => {});
  const listed = await until(() => f.evaluate(() => {
    const p = document.getElementById('marksPanel');
    return p && !p.hidden && p.getClientRects().length && p.textContent.includes('sidebar') ? p.textContent : null;
  }), 5000);
  check(tip === 'Bookmark response' && !!listed,
    "in the sidebar a reply's Bookmark is named Bookmark response, as in the Claude Code panel, and the header's Bookmarks opens the panel with the bookmarked reply", { tip, listed });
  await shot('sidebar-01b-bookmark-listed', { features: ['sidebar chat'], part,
    expect: 'The same chat page in the side bar with the Bookmarks panel open from the bookmark at the top right of the page, under the conversation\'s title: the panel lists one bookmarked reply, "sidebar". The bookmark at the top right is filled in. Not: a list of your messages with a "Filter your messages" box.' });
  await f.click('#headMarks').catch(() => {});
  if (tip !== null) await mark();

  // S1c. With a text editor as the tab in front, a reply that lands while the view shows its conversation is read, as one
  // in the tab in front is; one that lands while the view is hidden is unread until the view has shown it again. Only
  // where the view is in the secondary side bar, beside the session list in the primary one.
  if (where.viewId === 'agentTower.chat.sidebarSecondary') {
    const sl = sessionList.create({ page, call, until, sleep });
    check(!!await sl.show(), "Agent Tower's session list opens beside the view");
    const unread = () => (sl.sl ? sl.row(id).evaluate((r) => !!r.querySelector('.sl-unread')).catch(() => null) : null);
    const file = await call('const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const d = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(e.extensionUri, "package.json")); await vscode.window.showTextDocument(d, { preview: false }); return d.uri.toString();').catch(() => null);
    const textInFront = () => call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return !!t && t.input instanceof vscode.TabInputText && t.input.uri.toString() === arg;', file).catch(() => false);
    check(!!file && await textInFront(), 'a text editor is the tab in front', file);
    const replies = () => f.evaluate(() => (document.body.dataset.status === 'idle' ? document.querySelectorAll('#log .msg.reply').length : -1)).catch(() => -1);
    const had = await replies();
    await f.fill('#input', 'Reply with only the word beside.');
    await f.press('#input', 'Enter');
    check(!!await until(async () => ((await replies()) > had) || null, 30000), 'a turn runs in the view while the text editor is in front', { had, now: await replies() });
    await sleep(2500);
    check((await unread()) === false && await textInFront(), "its reply is read: the session list's row has no bell, the text editor still in front", { unread: await unread(), front: await textInFront() });
    await sl.away();
    await shot('sidebar-01b-read-beside-a-tab', { features: ['sidebar chat', 'unread envelope'],
      expect: 'The primary side bar shows Agent Tower\'s session list, the editor area the extension\'s package.json, and the secondary side bar the chat view of the conversation "Reply with only the word sidebar.", ending with the message "Reply with only the word beside." and its reply, in which the fake model reads out the package.json that went with the message as the open file. The list\'s row of that conversation, with the solid blue stripe of one open here, has no bell. Rows from earlier steps may be listed too. No error notice.' });
    const before = ((await snapshot(id)) || {}).lastReplyAt || 0;
    await call('await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); return true;').catch(() => {});
    await sleep(500);
    await ext('return api.test.send(arg[0], arg[1]);', [id, 'Reply with only the word hidden.']);
    const replied = await until(async () => { const sn = await snapshot(id); return sn && sn.activity === 'stopped' && sn.lastReplyAt > before ? sn : null; }, 30000);
    check(!!replied, 'a turn runs while the view is hidden', await snapshot(id));
    check(!!await until(async () => ((await unread()) === true ? true : null), 15000), 'and its reply is unread: the row has the bell', await unread());
    await sl.away();
    await shot('sidebar-01c-unread-while-hidden', { features: ['sidebar chat', 'unread envelope'],
      expect: 'The primary side bar shows Agent Tower\'s session list and the editor area the extension\'s package.json; there is no secondary side bar. The list\'s row of the conversation "Reply with only the word sidebar.", with the solid blue stripe, ends with a bell. No error notice.' });
    await call(`await vscode.commands.executeCommand("${where.viewId}.focus"); return true;`).catch(() => {});
    check(!!await until(async () => ((await unread()) === false ? true : null), 15000), 'once the view shows it again for a moment, the reply is read', await unread());
    await call('const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputText && t.input.uri.toString() === arg); await vscode.window.tabGroups.close(tabs); return true;', file).catch(() => {});
  }

  // S2. Opening it again brings the sidebar forward; no tab opens.
  await call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', id).catch(() => {});
  await sleep(800);
  check(!(await chatUris()).some((u) => u.startsWith(`${SCHEME}/${id}`)) && ((await state()) || {}).current === id,
    'opening the conversation again shows it in the sidebar, not in a second page', { tabs: await chatUris(), sidebar: await state() });

  // S3. Closed from the view's title bar: the conversation stops here and the view shows its empty page.
  await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
  check(!!await until(async () => (((await state()) || {}).current === '' && !(await snapshot(id))) || null, 10000),
    "Close the Sidebar's Conversation closes it in this window", { sidebar: await state(), snapshot: await snapshot(id) });
  const empty = await inView('#start', 10000);
  check(!!empty, 'the sidebar shows its home page with a message box that starts a conversation');
  await shot('sidebar-02-empty', { features: ['sidebar chat'], part,
    expect: 'The side bar shows the chat view with no conversation, as Codex\'s sidebar home looks: at the top a dim "Chats" heading over up to three conversations, each a title with its time on the right, and a dim "View all (N)" link under them; at the bottom a rounded message box with the placeholder "Do anything" and a round send button with an up arrow in the theme\'s button colour. The title bar has a plus button and no close button.' });

  // S3b. The view's history button, as Claude Code's: Session History, and Hide Session History while its list is open.
  // With a conversation in the view its title bar has three buttons, and a narrow side bar keeps only the last of them
  // out of its … menu; the empty view has two, both shown.
  const button = (label) => page.locator(`${part} .title-actions .action-label[aria-label="${label}"]`);
  const listOpen = () => (empty ? empty.evaluate(() => { const b = document.querySelector('.hl-root'); return !!b && !b.hidden; }).catch(() => null) : null);
  /* VS Code redraws the title bar from the context the extension sets as the conversation closes, apart from the page. */
  await until(async () => ((await button('Session History').count()) === 1 && (await button('Hide Session History').count()) === 0) || null, 10000);
  check((await button('Session History').count()) === 1 && (await button('Hide Session History').count()) === 0,
    "the view's title bar has Session History", { show: await button('Session History').count(), hide: await button('Hide Session History').count() });
  if (await button('Session History').count()) {
    await button('Session History').click();
    const opened = await until(async () => ((await listOpen()) && (await button('Hide Session History').count()) === 1 && (await button('Session History').count()) === 0) || null, 10000);
    check(!!opened, 'a click opens the list at the top of the view, and the button is Hide Session History then', { open: await listOpen(), hide: await button('Hide Session History').count() });
    await button('Hide Session History').hover();
    await sleep(1500);
    await shot('sidebar-02b-history-open', { features: ['sidebar chat', 'history list'], part,
      expect: 'The secondary side bar shows the chat view with no conversation, and over its top the history list: a search field reading "Search sessions…", a line with "0 in progress" at the right and no heading, and the rows of the conversations, "Reply with only the word sidebar." among them. In the title bar the pointer is on the history button (a clock with an arrow), whose hover reads "Hide Session History".' });
    await button('Hide Session History').click();
    const closed = await until(async () => ((await listOpen()) === false && (await button('Session History').count()) === 1) || null, 10000);
    check(!!closed, 'Hide Session History closes the list, and the button is Session History again', { open: await listOpen(), show: await button('Session History').count() });
    await page.mouse.move(5, 5);
  }
  /* The same from the Command Palette's commands. */
  await call('return vscode.commands.executeCommand("agentTower.chat.showHistory");').catch(() => {});
  check(!!await until(async () => ((await listOpen()) && (await button('Hide Session History').count()) === 1) || null, 10000),
    'Session History run as a command opens the list, with Hide Session History in the title bar', { open: await listOpen(), hide: await button('Hide Session History').count() });
  await call('return vscode.commands.executeCommand("agentTower.chat.hideHistory");').catch(() => {});
  check(!!await until(async () => ((await listOpen()) === false && (await button('Session History').count()) === 1) || null, 10000),
    'and Hide Session History run as a command closes it', { open: await listOpen(), show: await button('Session History').count() });

  // S4. A draft stays with its conversation: the sidebar goes to another one, whose box is empty, and comes back to it
  // from the home page with the draft in its own box.
  const box = (fr) => fr.evaluate(() => (document.getElementById('input') || {}).value);
  await call('return vscode.commands.executeCommand("agentTower.chat.newConversationInSidebar");').catch(() => {});
  const first = await until(async () => { const s = (await state()) || {}; return s.current && s.current !== id ? s.current : null; }, 20000);
  const fa = first ? await inView('#input', 30000) : null;
  check(!!fa, 'another conversation starts in the sidebar', await state());
  if (!fa) return;
  await fa.fill('#input', 'Reply with only the word first.');
  await fa.press('#input', 'Enter');
  check(!!await until(() => fa.evaluate(() => (document.body.dataset.status === 'idle' && document.body.innerText.includes('first')) || null), 30000), 'its turn runs, so the home page lists it');
  await fa.fill('#input', 'kept for the first');
  /* The page saves its draft a moment after the last key. */
  await sleep(1000);
  await call('return vscode.commands.executeCommand("agentTower.chat.newConversationInSidebar");').catch(() => {});
  const second = await until(async () => { const s = (await state()) || {}; return s.current && s.current !== first ? s.current : null; }, 20000);
  const fb = second ? await inView('#input', 30000, fa) : null;
  check(!!fb, 'a third conversation takes the sidebar', await state());
  if (!fb) return;
  await sleep(1500);
  check((await box(fb)) === '', "the new conversation's box does not get the draft of the one the sidebar showed before", await box(fb));
  await fb.fill('#input', 'kept for the second');
  await sleep(1000);
  await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
  const home = await inView('#homeInput', 15000);
  const row = home ? await until(async () => { const r = home.locator('.home-row', { hasText: 'first' }).first(); return (await r.count()) ? r : null; }, 15000) : null;
  check(!!row, 'the home page lists the first conversation', home ? await home.evaluate(() => document.body.innerText) : null);
  if (!row) return;
  await row.click();
  check(!!await until(async () => (((await state()) || {}).current === first) || null, 20000), 'a click on its row shows it in the sidebar again', await state());
  const fa2 = await inView('#input', 30000);
  await sleep(1500);
  check(!!fa2 && (await box(fa2)) === 'kept for the first', 'with its own draft back in its box, and not the draft of the conversation shown in between', fa2 ? await box(fa2) : null);
  await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});

  // S5. While New Conversation starts Claude Code, the empty view is a new Claude Code conversation's page, as the Claude
  // Code panel's sidebar is, with no tab and no Close button; with OpenCode again, the home page.
  const setEngine = (v) => call('await vscode.workspace.getConfiguration("agentTower.chat").update("engine", arg, vscode.ConfigurationTarget.Global); return true;', v);
  await setEngine('claude');
  const standby = await until(async () => ((await state()) || {}).standby || null, 20000);
  check(!!standby, 'with Claude Code for new conversations, the empty view holds a new conversation', await state());
  if (standby) {
    const sf = await inView('#input', 30000);
    check(!!sf && !(await chatUris()).some((u) => u.startsWith(`${SCHEME}/${standby}`)), 'its chat page shows in the view, and no tab opens for it', await chatUris());
    const closeButtons = await page.locator(`${part} .title-actions .action-label[aria-label="Close the Sidebar's Conversation"]`).count();
    check(closeButtons === 0, 'the view has no Close button for it', closeButtons);
    if (sf) {
      /* The page asks about the folder once it is up, in VS Code's modal box, which takes the clicks below while it
         is up: Cancel, so that nothing starts. */
      const trust = await settle(t, sf, folder);
      check(trust !== '' && trust !== 'box still up', "Claude Code's question about the folder is settled before the page is used", trust);
      /* Where Claude Code finds no sign-in, the page is its sign-in page over the conversation (the step
         claude-sidebar-signin looks at it): its Cancel shows the conversation's page. The stand-in's channel decides the
         sign-in itself, so with it none shows. */
      const signInCancel = sf.locator('#clSignIn:not([hidden]) .signin-button', { hasText: 'Cancel' });
      if (await until(async () => ((await signInCancel.count()) > 0) || null, 15000)) {
        await signInCancel.first().click();
        check(!!await until(() => sf.evaluate(() => { const b = document.getElementById('clSignIn'); return !b || b.hidden; }), 5000), "Cancel puts Claude Code's sign-in page in the view away");
        /* The pointer off the row the page now draws where Cancel was. */
        await sf.hover('body', { position: { x: 4, y: 4 } }).catch(() => {});
      }
      await shot('sidebar-03-standby', { features: ['sidebar chat'], part,
        expect: 'The side bar shows the chat page of a Claude Code conversation with no message yet: the page\'s empty state in the middle, and at the bottom the message box with the placeholder "Ask Claude" and its buttons. No "Chats" heading and no "Do anything" box, and no sign-in page over the page. On top of the message box, joined to it, an amber line may say the folder is not trusted, with a Review trust button and a close button: the step answered Cancel to Claude Code\'s question about the folder, or an earlier step did. No modal box over the window. The title bar has a plus button and no close button.' });
    }
    // S5b. The view's conversation is made ahead of one the user has not started: while it has no message, neither
    // Agent Tower's list of every conversation (the Conversations view and the Supervisor panel) nor the session list
    // has it. A new Claude Code conversation opened in a tab, also with no message, is listed in both; once it is, both
    // have been made again since the view's was made.
    const CORE = 'const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const ap = (e.isActive ? e.exports : await e.activate()).agentTower;';
    /* Agent Tower keeps allConversations() current only while something listens. */
    await call(`${CORE} const g = globalThis.__agentTowerSidebarStandbyTest = globalThis.__agentTowerSidebarStandbyTest || {};
      if (!g.sub) g.sub = ap.onDidChangeAllConversations(() => {}); return true;`).catch(() => false);
    const everyone = () => call(`${CORE} return ap.allConversations().map((c) => c.sessionId);`).catch(() => null);
    const sl = sessionList.create({ page, call, until, sleep });
    const before = await sl.frontId();
    await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    const tab = await until(async () => { const x = await sl.frontId(); return x && x !== before && x !== standby ? x : null; }, 30000);
    check(!!tab && ((await state()) || {}).standby === standby, "a new Claude Code conversation opens in a tab, the view keeping its own", { tab, sidebar: await state() });
    if (tab) {
      const tf = await until(async () => {
        for (const fr of page.frames()) {
          if (await fr.evaluate((x) => !!document.body && document.body.dataset.conversation === x && !!document.body.dataset.status, tab).catch(() => false)) return fr;
        }
        return null;
      }, 30000);
      if (tf) await settle(t, tf, folder);
      const all = await until(async () => { const l = await everyone(); return l && l.includes(tab) ? l : null; }, 20000);
      check(!!all && !all.includes(standby), "Agent Tower's list of every conversation has the one in the tab and not the view's",
        { tab, standby, all: all || await everyone() });
      if (where.viewId === 'agentTower.chat.sidebarSecondary' && await sl.show()) {
        const rows = await sl.wait((r) => r.some((x) => x.id === tab), 20000);
        check(!!rows && !rows.some((x) => x.id === standby), "the session list lists the one in the tab and not the view's",
          { tab, standby, rows: (rows || await sl.rows().catch(() => [])).filter((x) => x.id === tab || x.id === standby) });
        await sl.away();
      }
      await sl.close(tab);
      await until(async () => !(await snapshot(tab)) || null, 10000);
    }
    await call('const g = globalThis.__agentTowerSidebarStandbyTest; if (g && g.sub) { g.sub.dispose(); g.sub = null; } return true;').catch(() => {});
  }
  await setEngine('opencode');
  const homeAgain = await until(async () => { const s = (await state()) || {}; return (s.current === '' && !s.standby) || null; }, 15000);
  check(!!homeAgain && !!(await inView('#homeInput', 15000)), 'with OpenCode for new conversations again, the empty view shows its home page', await state());

  // S6. On OpenCode's home page the box has buttons for the mode and the model a conversation started from it begins
  // with, where an OpenCode page has them: the model after the +, the mode before the send button. What they pick is
  // what the conversation the box starts begins with (media/home-starts.js, src/host/home-starts.js).
  const hp = await inView('#homeInput', 15000);
  if (!hp) return;
  const readStarts = () => hp.evaluate(() => {
    const at = (id) => {
      const e = document.getElementById(id);
      if (!e || e.hidden || !e.getClientRects().length) return null;
      const r = e.getBoundingClientRect();
      return { words: e.textContent, l: r.left, r: r.right, t: r.top, b: r.bottom, cut: e.scrollWidth > e.clientWidth + 1 };
    };
    return { model: at('homeStartModel'), mode: at('homeStartMode'), plus: at('homeAttach'), send: at('start') };
  }).catch(() => null);
  const drawn = await until(async () => { const x = await readStarts(); return x && x.model && x.mode ? x : null; }, 20000) || await readStarts();
  const apart = (a, b) => !!a && !!b && (a.r <= b.l + 0.5 || b.r <= a.l + 0.5 || a.b <= b.t + 0.5 || b.b <= a.t + 0.5);
  check(!!drawn && !!drawn.model && !!drawn.mode && !!drawn.model.words && !!drawn.mode.words && apart(drawn.model, drawn.plus) && apart(drawn.model, drawn.mode) && apart(drawn.mode, drawn.send)
    && drawn.plus.r <= drawn.model.l + 0.5 && drawn.mode.r <= drawn.send.l + 0.5,
  'OpenCode\'s home page has the model after its box\'s + and the mode before its send button, each named and neither over another button', drawn);
  const pickIn = async (which, name) => {
    await hp.click(`#homeStart${which}`).catch(() => {});
    const row = await until(async () => { const r = hp.locator('#homeStartPop .home-item', { hasText: name }).first(); return (await r.count()) && (await r.isVisible()) ? r : null; }, 5000);
    if (row) await row.click();
    const key = which.toLowerCase();
    return until(async () => { const x = await readStarts(); return x && x[key] && x[key].words === name ? x : null; }, 5000);
  };
  const moded = await pickIn('Mode', 'Plan');
  const modeled = await pickIn('Model', 'Fake Large');
  check(!!moded && !!modeled, 'a click on each opens its menu, and the row picked there names the button', { moded, modeled, now: await readStarts() });
  await shot('sidebar-home-starts', { features: ['sidebar home starts'], part,
    expect: 'The side bar shows the Agent Tower Chat view\'s home page for OpenCode: "Chats" with its rows, and at the bottom the message box, its placeholder "Ask OpenCode". In the box\'s bottom row: the + at the left, right after it the words "Fake Large", then at the right "Plan" just before the round send button. The words are on one line each, in the same small size, none of them over another button or cut short in the middle of a letter. No menu is open.' });
  await hp.fill('#homeInput', 'Reply with only the word started.');
  await hp.press('#homeInput', 'Enter');
  const started = await until(async () => { const s = (await state()) || {}; return s.current || null; }, 20000);
  const sp = started ? await inView('#input', 30000) : null;
  const readPage = () => sp.evaluate(() => { const m = document.getElementById('mode'), b = document.getElementById('model'); return { mode: m ? m.value : '', model: b ? b.textContent : '' }; }).catch(() => null);
  const began = sp ? await until(async () => { const x = await readPage(); return x && x.mode === 'plan' && /Fake Large/.test(x.model) ? x : null; }, 20000) : null;
  check(!!began, 'the conversation the box starts begins in the mode and with the model picked there', { started, page: sp ? await readPage() : null });
  await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
}

/* Claude Code's channel is the stand-in claude program while the step runs: a new Claude Code conversation started in a
   tab opens none while no program is found (lib/claude-program.js). */
module.exports = { run: sideLeftAsFound((t) => withClaudeProgram(t, () => run(t))), VIEWS };
