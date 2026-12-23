// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The right-click menu of a Claude Code page as Claude Code's panel has it, for test/vscode/chat/run.js on the stand-in
 * claude program (helper/stand-in-turns/claude-page-menu.js), in Dark Modern and in Light Modern:
 *
 *   page        on the conversation: VS Code's Cut, Copy and Paste, then a line between groups, then Mark Session as
 *               Unread, Rename Session Tab, Add Session Tab to Group and Fork Conversation
 *   web link    on a link to a web page: Open in Integrated Browser and Copy Link, and nothing else (no Cut, Copy and
 *               Paste, no item of the conversation's)
 *   file link   on a link to a file: Reveal in Explorer View and Copy Link, and nothing else
 *   words       on words selected in a reply: Cut, Copy and Paste, then Quote Reply Text (and Ask Side Question About
 *               Reply Text where the engine asks side questions), then the conversation's items
 *
 * and the terminal that Open Claude Code in Terminal starts, on a channel whose program waits, with Claude Code's logo
 * on its tab as on the panel's terminal (src/host/claude-terminal.js): in Dark Modern and the two high contrast themes,
 * and in Light Modern where VS Code's style sheet of the file icon theme comes before its sheet of terminals' icons, as
 * on the panel's terminal (the first start of a new profile has them the other way round, see sheetOrder). The menu is
 * read where VS Code draws it, with the lines between its groups. The theme, the channel setting, the file the reply
 * names and the terminal are put back.
 */
const fs = require('fs');
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { FILE, WEB, REPLY } = require('../helper/stand-in-turns/claude-page-menu');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:claude-page-menu] Where are the notes?';
const THEMES = Object.freeze([['dark', 'Default Dark Modern'], ['light', 'Default Light Modern']]);
/* The themes in which the terminal's tab is checked after Dark Modern, each with its name, its id and the workbench's
   class. */
const OTHER_THEMES = Object.freeze([['Light Modern', 'Default Light Modern', 'vs'], ['High Contrast', 'Default High Contrast', 'hc-black'],
  ['High Contrast Light', 'Default High Contrast Light', 'hc-light']]);
const CLIPBOARD = ['Cut', 'Copy', 'Paste'];
const SESSION = ['Mark Session as Unread', 'Rename Session Tab', 'Add Session Tab to Group', 'Fork Conversation'];
/* The items for words selected in a reply, and the reply's last paragraph, words with no link in them, to select. */
const REPLY_ITEMS = ['Quote Reply Text', 'Ask Side Question About Reply Text'];
const WORDS = REPLY.split('\n').pop();
const MENU = '.context-view .monaco-menu';
/* A length VS Code computes as 16px, within half a pixel: a window zoomed out, as a small one is, gives 15.9975px. */
const sixteen = (css) => Math.abs(parseFloat(css) - 16) <= 0.5;
/* A channel whose program waits until it is stopped, so that the terminal it runs in stays open to be looked at. */
const HOLD = Object.freeze({ name: 'Stand-in hold', program: process.execPath, args: ['-e', 'setInterval(() => {}, 60000)'], env: {} });

/* In the workbench: for each group of the shown menu, the words of its items in order. */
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

/* In the workbench: the editor tabs of terminals: for each, whether it is shown and the image its icon draws (VS Code
   draws a terminal's own icon on its label's ::before, as for Claude Code's panel's terminal), with that image's width
   and size. */
function terminalTabs() {
  return [...document.querySelectorAll('.tabs-container .tab')].map((tab) => tab.querySelector('.monaco-icon-label.terminal-tab')).filter(Boolean).map((l) => {
    const b = getComputedStyle(l, '::before');
    return { shown: l.getClientRects().length > 0, image: b.backgroundImage, width: b.width, size: b.backgroundSize, uri: l.classList.contains('terminal-uri-icon') };
  });
}

