// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Find in session on a Claude Code conversation's page, for test/vscode/chat/run.js: Ctrl+F (Cmd+F on macOS) opens the
 * page's own bar (chat/media/claude-find.js) and not VS Code's find box, both with the keyboard in the page and with it
 * on the tab's title, where the key reaches VS Code and Find in Conversation passes it to the page
 * (agentTower.chat.findBarTabInFront). Words typed count their matches ("1 of N") and Esc closes the bar. The
 * conversation is a new Claude Code one, Claude Code's channel the stand-in claude program while the step runs
 * (lib/claude-program.js), with a made-up turn posted to its page the way the extension posts one; no message is sent
 * to the program. VS Code's find box, opened once by its own command, shows the selector
 * the checks read is the box's. Then a turn that calls an MCP tool: while its Request is folded the bar does not look
 * in the call's input, as Claude Code's panel draws none there, and going to the result's match opens the row and
 * leaves Request folded; with Request open the input counts too.
 */
const path = require('path');
const vm = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'src', 'ui', 'view-model.js'));
const { helpers } = require('./window');
const { withClaudeProgram } = require('./claude-program');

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

/* A word of an MCP call's input, of its result and of the reply after it, and not of the message. */
const MCP_WORD = 'pear';
/* The view of a Claude Code conversation with one turn that calls an MCP tool, with MCP_WORD in its input and in its
   result, and then replies with it. */
function mcpViewOf(now) {
  const at = (s) => now - 30000 + s * 1000;
  const events = [
    { type: 'userMessage', text: 'What does the importer say about the tart?', at: at(1) },
    { type: 'turnStart', turnId: 'cf2', at: at(1) },
    { type: 'toolCall', id: 'toolu_cf2', name: 'mcp__importer__import_details', input: { query: `${MCP_WORD} tart` }, at: at(2) },
    { type: 'toolResult', id: 'toolu_cf2', content: `one ${MCP_WORD} found`, isError: false, at: at(3) },
    { type: 'text', delta: `The ${MCP_WORD} is ripe.`, at: at(4) },
    { type: 'turnEnd', turnId: 'cf2', reason: 'endTurn', at: at(5) },
  ];
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduceAll(events, s, now);
  return vm.toView(s);
}

/* The MCP call's row as the page draws it: whether it is open, Request's state ('true' or 'false' while it shows, ''
   while it does not), whether the input's box shows, and where the bar's current match is ('in' the input, 'out' the
   result, 'reply', or '' with none). */
