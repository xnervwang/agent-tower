// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step new-entries: every way of starting a conversation that names no agent starts the agent the session list's New
 * bar shows, in that way's own place. Before any agent is picked on the bar, the bar shows the one the settings pick:
 * agentTower.chat.engine at auto here, with an OpenCode model in agentTower.chat.model, which picks no agent, so Claude
 * Code, the first agent found. Setting agentTower.chat.engine to Codex then puts Codex on the bar, and every way starts
 * Codex. Then, with each of Claude Code, Codex and OpenCode picked on the bar, each way is used once:
 *
 *   NE1  the bar's two halves, and the list's title bar + after each (the half used last), by clicks
 *   NE2  the list's + run while the list is hidden, which the host starts itself
 *   NE3  New Conversation, New Conversation in the Sidebar, the Agent Tower Chat view's + (a click), Ctrl+Shift+Esc's
 *        command with no chat tab, Open in Primary Editor, and with no chat tab the editor title bar's and status bar's
 *        Open, Add to Conversation of a file and Insert @-Mention: these three go to the chat page in front, which with
 *        Claude Code or Codex on the bar is the empty Agent Tower Chat view's page for a new conversation of that agent,
 *        and otherwise start a conversation in a tab
 *   NE4  the empty Agent Tower Chat view: Claude Code's or Codex's page for a new conversation, or OpenCode's Chats
 *
 * and a command that names its agent still starts that one. Last, the list's + run right after a reload, with the list
 * in front and hidden, starts the bar's agent. Runs in a window of its own with stand-ins for Claude Code and Codex as
 * their channels (lib/agent-logos.js settings) and the fake OpenCode backend.
 */
