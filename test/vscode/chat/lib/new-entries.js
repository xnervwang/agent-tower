// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step new-entries: each way of starting a conversation without naming an agent starts the agent shown on the session
 * list's New bar, in the place where that way starts conversations. Until an agent is picked on the bar, the bar shows
 * the agent the settings choose. Here agentTower.chat.engine is auto and agentTower.chat.openCodeNewConversationModel
 * holds a model, which chooses no agent, so the bar shows Claude Code, the first agent found. Setting
 * agentTower.chat.engine to Codex puts Codex on the bar, and every way starts Codex. Then, with each of Claude Code,
 * Codex and OpenCode picked on the bar, each way is used once, but for the ways that start a conversation in a tab with
 * OpenCode picked, other than the bar's New in tab:
 *
 *   NE1  the bar's two halves, and the list's title bar + after each (the half used last), by clicks
 *   NE2  the list's + command run while the list is hidden, which starts the conversation in a tab
 *   NE3  New Conversation, New Conversation in the Sidebar, the Agent Tower Chat view's + (a click), the command bound
 *        to Ctrl+Shift+Esc (New Conversation with the Agent Shown) with no chat tab, and Open in Primary Editor; then,
 *        with no chat tab, the editor title bar's Open (a click), Add to Conversation of a file and Insert @-Mention,
 *        each of which starts a conversation in a tab, also while the empty Agent Tower Chat view holds a page for a
 *        new conversation (with Claude Code or Codex on the bar), and that page stays as it was
 *   NE4  the empty Agent Tower Chat view: Claude Code's or Codex's page for a new conversation, or OpenCode's Chats
 *
 * The entries that start a conversation in the Agent Tower Chat view (the bar's New in sidebar and the list's + after
 * it, New Conversation in the Sidebar, the view's +) keep the empty view's own page for a new Claude Code or Codex
 * conversation, with the focus in its box, while the view shows that page; the step waits for it first.
 *
 * The ways that start a conversation in a tab hand the bar's agent to chat/index.js newConversationId as a value and
 * take no turn of their own on it, so with OpenCode picked they are left out: Claude Code's round takes each of them,
 * and through more of their code, since its empty view holds a page for a new conversation that they have to pass by
 * (usedChat) where OpenCode's holds its Chats. OpenCode's round keeps the entries of the Agent Tower Chat view and the
 * empty view, which an OpenCode conversation starts and shows in its own way, and the bar's New in tab, used after New
 * in sidebar: the list's + starts the half used last, so NE5's list's + starts OpenCode in a tab.
 *
 * A command that names its agent still starts that agent. Last, the list's + run right after a reload, with the list in
 * front and with it hidden, starts the bar's agent. Runs in a window of its own with stand-ins for Claude Code and
 * Codex as their channels (the settings lib/agent-logos.js gives) and the fake OpenCode backend.
 */
const fs = require('fs');
const path = require('path');
const { sideLeftAsFound } = require('./editor-room');

const VIEW = 'agentTower.chat.chat';
const SIDEBAR = '#workbench\\.parts\\.sidebar';
const AUX = '#workbench\\.parts\\.auxiliarybar';
const NAMES = { claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode' };
const agentOfName = (n) => (/^Claude/.test(n || '') ? 'claude' : /^Codex/.test(n || '') ? 'codex' : n ? 'opencode' : '');

async function run(t) {
  const { check, shot, until, sleep, window: w, folder, file } = t;
  const { page, call, ext } = w;

  const tabIds = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "${VIEW}")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], label: x.label }));`).catch(() => []);
  const sidebarNow = () => ext('return api.test.sidebar();').catch(() => ({}));
  const frames = async () => {
    const out = [];
    for (const f of page.frames()) {
      try {
        const r = await f.evaluate(() => (document.body && (document.body.dataset.agent || document.body.dataset.conversation || document.getElementById('homeInput'))
          ? { agent: document.body.dataset.agent || '', conversation: document.body.dataset.conversation || '', place: document.documentElement.dataset.place || '',
            home: !!document.getElementById('homeInput') } : null));
        if (r) out.push(r);
      } catch (_) { /* detached */ }
    }
    return out;
  };
  const dialogText = () => page.evaluate(() => { const d = document.querySelector('.monaco-dialog-box'); return d ? d.innerText.replace(/\s+/g, ' ').trim().slice(0, 300) : ''; }).catch(() => '');
  const dismiss = async () => {
    const seen = [];
    for (let i = 0; i < 4; i++) {
      const d = await dialogText();
      if (!d) break;
      seen.push(d);
      await page.keyboard.press('Escape');
      await sleep(400);
    }
    return seen;
  };
  const clearToasts = () => call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  const closeAll = () => call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  /* A function that runs command `name` through the API, not waiting for what it starts. */
  const exec = (name, ...args) => () => call('void vscode.commands.executeCommand(arg.name, ...arg.args); return true;', { name, args });

  /* The session list's page, and what its New bar shows. */
  let sl = null;
  const listFrame = () => until(async () => {
    for (const f of page.frames()) { try { if (await f.evaluate(() => !!document.querySelector('.sl-root .sl-new'))) return f; } catch (_) { /* not it */ } }
    return null;
  }, 30000);
  const showList = async () => { await call('await vscode.commands.executeCommand("workbench.view.extension.agentTowerSessions"); return true;'); await sleep(400); sl = await listFrame(); return sl; };
  const bar = () => (sl ? sl.evaluate(() => {
    const a = document.querySelector('.sl-new-agent');
    const prim = document.querySelector('.sl-new-half.sl-primary');
    return { label: a ? a.getAttribute('aria-label') || '' : '', primary: prim ? prim.dataset.where : '' };
  }).catch(() => null) : Promise.resolve(null));
  const barAgent = (b) => { const m = /start in (.+?)\. Click/.exec((b && b.label) || ''); return m ? agentOfName(m[1]) : ''; };
  const barShows = (agent) => until(async () => (barAgent(await bar()) === agent ? true : null), 10000);
  const press = async (sel) => {
    await page.mouse.move(5, 5);
    try { await sl.locator(sel).first().click({ timeout: 8000 }); return 'click'; } catch (_) {
      await sl.evaluate((x) => { const b = document.querySelector(x); if (b) b.click(); }, sel);
      return 'click in the page';
    }
  };
  const chooseAgent = async (agent) => {
    await dismiss();
    await showList();
    await press('.sl-new-agent');
    await until(() => sl.evaluate(() => !!document.querySelector('.sl-ctx:not(.sl-ctx-sub)')), 5000);
    await sl.locator('.sl-ctx:not(.sl-ctx-sub) .sl-ctx-item').filter({ hasText: NAMES[agent] }).first().click().catch(() => {});
    return barShows(agent);
  };
  /* A + in a view's title bar, clicked; `part` is the side bar it is in. With no such button on the screen, the command
     it runs. The pointer goes to the side bar's title bar first, where its actions are. Not to the middle of the side
     bar: a view's webview lies there, in a layer VS Code puts over the part from outside it, so a hover of the part
     never reaches it and waits out Playwright's timeout. */
  const titlePlus = async (part, command) => {
    const button = page.locator(`${part} .title-actions .action-label[aria-label^="New Session"]`).first();
    if (await button.count().catch(() => 0)) {
      const hovered = await page.locator(`${part} .composite.title`).first().hover({ timeout: 5000 }).then(() => '', (e) => String((e && e.message) || e).split('\n')[0].slice(0, 160));
      try { await button.click({ timeout: 8000 }); return hovered ? `click, its title bar not hovered first: ${hovered}` : 'click'; } catch (_) { /* below */ }
    }
    await exec(command)();
    return 'command';
  };
  /* Returns a function that clicks the + in `part` whose command is `command`. */
  const viaUi = (command, part) => () => titlePlus(part, command);
  const chatSide = async () => {
    const side = await sidebarNow();
    return { viewId: (side && side.viewId) || 'agentTower.chat.sidebarSecondary', part: side && side.viewId === 'agentTower.chat.sidebar' ? SIDEBAR : AUX };
  };
  const showChatView = async () => { const { viewId } = await chatSide(); await call('await vscode.commands.executeCommand(arg + ".focus"); return true;', viewId).catch(() => {}); await sleep(500); };
  const closeSide = () => call('await vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation"); return true;').catch(() => {});

  /* Uses `act` and waits for a new chat tab or a new conversation in the Agent Tower Chat view; what opened is checked
     against `agent` and `where`. */
  const tryEntry = async (name, ctx, act, { agent, where }) => {
    await dismiss();
    await clearToasts();
    const beforeTabs = new Set((await tabIds()).map((x) => x.id));
    const sb0 = await sidebarNow();
    let how = '', err = '';
    try { how = (await act()) || ''; } catch (e) { err = String((e && e.message) || e).slice(0, 200); }
    const got = await until(async () => {
      const fresh = (await tabIds()).find((x) => !beforeTabs.has(x.id));
      if (fresh) return { where: 'tab', id: fresh.id, label: fresh.label };
      const sb = await sidebarNow();
      if (sb && sb.current && sb.current !== sb0.current) return { where: 'sidebar', id: sb.current };
      return null;
    }, 20000, 300);
    let seen = '';
    if (got) {
      const f = await until(async () => {
        const fr = await frames();
        return (got.where === 'tab' ? fr.find((y) => y.conversation === got.id && y.place !== 'sidebar') : fr.find((y) => y.place === 'sidebar' && y.agent)) || null;
      }, 15000, 300);
      seen = f ? agentOfName(f.agent) : agentOfName(got.label);
    }
    const dialogs = await dismiss();
    const said = { entry: name, ...ctx, how, err, opened: got ? got.where : 'nothing', agent: seen, dialogs };
    check(!!got && seen === agent && got.where === where,
      `new entries, ${ctx.bar}: ${name} starts ${NAMES[agent]} in ${where === 'tab' ? 'a tab' : 'the Agent Tower Chat view'}`, said);
    if (got && got.where === 'tab') {
      await call('const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputCustom && t.input.uri.path.split("/")[1] === arg); await vscode.window.tabGroups.close(tabs); return true;', got.id).catch(() => {});
    }
    if (got && got.where === 'sidebar') await closeSide();
    await sleep(400);
    return said;
  };
  /* The side bar the Agent Tower Chat view is in, once it has been shown. */
  let plusPart = AUX;
  /* Uses `act`, one of the entries that start a conversation in a tab when no chat tab is open. It does so even while
     the empty Agent Tower Chat view holds its page for a new conversation of the bar's agent, as the view does with
     Claude Code or Codex on the bar once it has made that page. That page stays as it was: the same conversation, still
     waiting for its first message. */
  const noStandby = async (name, ctx, act, { agent }) => {
    const standby = agent === 'opencode' ? '' : await until(async () => (await sidebarNow()).standby || null, 15000, 300);
    if (!standby) return tryEntry(name, ctx, act, { agent, where: 'tab' });
    await dismiss();
    await clearToasts();
    const beforeTabs = new Set((await tabIds()).map((x) => x.id));
    let how = '', err = '';
    try { how = (await act()) || ''; } catch (e) { err = String((e && e.message) || e).slice(0, 200); }
    const fresh = await until(async () => (await tabIds()).find((x) => !beforeTabs.has(x.id)) || null, 20000, 300);
    const f = fresh ? await until(async () => (await frames()).find((y) => y.conversation === fresh.id && y.place !== 'sidebar') || null, 15000, 300) : null;
    const seen = f ? agentOfName(f.agent) : fresh ? agentOfName(fresh.label) : '';
    const side = await sidebarNow();
    const kept = (await frames()).some((y) => y.place === 'sidebar' && y.conversation === standby);
    check(!!fresh && seen === agent && side.standby === standby && kept,
      `new entries, ${ctx.bar}: ${name} starts ${NAMES[agent]} in a tab, and the empty Agent Tower Chat view keeps its page for a new conversation`,
      { entry: name, ...ctx, how, err, standby, opened: fresh, agent: seen, sidebarAfter: side, kept, dialogs: await dismiss() });
    if (fresh) await call('const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputCustom && t.input.uri.path.split("/")[1] === arg); await vscode.window.tabGroups.close(tabs); return true;', fresh.id).catch(() => {});
    await sleep(400);
    return null;
  };
  /* Uses `act`, an entry that starts a conversation in the Agent Tower Chat view (by default the view's +). With Claude
     Code or Codex on the bar, the empty view holds its own page for a new conversation of that agent once it has made
     one, and the entry keeps that page (lib/side-plus.js): the same conversation, no tab, and the focus in its box.
     Otherwise the entry starts the bar's agent in the view. */
  const viewPlus = async (ctx, agent, name = "the Agent Tower Chat view's +", act = null) => {
    const go = act || viaUi('agentTower.chat.sidebarNewSession', plusPart);
    const own = agent === 'opencode' ? '' : (await until(async () => { const s = await sidebarNow(); return s && s.standby && s.current === s.standby ? s.standby : null; }, 15000, 300)) || '';
    if (!own) return tryEntry(name, ctx, go, { agent, where: 'sidebar' });
    await dismiss();
    await clearToasts();
    const beforeTabs = (await tabIds()).length;
    let how = '', err = '';
    try { how = (await go()) || ''; } catch (e) { err = String((e && e.message) || e).slice(0, 200); }
    /* Done once the page's box has the focus, which the + gives it. */
    const boxed = await until(async () => {
      for (const f of page.frames()) {
        try {
          if (await f.evaluate((id) => document.body && document.body.dataset.conversation === id && document.documentElement.dataset.place === 'sidebar'
            && document.hasFocus() && document.activeElement === document.getElementById('input'), own)) return f;
        } catch (_) { /* detached */ }
      }
      return null;
    }, 20000, 300);
    const side = await sidebarNow();
    const seen = boxed ? agentOfName(await boxed.evaluate(() => document.body.dataset.agent || '').catch(() => '')) : '';
    check(!!boxed && seen === agent && side.current === own && side.standby === own && (await tabIds()).length === beforeTabs,
      `new entries, ${ctx.bar}: ${name} keeps the empty Agent Tower Chat view's own page for a new ${NAMES[agent]} conversation, with the focus in its box`,
      { entry: name, ...ctx, how, err, own, agent: seen, sidebarAfter: side, dialogs: await dismiss() });
    await sleep(400);
    return null;
  };
  /* A click on `selector` in the window, or `fallback` when it is not on the screen. */
  const clickOr = async (selector, fallback) => {
    const el = page.locator(selector).first();
    if (await el.count().catch(() => 0)) {
      try { await el.click({ timeout: 8000 }); return 'click'; } catch (_) { /* below */ }
    }
    await fallback();
    return 'command';
  };
  /* The empty Agent Tower Chat view: Claude Code's or Codex's page for a new conversation, or OpenCode's Chats. */
  const emptyView = async (ctx, agent) => {
    await closeSide();
    await showChatView();
    /* Until Codex starts a conversation for the view, the Codex page for a new conversation is Codex's home page. */
    const fits = (x) => (agent === 'opencode' ? x.home && !/^(Claude|Codex)/.test(x.agent)
      : agent === 'codex' ? agentOfName(x.agent) === 'codex' : agentOfName(x.agent) === agent && !x.home);
    const want = (fr) => fr.filter((y) => y.place === 'sidebar' || (y.home && !y.conversation)).find(fits) || null;
    const seen = await until(async () => want(await frames()), 20000, 400);
    check(!!seen, `new entries, ${ctx.bar}: the empty Agent Tower Chat view shows ${agent === 'opencode' ? "OpenCode's Chats" : `${NAMES[agent]}'s page for a new conversation`}`,
      { frames: await frames(), sidebar: await sidebarNow() });
  };

  const trust = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
    const t = require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg);
    return { trusted: t.trusted };`, folder).catch((e) => ({ error: String((e && e.message) || e) }));
  check(!!trust && trust.trusted === true, 'new entries: the folder is trusted for Claude Code, so no trust dialog opens', trust);
  await closeAll();
  if (!check(!!(await showList()), 'new entries: the session list shows')) return;

  // NE0. Nothing picked on the bar: the settings' agent, which the model setting does not change.
  check(!!(await barShows('claude')), "new entries: with no agent picked, the New bar shows Claude Code, the settings' agent, even though the model setting names an OpenCode model",
    await bar());
  const first = { bar: 'nothing picked' };
  await tryEntry('the list\'s + (click)', first, viaUi('agentTower.newSession', SIDEBAR), { agent: 'claude', where: 'tab' });
  await closeAll();
  await tryEntry('New Conversation', first, exec('agentTower.chat.newConversation'), { agent: 'claude', where: 'tab' });
  await showChatView();
  plusPart = (await chatSide()).part;
  await viewPlus(first, 'claude');

  // NE0b. agentTower.chat.engine set to Codex: the bar shows Codex, and every way starts it.
  await call('await vscode.workspace.getConfiguration("agentTower.chat").update("engine", "codex", vscode.ConfigurationTarget.Global); return true;');
  await showList();
  check(!!(await barShows('codex')), 'new entries: setting agentTower.chat.engine to Codex puts Codex on the New bar', await bar());
  await shot('new-entries-01-bar-follows-engine', { on: page, part: SIDEBAR, features: ['new conversation agent'],
    expect: "The Conversations sidebar's New bar with Codex's logo, after agentTower.chat.engine was set to Codex and nothing was picked on the bar." });
  const set = { bar: 'engine set to Codex' };
  await tryEntry('the list\'s + (click)', set, viaUi('agentTower.newSession', SIDEBAR), { agent: 'codex', where: 'tab' });
  await closeAll();
  await tryEntry('New Conversation', set, exec('agentTower.chat.newConversation'), { agent: 'codex', where: 'tab' });
  await showChatView();
  await viewPlus(set, 'codex');
  await emptyView(set, 'codex');

  for (const agent of ['claude', 'codex', 'opencode']) {
    const ctx = { bar: `${NAMES[agent]} picked` };
    check(!!(await chooseAgent(agent)), `new entries: picking ${NAMES[agent]} in the New bar's menu puts it on the bar`, await bar());
    /* With OpenCode picked, only the entries of the Agent Tower Chat view, the empty view and the bar's halves (see the
       top). */
    const tabs = agent !== 'opencode';
    // NE1. The bar's halves, and the list's + after each.
    await closeAll();
    for (const where of ['sidebar', 'tab']) {
      await showList();
      if (where === 'sidebar') await viewPlus(ctx, agent, 'New in sidebar', () => press('.sl-new-half[data-where="sidebar"]'));
      else await tryEntry(`New in ${where}`, ctx, () => press(`.sl-new-half[data-where="${where}"]`), { agent, where });
      if (where === 'tab' && !tabs) continue;
      await showList();
      if (where === 'sidebar') await viewPlus(ctx, agent, "the list's + after New in sidebar (click)", viaUi('agentTower.newSession', SIDEBAR));
      else await tryEntry(`the list's + after New in ${where} (click)`, ctx, viaUi('agentTower.newSession', SIDEBAR), { agent, where });
    }
    // NE2. The list hidden.
    if (tabs) {
      await call('await vscode.commands.executeCommand("workbench.view.explorer"); return true;');
      await sleep(800);
      await tryEntry("the list's + with the list hidden", ctx, exec('agentTower.newSession'), { agent, where: 'tab' });
    }
    // NE3. The entries outside the session list: commands, the chat view's +, the editor title bar's Open.
    await closeAll();
    if (tabs) await tryEntry('New Conversation', ctx, exec('agentTower.chat.newConversation'), { agent, where: 'tab' });
    await viewPlus(ctx, agent, 'New Conversation in the Sidebar', exec('agentTower.chat.newConversationInSidebar'));
    await showChatView();
    await viewPlus(ctx, agent);
    await closeAll();
    if (!tabs) {
      // NE4. The empty Agent Tower Chat view.
      await emptyView(ctx, agent);
      continue;
    }
    await tryEntry('Ctrl+Shift+Esc with no chat tab', ctx, exec('agentTower.chat.newConversationFromPage', { where: 'tab', setsPreferredLocation: true }), { agent, where: 'tab' });
    await closeAll();
    await tryEntry('Open in Primary Editor', ctx, exec('agentTower.chat.newConversationInPrimaryEditor'), { agent, where: 'tab' });
    await closeAll();
    /* The editor title bar's Open on a file's editor; VS Code passes the command the file's resource. */
    await noStandby("the editor title bar's Open with no chat tab", ctx, async () => {
      await call('await vscode.window.showTextDocument(vscode.Uri.file(arg)); return true;', file);
      await sleep(500);
      return clickOr('.editor-actions .action-label[aria-label="Agent Tower: Open"]',
        () => call('void vscode.commands.executeCommand("agentTower.chat.openLastConversation", vscode.Uri.file(arg)); return true;', file));
    }, { agent });
    await closeAll();
    await noStandby('Add to Conversation with no chat tab', ctx, () => call('void vscode.commands.executeCommand("agentTower.chat.addToConversation", vscode.Uri.file(arg)); return true;', file),
      { agent });
    await closeAll();
    await noStandby('Insert @-Mention with no chat tab', ctx, async () => {
      await call('await vscode.window.showTextDocument(vscode.Uri.file(arg)); return true;', file);
      await call('void vscode.commands.executeCommand("agentTower.chat.insertAtMention"); return true;');
    }, { agent });
    await closeAll();
    // NE4. The empty Agent Tower Chat view.
    await emptyView(ctx, agent);
  }
  await closeAll();
  await tryEntry('New Claude Code Conversation', { bar: 'OpenCode picked' }, exec('agentTower.chat.newClaudeConversation'), { agent: 'claude', where: 'tab' });
  await closeAll();

  // NE5. The list's + right after a reload, with the list in front and with it hidden, starts the bar's agent,
  // OpenCode.
  for (const mode of ['list in front', 'list hidden']) {
    await call(mode === 'list in front' ? 'await vscode.commands.executeCommand("workbench.view.extension.agentTowerSessions"); return true;'
      : 'await vscode.commands.executeCommand("workbench.view.explorer"); return true;');
    await sleep(1500);
    await w.reload();
    await until(() => ext('return !!(api && api.test);').catch(() => false), 60000);
    await tryEntry(`the list's + right after a reload, ${mode}`, { bar: 'OpenCode picked' }, () => call('return vscode.commands.executeCommand("agentTower.newSession");', undefined, 60000),
      { agent: 'opencode', where: 'tab' });
    await closeAll();
  }
}

/* The step's folder, with the file NE3 adds and mentions. */
function prepare(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'notes.md');
  fs.writeFileSync(file, '# Notes\n\nA file to add to a conversation.\n');
  return { folder: dir, file };
}

/* The secondary side bar left as the step found it (lib/editor-room.js). sideLeftAsFound reads `page` and `call` at the
   top of `t`, so they are passed from t.window. */
const left = sideLeftAsFound(run);
module.exports = { run: (t) => left({ ...t, page: t.window.page, call: t.window.call }), prepare };
