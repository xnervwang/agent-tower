// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The right-click menu of a Claude Code page as Claude Code's panel has it, for test/vscode/chat/run.js on the stand-in
 * claude program (helper/stand-in-turns/claude-page-menu.js), in Dark Modern and in Light Modern:
 *
 *   page        on the conversation: VS Code's Cut, Copy and Paste, then, after the line between groups, Mark as Unread,
 *               Rename Conversation, Add to Group... and Fork Conversation, in that order
 *   web link    on a link to a web page: Open in Integrated Browser and Copy Link, and nothing else (no Cut, Copy and
 *               Paste, no item of the conversation's)
 *   file link   on a link to a file: Reveal in Explorer View and Copy Link, and nothing else
 *
 * and the terminal Open Claude Code in Terminal opens, on a channel whose program waits, with Claude Code's logo on its
 * tab, as the panel's terminal has (src/host/claude-terminal.js). The menu is read where VS Code draws it, with the lines
 * between its groups. The theme, the channel setting, the file the reply names and the terminal are put back.
 */
const fs = require('fs');
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { FILE, WEB } = require('../helper/stand-in-turns/claude-page-menu');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:claude-page-menu] Where are the notes?';
const THEMES = Object.freeze([['dark', 'Default Dark Modern'], ['light', 'Default Light Modern']]);
const CLIPBOARD = ['Cut', 'Copy', 'Paste'];
const SESSION = ['Mark as Unread', 'Rename Conversation', 'Add to Group...', 'Fork Conversation'];
const MENU = '.context-view .monaco-menu';
/* A channel whose program waits until it is stopped, so that the terminal it runs in stays open to be looked at. */
const HOLD = Object.freeze({ name: 'Stand-in hold', program: process.execPath, args: ['-e', 'setInterval(() => {}, 60000)'], env: {} });

/* In the workbench: the groups of the menu shown, each the words of its items in order. */
function groupsOf(items) {
  const groups = [[]];
  for (const li of items) {
    const a = li.querySelector('.action-label');
    const words = a ? (a.innerText || a.getAttribute('aria-label') || '').trim() : '';
    if (!words || li.classList.contains('separator') || a.classList.contains('separator')) {
      if (groups[groups.length - 1].length) groups.push([]);
    } else groups[groups.length - 1].push(words);
  }
  return groups.filter((g) => g.length);
}

/* In the workbench: the editor tabs of terminals, each whether it is shown and the image its icon draws (VS Code draws a
   terminal's own icon on its label's ::before, as for Claude Code's panel's terminal), with that image's width and size. */
function terminalTabs() {
  return [...document.querySelectorAll('.tabs-container .tab')].map((tab) => tab.querySelector('.monaco-icon-label.terminal-tab')).filter(Boolean).map((l) => {
    const b = getComputedStyle(l, '::before');
    return { shown: l.getClientRects().length > 0, image: b.backgroundImage, width: b.width, size: b.backgroundSize, uri: l.classList.contains('terminal-uri-icon') };
  });
}

/* In the workbench, for a failure's evidence: the style rules VS Code wrote for terminals' own icons, and what the
   terminal tabs' ::before draws instead (its content, font and classes). */
