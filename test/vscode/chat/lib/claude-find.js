// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Find in session on a Claude Code conversation's page, for test/vscode/chat/run.js: Ctrl+F (Cmd+F on macOS) opens the
 * page's own bar (chat/media/claude-find.js) and not VS Code's find box, both with the keyboard in the page and with it
 * on the tab's title, where the key reaches VS Code and Find in Conversation passes it to the page
 * (agentTower.chat.findBarTabInFront). Words typed count their matches ("1 of N") and Esc closes the bar. The
 * conversation is a new Claude Code one, which needs no program before its first message, with a made-up turn posted
 * to its page the way the extension posts one. VS Code's find box, opened once by its own command, shows the selector
 * the checks read is the box's.
 */
const path = require('path');
const vm = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'src', 'ui', 'view-model.js'));
const { helpers } = require('./window');

const WORD = 'needle';
/* A word of the reply the second search types over the first one's, which the bar keeps and selects when it opens again. */
const OTHER = 'drawer';
const EDITOR = '#workbench\\.parts\\.editor';
/* VS Code's find box over a webview, shown: its part inside the wrapper is `visible` then. It sits in the webview's
   container, outside the editor part's element. */
const VSCODE_FIND = '.simple-find-part-wrapper .simple-find-part.visible';
const TRUST = 'Trust this folder in Claude Code?';
const FIND_KEY = process.platform === 'darwin' ? 'Meta+F' : 'Control+F';

/* The view of a Claude Code conversation with one turn in which WORD comes up three times. */
function viewOf(now) {
  const at = (s) => now - 60000 + s * 1000;
  const events = [
    { type: 'userMessage', text: `Where did I leave the ${WORD}?`, at: at(1) },
    { type: 'turnStart', turnId: 'cf1', at: at(1) },
    { type: 'text', delta: `The ${WORD} is in the second drawer, and a spare ${WORD} is under the desk.`, at: at(2) },
    { type: 'turnEnd', turnId: 'cf1', reason: 'endTurn', at: at(3) },
  ];
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduceAll(events, s, now);
  return vm.toView(s);
}

/* What the page shows of its find bar and where its keyboard is. */
function readBar() {
  const bar = document.getElementById('claudeFind');
  const field = bar ? bar.querySelector('input') : null;
  const count = bar ? bar.querySelector('.cf-count') : null;
  return { agent: document.body.dataset.agent || '', made: !!bar, open: !!bar && !bar.hidden && bar.getBoundingClientRect().height > 0,
    words: field ? field.value : '', count: count ? count.textContent.trim() : '', inField: !!field && document.activeElement === field,
    focused: document.hasFocus(), placeholder: field ? field.placeholder : '' };
}