/* In the workbench: where in the document's head VS Code's style sheet of the file icon theme is, and its sheet of the
   rules for terminals' own icons on their editor tabs, -1 for one not there. VS Code makes the first as it first applies
   a file icon theme, which a window does at once from what it kept of the theme and the first start of a new profile
   only once the theme's extension is read, and the second as its terminals start; in a light theme the file icon
   theme's rule for its light icons (.vs .show-file-icons .file-icon::before) is as specific as the terminals' rule, and
   the later of the two wins. */
function sheetOrder() {
  const head = [...document.head.children];
  return { fileIcons: head.findIndex((e) => e.classList.contains('contributedFileIconTheme')),
    terminals: head.findIndex((e) => e.tagName === 'STYLE' && /\.terminal-tab\.terminal-uri-icon-/.test(e.textContent || '')) };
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
    /* Retry a right click once, with the page's editor focused again, when it opens no menu at all: a menu closes as it
       opens when the window or the page loses the focus meanwhile (another part of the window took it, seen in macOS's
       virtual machines, the window having the focus again by the time this looks), and a click can land on the layer
       VS Code still has over the window for the previous menu. "No menu" means none even in the snapshot taken after
       the wait, not a menu that only came late; a menu that never opens fails on the second click as well. Any other
       result is taken as it is. The window's state is written to the log. */
    const menuOn = async (what, position, item) => {
      for (let i = 0; i < 2; i++) {
        await f.evaluate(() => { const s = window.getSelection(); if (s) s.removeAllRanges(); });
        await what.click({ button: 'right', ...(position ? { position } : {}) });
        const shown = await page.locator(`${MENU} .action-label`, { hasText: item }).first().waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false);
        if (shown || i) break;
        const at = await page.evaluate(() => ({ focused: document.hasFocus(), layer: [...document.querySelectorAll('.context-view-block')].some((e) => e.getClientRects().length > 0),
          menus: document.querySelectorAll('.context-view .monaco-menu').length, theme: document.querySelector('.monaco-workbench').className.split(/\s+/).filter((c) => /^(vs|vs-dark|hc-black|hc-light)$/.test(c)).join(' '),
          active: document.activeElement ? `${document.activeElement.tagName.toLowerCase()}.${String(document.activeElement.className || '').trim().split(/\s+/).slice(0, 3).join('.')}` : '' }));
        console.log(`  note  claude-page-menu: a right click for "${item}" opened no menu; the window then: ${JSON.stringify(at)}`);
        await closeMenu();
        await call('await vscode.commands.executeCommand("workbench.action.focusActiveEditorGroup"); return true;').catch(() => {});
      }
      return page.locator(`${MENU} .actions-container > li`).evaluateAll(groupsOf);
    };
    /* Closes the menu and waits until VS Code has removed both the menu and its overlay on the window to catch the
       pointer while a menu is open: a right click that lands on that layer only closes what is left of the menu. */
    const closeMenu = async () => {
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => ![...document.querySelectorAll('.context-view .monaco-menu, .context-view-block')].some((e) => e.getClientRects().length > 0),
        null, { timeout: 5000 }).catch(() => {});
    };

    for (const [name, idOf] of THEMES) {
      await theme(idOf);
      const kind = name === 'dark' ? 'vscode-dark' : 'vscode-light';
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
      /* The workbench in the theme too, before the first right click in it. */
      await until(async () => (await page.evaluate((x) => document.querySelector('.monaco-workbench').classList.contains(x), name === 'dark' ? 'vs-dark' : 'vs')) || null, 15000, 200);
      const tag = `${name === 'dark' ? 'Dark' : 'Light'} Modern`;

      // PM1. On the conversation: Cut, Copy and Paste first, then the conversation's items in the panel's order.
      const box = await f.locator('#log').boundingBox();
      const onPage = await menuOn(f.locator('#log'), { x: 30, y: Math.max(10, Math.round((box ? box.height : 60) - 12)) }, 'Mark Session as Unread');
      check(onPage.length === 2 && onPage[0].join('|') === CLIPBOARD.join('|') && onPage[1].join('|') === SESSION.join('|'),
        `${tag}: a right click on the conversation shows Cut, Copy and Paste, then after a line Mark Session as Unread, Rename Session Tab, Add Session Tab to Group and Fork Conversation`, onPage);
      const pageLook = { features: ['claude-page-menu-order'], part: EDITOR,
        expect: `A Claude Code chat tab in ${tag} with VS Code's context menu open over the conversation: Cut, Copy and Paste in the first group; under a line, Mark Session as Unread, Rename Session Tab, Add Session Tab to Group and Fork Conversation, in that order. No group above Cut, and no item of the conversation's above the line.` };
      if (name === 'dark') await shot('claude-page-menu-01-page-dark', pageLook);
      else await shot('claude-page-menu-01-page-light', pageLook);
      await closeMenu();

      // PM2. On a link to a web page: its two items only.
      const onWeb = await menuOn(web, null, 'Copy Link');
      check(JSON.stringify(onWeb) === JSON.stringify([['Open in Integrated Browser', 'Copy Link']]),
        `${tag}: a right click on a link to a web page shows Open in Integrated Browser and Copy Link and nothing else, as Claude Code's panel has it`, onWeb);
      if (name === 'dark') {
        await shot('claude-page-menu-02-web-link-dark', { features: ['claude-page-menu-order'], part: EDITOR,
          expect: `The same tab in ${tag} with VS Code's context menu open on the link "notes" in the reply: two items, Open in Integrated Browser and Copy Link. No Cut, Copy or Paste, no Fork Conversation, Rename Session Tab or Mark Session as Unread, and no line between groups.` });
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

      // PM5. On words selected in a reply: Cut, Copy and Paste, then Quote Reply Text (with Ask Side Question About
      // Reply Text where the engine asks side questions), then the conversation's items, as Claude Code's panel has its
      // 6_claude group between them.
      const at = await f.evaluate((words) => {
        const p = [...document.querySelectorAll('#log .msg.reply p')].filter((x) => x.textContent.trim() === words).pop();
        if (!p) return null;
        const r = document.createRange();
        r.selectNodeContents(p);
        const s = window.getSelection();
        s.removeAllRanges();
        s.addRange(r);
        const b = r.getBoundingClientRect();
        return { x: Math.round(b.left + Math.min(12, b.width / 2)), y: Math.round(b.top + b.height / 2), words: String(s).trim() };
      }, WORDS);
      const frame = at ? await (await f.frameElement()).boundingBox() : null;
      if (frame) await page.mouse.click(frame.x + at.x, frame.y + at.y, { button: 'right' });
      await page.locator(`${MENU} .action-label`, { hasText: 'Quote Reply Text' }).first().waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
      const onWords = await page.locator(`${MENU} .actions-container > li`).evaluateAll(groupsOf);
      check(!!at && at.words === WORDS && onWords.length === 3 && onWords[0].join('|') === CLIPBOARD.join('|') && onWords[1][0] === 'Quote Reply Text'
        && onWords[1].every((w) => REPLY_ITEMS.includes(w)) && onWords[2].join('|') === SESSION.join('|'),
      `${tag}: a right click on words selected in a reply shows Cut, Copy and Paste, then, after a separator, Quote Reply Text, then after another separator the conversation's items, as Claude Code's panel has its reply items between them`, { at, onWords });
      if (name === 'dark') {
        await shot('claude-page-menu-05-words-dark', { features: ['claude-page-menu-words'], part: EDITOR,
          expect: `The same tab in ${tag} with the words "${WORDS}" of the reply selected and VS Code's context menu open on them: Cut, Copy and Paste; under a line, Quote Reply Text (and Ask Side Question About Reply Text when it is there); under another line, Mark Session as Unread, Rename Session Tab, Add Session Tab to Group and Fork Conversation. Not: Quote Reply Text above Cut.` });
      }
      await closeMenu();
      await f.evaluate(() => { const s = window.getSelection(); if (s) s.removeAllRanges(); });
    }

    // PM4. Open Claude Code in Terminal: the terminal's tab has Claude Code's logo, in Dark Modern and the high contrast
    // themes; in Light Modern where VS Code's two style sheets are in the order that lets it, as on the tab of Claude
    // Code's panel's terminal (sheetOrder).
    await theme('Default Dark Modern');
    await until(async () => (await f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);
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
    const icon = await until(async () => (await page.evaluate(terminalTabs)).find((x) => x.shown && /claude\.svg/.test(x.image)) || null, 15000, 200);
    check(!!icon && icon.uri && sixteen(icon.width) && sixteen(icon.size), 'Dark Modern: the terminal\'s tab draws that logo 16px wide, as the tab of the terminal of Claude Code\'s panel does',
      icon || { tabs: await page.evaluate(terminalTabs), rules: await page.evaluate(iconRules) });
    await shot('claude-page-menu-04-terminal-icon', { features: ['claude-terminal-icon'], part: EDITOR,
      expect: 'In Dark Modern, an editor tab beside the chat tab, holding a terminal: its icon is Claude Code\'s orange logo, the same as on the chat tab, not VS Code\'s terminal icon (a prompt sign in a square).' });
    for (const [tag, idOf, kind] of OTHER_THEMES) {
      await theme(idOf);
      await until(async () => (await page.evaluate((x) => document.querySelector('.monaco-workbench').classList.contains(x), kind)) || null, 15000, 200);
      const order = await page.evaluate(sheetOrder);
      const drawn = await until(async () => (await page.evaluate(terminalTabs)).find((x) => x.shown && /claude\.svg/.test(x.image)) || null, 3000, 200);
      if (kind !== 'vs') {
        check(!!drawn && sixteen(drawn.width) && sixteen(drawn.size), `${tag}: the terminal's tab draws that logo 16px wide, as the tab of the terminal of Claude Code's panel does`,
          drawn || { tabs: await page.evaluate(terminalTabs), order, rules: await page.evaluate(iconRules) });
      } else {
        check(order.fileIcons >= 0 && order.terminals >= 0 && !!drawn === order.fileIcons < order.terminals,
          `${tag}: the terminal's tab draws that logo when VS Code's style sheet of the file icon theme comes before its sheet of terminals' icons, and the theme's light file icon otherwise, as on the tab of Claude Code's panel's terminal in the same window`,
          { drawn, order, tabs: await page.evaluate(terminalTabs) });
        console.log(`  note  ${tag}: the file icon theme's style sheet is ${order.fileIcons < order.terminals ? 'before' : 'after'} the terminals' (the window's ${order.fileIcons < order.terminals ? 'icon theme came from a start before' : 'first start'}): the tab draws ${drawn ? 'the logo' : 'the light file icon'}`);
      }
      if (kind === 'hc-light') {
        await shot('claude-page-menu-06-terminal-icon-hc-light', { features: ['claude-terminal-icon-themes'], part: EDITOR,
          expect: 'In Default High Contrast Light, the terminal\'s editor tab beside the chat tab: its icon is Claude Code\'s orange logo, not VS Code\'s terminal icon and not a file icon (lines of text).' });
      }
    }
  } finally {
    await call('for (const x of globalThis.__claudePageMenuTerminals || []) x.dispose(); delete globalThis.__claudePageMenuTerminals; return true;').catch(() => {});
    await page.keyboard.press('Escape').catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    if (madeFile) { try { fs.unlinkSync(named); } catch (_) { /* already gone */ } }
  }
}

module.exports = { run, groupsOf, terminalTabs, iconRules, sheetOrder };