function iconRules() {
  const rules = [];
  for (const sheet of document.styleSheets) {
    let list = [];
    try { list = [...sheet.cssRules]; } catch (_) { list = []; }
    for (const r of list) if (/terminal-uri-icon|terminal-tab/.test(r.cssText)) rules.push(r.cssText.slice(0, 400));
  }
  const tabs = [...document.querySelectorAll('.tabs-container .monaco-icon-label.terminal-tab')].map((l) => {
    const b = getComputedStyle(l, '::before');
    return { classes: l.className, content: b.content, font: b.fontFamily, image: b.backgroundImage };
  });
  return { rules: rules.slice(0, 20), tabs };
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-page-menu.jsonl');
  const named = path.join(folder, FILE);
  const madeFile = !fs.existsSync(named);
  let id = '';
  try {
    if (madeFile) fs.writeFileSync(named, 'What is left.\n');
    await k.standIn('Stand-in page menu', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-page-menu]'))), 'the message goes to the stand-in program', sentIn(log));
    const web = f.locator(`#log .msg.reply a[href="${WEB}"]`).last();
    const file = f.locator(`#log .msg.reply a[href="${FILE}"], #log .msg.reply .file-link[data-path$="${FILE}"]`).last();
    await web.waitFor({ state: 'visible', timeout: 30000 }).catch(() => {});
    await file.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    if (!check(await web.count() > 0 && await file.count() > 0, 'the reply has a link to a web page and one to a file', await f.evaluate(() => document.getElementById('log').innerText.slice(-400)))) return;
    const done = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    check(!!done, 'the turn ends');

    /* Opens the menu by a right click on `what` at `position`, waits for `item` in it, and gives its groups; the menu
       stays open. */
    const menuOn = async (what, position, item) => {
      await f.evaluate(() => { const s = window.getSelection(); if (s) s.removeAllRanges(); });
      await what.click({ button: 'right', ...(position ? { position } : {}) });
      await page.locator(`${MENU} .action-label`, { hasText: item }).first().waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
      return page.locator(`${MENU} .actions-container > li`).evaluateAll(groupsOf);
    };
    /* Closes the menu and waits until VS Code has taken away both the menu and the layer it lays over the window to catch
       the pointer while a menu is open: a right click that lands on that layer only closes what is left of the menu. */
    const closeMenu = async () => {
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => ![...document.querySelectorAll('.context-view .monaco-menu, .context-view-block')].some((e) => e.getClientRects().length > 0),
        null, { timeout: 5000 }).catch(() => {});
    };

    for (const [name, idOf] of THEMES) {
      await theme(idOf);
      const kind = name === 'dark' ? 'vscode-dark' : 'vscode-light';
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
      const tag = `${name === 'dark' ? 'Dark' : 'Light'} Modern`;

      // PM1. On the conversation: Cut, Copy and Paste first, then the conversation's items in the panel's order.
      const box = await f.locator('#log').boundingBox();
      const onPage = await menuOn(f.locator('#log'), { x: 30, y: Math.max(10, Math.round((box ? box.height : 60) - 12)) }, 'Mark as Unread');
      check(onPage.length === 2 && onPage[0].join('|') === CLIPBOARD.join('|') && onPage[1].join('|') === SESSION.join('|'),
        `${tag}: a right click on the conversation shows Cut, Copy and Paste, then after a line Mark as Unread, Rename Conversation, Add to Group... and Fork Conversation, as Claude Code's panel has its session items under them`, onPage);
      const pageLook = { features: ['claude-page-menu-order'], part: EDITOR,
        expect: `A Claude Code chat tab in ${tag} with VS Code's context menu open over the conversation: Cut, Copy and Paste in the first group; under a line, Mark as Unread, Rename Conversation, Add to Group... and Fork Conversation, in that order. No group above Cut, and no item of the conversation's above the line.` };
      if (name === 'dark') await shot('claude-page-menu-01-page-dark', pageLook);
      else await shot('claude-page-menu-01-page-light', pageLook);
      await closeMenu();

      // PM2. On a link to a web page: its two items only.
      const onWeb = await menuOn(web, null, 'Copy Link');
      check(JSON.stringify(onWeb) === JSON.stringify([['Open in Integrated Browser', 'Copy Link']]),
        `${tag}: a right click on a link to a web page shows Open in Integrated Browser and Copy Link and nothing else, as Claude Code's panel has it`, onWeb);
      if (name === 'dark') {
        await shot('claude-page-menu-02-web-link-dark', { features: ['claude-page-menu-order'], part: EDITOR,
          expect: `The same tab in ${tag} with VS Code's context menu open on the link "notes" in the reply: two items, Open in Integrated Browser and Copy Link. No Cut, Copy or Paste, no Fork Conversation, Rename Conversation or Mark as Unread, and no line between groups.` });
      }
      await closeMenu();

      // PM3. On a link to a file: its two items only.
      const onFile = await menuOn(file, null, 'Copy Link');
      check(JSON.stringify(onFile) === JSON.stringify([['Reveal in Explorer View', 'Copy Link']]),
        `${tag}: a right click on a link to a file shows Reveal in Explorer View and Copy Link and nothing else, as Claude Code's panel has it`, onFile);
      if (name === 'light') {
        await shot('claude-page-menu-03-file-link-light', { features: ['claude-page-menu-order'], part: EDITOR,
          expect: `The same tab in ${tag} with VS Code's context menu open on the link "${FILE}" in the reply: two items, Reveal in Explorer View and Copy Link. No Cut, Copy or Paste, no item of the conversation's, and no line between groups.` });
      }
      await closeMenu();
    }

    // PM4. Open Claude Code in Terminal: the terminal's tab has Claude Code's logo.
    await k.setting('agentTower.chat.claude.channels', [...((await k.channels()) || []), HOLD]);
    const opened = await call(`const before = new Set(vscode.window.terminals);
      await vscode.commands.executeCommand("agentTower.chat.openClaudeInTerminal", { channel: arg });
      const made = vscode.window.terminals.filter((x) => !before.has(x));
      globalThis.__claudePageMenuTerminals = made;
      return made.map((x) => { const i = x.creationOptions && x.creationOptions.iconPath; return { name: x.name, icon: i && i.fsPath ? i.fsPath : i ? String(i) : null }; });`, HOLD.name);
    const ext = await call('return vscode.extensions.getExtension("xnervwang.agent-tower").extensionPath;');
    const logo = path.join(ext, 'chat', 'images', 'logos', 'claude.svg');
    /* VS Code writes a Windows drive letter in either case. */
    const same = (a, b) => (process.platform === 'win32' ? String(a).toLowerCase() === String(b).toLowerCase() : a === b);
    check(Array.isArray(opened) && opened.length === 1 && opened[0].name === 'Claude Code' && same(opened[0].icon, logo) && fs.existsSync(logo),
      'Open Claude Code in Terminal opens one terminal named Claude Code whose icon is Claude Code\'s logo packed with the extension', { opened, logo });
    const dyn = () => page.evaluate(() => [...document.styleSheets].flatMap((sh) => { try { return [...sh.cssRules]; } catch (_) { return []; } })
      .map((r) => r.cssText).filter((t) => /terminal-uri-icon-/.test(t)).map((t) => t.slice(0, 260)));
    const probe = async () => {
      const out = { rulesFirst: await dyn() };
      try {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('DOM.enable');
        await cdp.send('CSS.enable');
        const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
        const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '.tabs-container .tab .monaco-icon-label.terminal-tab' });
        const m = await cdp.send('CSS.getMatchedStylesForNode', { nodeId });
        const before = (m.pseudoElements || []).filter((x) => x.pseudoType === 'before').flatMap((x) => x.matches || []);
        out.cdp = before.map((x) => ({ sel: x.rule.selectorList.text.slice(0, 200), origin: x.rule.origin,
          props: x.rule.style.cssProperties.filter((c) => /^(background|background-image|content|display)$/.test(c.name)).map((c) => `${c.name}: ${c.value}${c.important ? ' !important' : ''}`) }))
          .filter((x) => x.props.length);
      } catch (e) { out.cdp = String(e && e.message); }
      for (const [tag, opts] of [['shell, focus', { location: { viewColumn: -2, preserveFocus: false } }], ['program, focus', { shellPath: process.execPath, shellArgs: HOLD.args, location: { viewColumn: -2, preserveFocus: false } }],
        ['program, beside', { shellPath: process.execPath, shellArgs: HOLD.args, location: { viewColumn: -2 } }]]) {
        await call(`const t = vscode.window.createTerminal({ name: arg[0], iconPath: vscode.Uri.file(arg[1]), isTransient: true, ...arg[2] }); t.show(false);
          (globalThis.__claudePageMenuTerminals = globalThis.__claudePageMenuTerminals || []).push(t); return true;`, [tag, logo, opts]);
        await page.waitForTimeout(1500);
        out[tag] = { tabs: await page.evaluate(terminalTabs), rules: await dyn() };
      }
      await call('await vscode.commands.executeCommand("workbench.action.focusFirstEditorGroup"); return true;');
      await page.waitForTimeout(800);
      await call('await vscode.commands.executeCommand("workbench.action.focusSecondEditorGroup"); return true;');
      await page.waitForTimeout(800);
      out.afterFocus = { tabs: await page.evaluate(terminalTabs), rules: await dyn() };
      return out;
    };
    const icon = await until(async () => (await page.evaluate(terminalTabs)).find((x) => x.shown && /claude\.svg/.test(x.image)) || null, 15000, 200);
    check(!!icon && icon.uri && icon.width === '16px' && icon.size === '16px', 'the terminal\'s tab draws that logo 16px wide, as the tab of Claude Code\'s panel\'s terminal does',
      icon || { tabs: await page.evaluate(terminalTabs), rules: await page.evaluate(iconRules), probe: await probe() });
    await shot('claude-page-menu-04-terminal-icon', { features: ['claude-terminal-icon'], part: EDITOR,
      expect: 'An editor tab beside the chat tab, holding a terminal: its icon is Claude Code\'s orange logo, the same as on the chat tab, not VS Code\'s terminal icon (a prompt sign in a square).' });
  } finally {
    await call('for (const x of globalThis.__claudePageMenuTerminals || []) x.dispose(); delete globalThis.__claudePageMenuTerminals; return true;').catch(() => {});
    await page.keyboard.press('Escape').catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    if (madeFile) { try { fs.unlinkSync(named); } catch (_) { /* already gone */ } }
  }
}

module.exports = { run, groupsOf, terminalTabs, iconRules };