const fs = require('fs');
const path = require('path');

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
            home: !!document.getElementById('homeInput'), shown: document.visibilityState,
            box: `${(document.getElementById('input') || {}).value || ''} ${(document.getElementById('composer') || {}).innerText || ''}` } : null));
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
     it runs. */
  const titlePlus = async (part, command) => {
    const button = page.locator(`${part} .title-actions .action-label[aria-label^="New Session"]`).first();
    if (await button.count().catch(() => 0)) {
      await page.locator(part).first().hover().catch(() => {});
      try { await button.click({ timeout: 8000 }); return 'click'; } catch (_) { /* below */ }
    }
    await exec(command)();
    return 'command';
  };
  /* A function that clicks the + of `part` that runs `command`. */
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
  /* Uses `act`, an entry that goes to the chat page in front and with none starts a conversation in a tab. With Claude
     Code or Codex on the bar the empty Agent Tower Chat view holds a page for a new conversation of that agent, once it
     has made it, and that page is the one in front: it is shown, and with `needs` its message box takes those words. */
  const toFront = async (name, ctx, act, { agent, needs = '' }) => {
    const standby = agent === 'opencode' ? '' : await until(async () => (await sidebarNow()).standby || null, 15000, 300);
    if (!standby) return tryEntry(name, ctx, act, { agent, where: 'tab' });
    await dismiss();
    /* The view's side bar closed first, so that the page coming to the front shows as that side bar opening. */
    const aux = plusPart === AUX;
    await call(aux ? 'await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); return true;'
      : 'await vscode.commands.executeCommand("workbench.view.explorer"); return true;').catch(() => {});
    await sleep(500);
    const beforeTabs = new Set((await tabIds()).map((x) => x.id));
    let err = '';
    try { await act(); } catch (e) { err = String((e && e.message) || e).slice(0, 200); }
    const seen = await until(async () => {
      const x = (await frames()).find((y) => y.place === 'sidebar' && y.conversation === standby);
      const open = aux ? await page.evaluate((sel) => { const e = document.querySelector(sel); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }, AUX).catch(() => false)
        : !!x && x.shown === 'visible';
      return x && open && (!needs || x.box.includes(needs)) ? x : null;
    }, 15000, 300);
    const fresh = (await tabIds()).filter((x) => !beforeTabs.has(x.id));
    check(!!seen && agentOfName(seen.agent) === agent && !fresh.length,
      `new entries, ${ctx.bar}: ${name} goes to the empty Agent Tower Chat view's page for a new ${NAMES[agent]} conversation, the chat page in front${needs ? ', which takes the file' : ''}`,
      { entry: name, ...ctx, err, standby, fresh, frames: (await frames()).filter((y) => y.place === 'sidebar') });
    if (needs && seen) {
      await until(async () => {
        for (const f of page.frames()) {
          try {
            if (await f.evaluate((id) => document.body.dataset.conversation === id && !!document.getElementById('input'), standby)) {
              await f.evaluate(() => { const i = document.getElementById('input'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); });
              return true;
            }
          } catch (_) { /* not it */ }
        }
        return null;
      }, 5000);
    }
    for (const id of fresh) await call('const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputCustom && t.input.uri.path.split("/")[1] === arg); await vscode.window.tabGroups.close(tabs); return true;', id.id).catch(() => {});
  };
  /* The empty Agent Tower Chat view: Claude Code's or Codex's page for a new conversation, or OpenCode's Chats. */
  const emptyView = async (ctx, agent) => {
    await closeSide();
    await showChatView();
    /* Codex's page for a new conversation is its home page until Codex has started a conversation for the view. */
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
  check(!!trust && trust.trusted === true, 'new entries: the folder is trusted for Claude Code, so that no dialog stands in the way', trust);
  await closeAll();
  if (!check(!!(await showList()), 'new entries: the session list shows')) return;

  // NE0. Nothing picked on the bar: the settings' agent, which the model setting does not change.
  check(!!(await barShows('claude')), "new entries: with no agent picked, the New bar shows the agent the settings pick, Claude Code, though the model setting names an OpenCode model",
    await bar());
  const first = { bar: 'nothing picked' };
  await tryEntry('the list\'s + (click)', first, viaUi('agentTower.newSession', SIDEBAR), { agent: 'claude', where: 'tab' });
  await closeAll();
  await tryEntry('New Conversation', first, exec('agentTower.chat.newConversation'), { agent: 'claude', where: 'tab' });
  await showChatView();
  plusPart = (await chatSide()).part;
  await tryEntry("the Agent Tower Chat view's +", first, viaUi('agentTower.chat.sidebarNewSession', plusPart), { agent: 'claude', where: 'sidebar' });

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
  await tryEntry("the Agent Tower Chat view's +", set, viaUi('agentTower.chat.sidebarNewSession', plusPart), { agent: 'codex', where: 'sidebar' });
  await emptyView(set, 'codex');

  for (const agent of ['claude', 'codex', 'opencode']) {
    const ctx = { bar: `${NAMES[agent]} picked` };
    check(!!(await chooseAgent(agent)), `new entries: ${NAMES[agent]} picked in the New bar's menu is on the bar`, await bar());
    // NE1. The bar's halves, and the list's + after each.
    await closeAll();
    for (const where of ['sidebar', 'tab']) {
      await showList();
      await tryEntry(`New in ${where}`, ctx, () => press(`.sl-new-half[data-where="${where}"]`), { agent, where });
      await showList();
      await tryEntry(`the list's + after New in ${where} (click)`, ctx, viaUi('agentTower.newSession', SIDEBAR), { agent, where });
    }
    // NE2. The list hidden.
    await call('await vscode.commands.executeCommand("workbench.view.explorer"); return true;');
    await sleep(800);
    await tryEntry("the list's + with the list hidden", ctx, exec('agentTower.newSession'), { agent, where: 'tab' });
    // NE3. The ways the chat pages have.
    await closeAll();
    await tryEntry('New Conversation', ctx, exec('agentTower.chat.newConversation'), { agent, where: 'tab' });
    await tryEntry('New Conversation in the Sidebar', ctx, exec('agentTower.chat.newConversationInSidebar'), { agent, where: 'sidebar' });
    await showChatView();
    await tryEntry("the Agent Tower Chat view's +", ctx, viaUi('agentTower.chat.sidebarNewSession', plusPart), { agent, where: 'sidebar' });
    await closeAll();
    await tryEntry('Ctrl+Shift+Esc with no chat tab', ctx, exec('agentTower.chat.newConversationFromPage', { where: 'tab', setsPreferredLocation: true }), { agent, where: 'tab' });
    await closeAll();
    await tryEntry('Open in Primary Editor', ctx, exec('agentTower.chat.newConversationInPrimaryEditor'), { agent, where: 'tab' });
    await closeAll();
    await toFront('Open (editor title bar, status bar) with no chat tab', ctx, exec('agentTower.chat.openLastConversation'), { agent });
    await closeAll();
    await toFront('Add to Conversation with no chat tab', ctx, () => call('void vscode.commands.executeCommand("agentTower.chat.addToConversation", vscode.Uri.file(arg)); return true;', file),
      { agent, needs: 'notes.md' });
    await closeAll();
    await toFront('Insert @-Mention with no chat tab', ctx, async () => {
      await call('await vscode.window.showTextDocument(vscode.Uri.file(arg)); return true;', file);
      await call('void vscode.commands.executeCommand("agentTower.chat.insertAtMention"); return true;');
    }, { agent, needs: 'notes.md' });
    await closeAll();
    // NE4. The empty Agent Tower Chat view.
    await emptyView(ctx, agent);
  }
  await closeAll();
  await tryEntry('New Claude Code Conversation', { bar: 'OpenCode picked' }, exec('agentTower.chat.newClaudeConversation'), { agent: 'claude', where: 'tab' });
  await closeAll();

  // NE5. The list's + right after a reload, with the list in front and hidden: the bar's agent, OpenCode.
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

module.exports = { run, prepare };