function readMcp() {
  const row = document.querySelector('#log .tool.mcp-row');
  const req = row ? row.querySelector('.tool-request') : null;
  const inRow = row ? row.querySelector('.tool-in') : null;
  let now = '';
  const h = window.CSS && CSS.highlights ? CSS.highlights.get('claude-found-now') : null;
  if (h) {
    for (const r of h) {
      const n = r.startContainer;
      const e = n && n.nodeType === 1 ? n : n && n.parentElement;
      now = !e ? '' : e.closest('.tool-in') ? 'in' : e.closest('.tool-out') ? 'out' : e.closest('.tool') ? 'call' : 'reply';
      break;
    }
  }
  return { made: !!row, open: !!row && row.classList.contains('open'), request: req && !req.hidden ? req.getAttribute('aria-expanded') || '' : '',
    inShown: !!inRow && !inRow.hidden && inRow.getClientRects().length > 0, now };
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
async function steps(t) {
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
  /* The page's box is there before its scripts have run, and the bar once they have. */
  const first = await until(async () => { const b = await chat.evaluate(readBar); return b.made ? b : null; }, 30000) || await chat.evaluate(readBar);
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
  /* Where Claude Code finds no sign-in, the page is its sign-in page over the conversation, as its panel's is: its
     Cancel shows the conversation. The stand-in's channel decides the sign-in itself, so with it none shows. */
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
      expect: `A Claude Code conversation in a tab: the message "Where did I leave the ${WORD}?" and its reply. Under the tab's title, above the conversation and at its right, a row with round corners: a magnifier, the field holding "${OTHER}", the count "1 of 1", up and down arrows and a close button. The word "${OTHER}" in the reply is lit in the button colour as the current match. No VS Code find box over the page. On top of the message box, joined to it, an amber line saying the folder is not trusted, with a Review trust button and a close button, only when Claude Code asked about the folder and the step answered Cancel; in a run where an earlier step trusted the folder, no such line. No sign-in page over the conversation and no sign-in card above the message box: the step put the sign-in page away with its Cancel.` });
    await closeIt("with the keyboard on the tab's title");
  }

  // F3. An MCP call's input folded under Request is not looked in, as Claude Code's panel draws none there; with
  // Request open, it is.
  await chat.evaluate((v) => window.postMessage({ type: 'reset', items: v.items, head: v.head, now: Date.now() }, '*'), mcpViewOf(Date.now()));
  const mcp = () => chat.evaluate(readMcp);
  const folded = await until(async () => { const r = await mcp(); return r.made && r.request === 'false' && !r.inShown ? r : null; }, 10000);
  if (check(!!folded, "the page draws the MCP call's row, its Request folded and its input not shown", folded || await mcp())) {
    const typeWord = async () => {
      await chat.focus('#input').catch(() => {});
      await page.keyboard.press(FIND_KEY);
      const open = await until(async () => { const b = await chat.evaluate(readBar); return b.open ? b : null; }, 5000);
      if (open) await page.keyboard.type(MCP_WORD);
      return open;
    };
    /* Goes once round the bar's matches with Enter: where each is ('in' the input, 'out' the result, 'call' the row's
       title line, 'reply'), from the current one on; with the row of the match in the result as it was there. */
    const round = async () => {
      const total = Number((/ of (\d+)$/.exec((await chat.evaluate(readBar)).count) || [])[1]) || 0;
      const seen = [];
      let atOut = null;
      for (let i = 0; i < total; i++) {
        const before = (await chat.evaluate(readBar)).count;
        const r = await mcp();
        seen.push(r.now);
        if (r.now === 'out' && !atOut) atOut = r;
        if (i === total - 1) break;
        await page.keyboard.press('Enter');
        await until(async () => ((await chat.evaluate(readBar)).count !== before) || null, 3000);
      }
      return { total, seen, atOut };
    };
    await typeWord();
    const counted = await until(async () => { const b = await chat.evaluate(readBar); return b.words === MCP_WORD && /^\d+ of \d+$/.test(b.count) ? b : null; }, 5000);
    const shut = counted ? await round() : { total: 0, seen: [], atOut: null };
    check(shut.total > 0 && !shut.seen.includes('in') && shut.seen.includes('out') && shut.seen.includes('reply'),
      `with Request folded, "${MCP_WORD}" is found in the call's result and in the reply, and none of its matches is in the call's input`, { bar: counted || await chat.evaluate(readBar), shut });
    const atOut = shut.atOut;
    check(!!atOut && atOut.open && atOut.request === 'false' && !atOut.inShown,
      "going to the result's match opens the row with its result in sight, and Request stays folded", atOut);
    /* Back to the result's match for the picture. */
    for (let i = 0; i < shut.total && (await mcp()).now !== 'out'; i++) {
      const before = (await chat.evaluate(readBar)).count;
      await page.keyboard.press('Enter');
      await until(async () => ((await chat.evaluate(readBar)).count !== before) || null, 3000);
    }
    if ((await mcp()).now === 'out') {
      await shot('claude-find-02-folded-request', { features: ['claude-find-folded-request'], part: EDITOR,
        expect: `A Claude Code conversation in a tab: the message "What does the importer say about the tart?", then the row of a call of the importer MCP server's import_details tool, open: its title line "Importer MCP · import details ${MCP_WORD} tart" with "Request" and a caret pointing to the side at its right end (folded), and under it only the call's result "OUT one ${MCP_WORD} found", its "${MCP_WORD}" lit in the button colour as the current match; no IN box with the call's input. After it the reply "The ${MCP_WORD} is ripe.". The other two "${MCP_WORD}"s, in the title line and in the reply, lit in the paler colour of the other matches. At the top right the find bar holding "${MCP_WORD}" with the count "N of ${shut.total}".` });
    }
    await closeIt('the MCP call');
    // F4. With Request open the input is looked in too.
    await chat.locator('#log .tool.mcp-row .tool-request').first().click().catch(() => {});
    const opened = await until(async () => { const r = await mcp(); return r.request === 'true' && r.inShown ? r : null; }, 5000);
    check(!!opened, "a click on Request shows the call's input under the row", opened || await mcp());
    await typeWord();
    const recounted = await until(async () => { const b = await chat.evaluate(readBar); return b.words === MCP_WORD && new RegExp(`^\\d+ of ${shut.total + 1}$`).test(b.count) ? b : null; }, 5000);
    const open = recounted ? await round() : { total: 0, seen: [] };
    check(!!recounted && open.seen.includes('in'), `with Request open, "${MCP_WORD}" is found in the call's input too: one match more, ${shut.total + 1}`, { bar: recounted || await chat.evaluate(readBar), open });
    await closeIt('the MCP call with Request open');
  }
  await call('return vscode.commands.executeCommand("workbench.action.closeActiveEditor");').catch(() => {});
}

/* The steps with the stand-in claude program as Claude Code's channel: a new Claude Code conversation opens no tab
   while no program is found (lib/claude-program.js). */
const run = (t) => withClaudeProgram(t, () => steps(t));

module.exports = { run, viewOf, mcpViewOf, readBar, readMcp };