/* t: { page, call, ext, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith } = t;
  const { viaUi } = helpers(call);
  /* The step before may have just reloaded the window: a moment after it starts, Agent Tower opens again the chat tabs
     VS Code did not restore, which would put one of them in front of the conversation this step opens. */
  if (ext) await ext('return api.test.startTabs ? api.test.startTabs() : true;', undefined, 60000).catch(() => null);
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  const activeId = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
  await call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");').catch(() => {});
  const id = await until(async () => (await activeId()) || null, 30000);
  if (!check(!!id, 'a new Claude Code conversation opens in a tab')) return;
  const chat = await frameWith(page, '#input', 30000, id);
  if (!check(!!chat, 'its page loads')) return;
  const first = await chat.evaluate(readBar);
  if (!check(first.agent === 'Claude Code' && first.made && !first.open, 'it is a Claude Code page with its find bar made and closed', first)) return;
  /* With the page up its program would start, and VS Code's modal box first asks whether Claude Code trusts the folder,
     which the run's own home folder has no record of: Cancel, so that nothing starts and the box is out of the way. */
  const trustBox = page.locator('.monaco-dialog-box', { hasText: TRUST });
  if (await until(async () => ((await trustBox.count()) > 0) || null, 20000)) {
    await trustBox.locator('.monaco-button', { hasText: 'Cancel' }).first().click();
    check(!!await until(async () => ((await trustBox.count()) === 0) || null, 5000), "Cancel puts Claude Code's question about the folder away", await trustBox.count());
  } else {
    console.log("  note  Claude Code did not ask whether it trusts the folder here");
  }
  /* No program is signed in here, so the page is Claude Code's sign-in page over the conversation, as its panel's is:
     its Cancel shows the conversation. */
  const signInCancel = chat.locator('#clSignIn:not([hidden]) .signin-button', { hasText: 'Cancel' });
  if (await until(async () => ((await signInCancel.count()) > 0) || null, 20000)) {
    await signInCancel.first().click();
    check(!!await until(() => chat.evaluate(() => { const b = document.getElementById('clSignIn'); return !b || b.hidden; }), 5000), "Cancel puts Claude Code's sign-in page away");
  }
  await chat.evaluate((v) => window.postMessage({ type: 'reset', items: v.items, head: v.head, now: Date.now() }, '*'), viewOf(Date.now()));
  const drawn = await until(() => chat.evaluate((w) => { const n = (document.getElementById('log').textContent.match(new RegExp(w, 'g')) || []).length; return n >= 3 ? n : null; }, WORD), 10000);
  if (!check(!!drawn, `the page draws the turn, "${WORD}" in its message and reply`, drawn)) return;
  const vscodeFind = () => page.locator(VSCODE_FIND).count();

  /* VS Code's own command opens its box over the page: what the checks below look for when they say it is not there. */
  const ran = await call('await vscode.commands.executeCommand("editor.action.webvieweditor.showFind"); return true;').catch((e) => String((e && e.message) || e));
  const boxShown = await until(async () => ((await vscodeFind()) > 0) || null, 5000);
  check(!!boxShown, "VS Code's find box, opened by its own command, is the element the checks read", { ran, found: await vscodeFind(),
    finds: await page.evaluate(() => [...document.querySelectorAll('[class*="find-part"]')].map((e) => String(e.className))) });
  await call('await vscode.commands.executeCommand("editor.action.webvieweditor.hideFind"); return true;').catch(() => {});
  check(!!await until(async () => ((await vscodeFind()) === 0) || null, 5000), 'and it closes again', await vscodeFind());

  /* Opens the bar with `press` and types `word` into it; `where` names where the keyboard was. */
  const findOnce = async (where, press, word) => {
    await press();
    const open = await until(async () => { const b = await chat.evaluate(readBar); return b.open ? b : null; }, 5000);
    check(!!open && open.placeholder === 'Find in session', `${where}: Ctrl+F opens the page's Find in session bar`, open || await chat.evaluate(readBar));
    await sleep(500);
    check((await vscodeFind()) === 0, `${where}: and VS Code's find box does not open`, await vscodeFind());
    if (!open) return null;
    await page.keyboard.type(word);
    const counted = await until(async () => { const b = await chat.evaluate(readBar); return b.words === word && /^1 of [1-9]\d*$/.test(b.count) ? b : null; }, 5000);
    check(!!counted && counted.inField, `${where}: the words typed go into its field and the count says 1 of N`, counted || await chat.evaluate(readBar));
    return counted;
  };
  const closeIt = async (where) => {
    await page.keyboard.press('Escape');
    const closed = await until(async () => { const b = await chat.evaluate(readBar); return b.open ? null : b; }, 5000);
    check(!!closed, `${where}: Esc closes the bar`, closed || await chat.evaluate(readBar));
  };

  // F1. The keyboard in the page: the page takes the key before VS Code hears of it.
  await chat.click('#log').catch(() => {});
  const inPage = await chat.evaluate(readBar);
  check(inPage.focused, 'a click into the log gives the page the keyboard', inPage);
  if (await findOnce('with the keyboard in the page', () => page.keyboard.press(FIND_KEY), WORD)) await closeIt('with the keyboard in the page');

  // F2. The keyboard on the tab's title: the key reaches VS Code, whose Find in Conversation passes it to the page.
  /* A click on the tab gives the page the keyboard again; the tab itself focused, as from the keyboard, leaves it out. */
  await page.locator(`${EDITOR} .tabs-container .tab.active`).first().focus();
  await sleep(500);
  const onTitle = await chat.evaluate(readBar);
  check(!onTitle.focused, "with the tab's title focused, the page has not the keyboard", onTitle);
  const counted = await findOnce("with the keyboard on the tab's title", () => viaUi('agentTower.chat.findInConversation', () => page.keyboard.press(FIND_KEY)), OTHER);
  if (counted) {
    await shot('claude-find-01-bar', { features: ['claude find'], part: EDITOR,
      expect: `A Claude Code conversation in a tab: the message "Where did I leave the ${WORD}?" and its reply. Under the tab's title, above the conversation and at its right, a row with round corners: a magnifier, the field holding "${OTHER}", the count "1 of 1", up and down arrows and a close button. The word "${OTHER}" in the reply is lit in the button colour as the current match. No VS Code find box over the page. Under the reply, a yellow line saying the folder is not trusted only when Claude Code asked about the folder and the step answered Cancel; in a run where an earlier step trusted the folder, no such line. No sign-in page over the conversation and no sign-in card above the message box: the step put the sign-in page away with its Cancel.` });
    await closeIt("with the keyboard on the tab's title");
  }
  await call('return vscode.commands.executeCommand("workbench.action.closeActiveEditor");').catch(() => {});
}

module.exports = { run, viewOf, readBar };
