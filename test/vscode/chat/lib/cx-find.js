// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Find in session on a Codex conversation's page, for test/vscode/chat/run.js, as on a Claude Code or an OpenCode page
 * (lib/claude-find.js, lib/opencode-find.js): Ctrl+F (Cmd+F on macOS) opens the page's own bar (chat/media/claude-find.js)
 * and not VS Code's find box, neither Codex's chrome taking the key, both with the keyboard in the page and with it on
 * the tab's title, where Find in Conversation passes the key to the page. Words typed count their matches ("1 of N"),
 * the matches are lit and Esc closes the bar. The conversation is a new Codex conversation on the stand-in app-server
 * (lib/cx-timeline-rows.js), with a made-up turn posted to its page the way the extension posts one.
 */
const { readBar } = require('./claude-find');
const { readLights } = require('./opencode-find');
const { helpers } = require('./window');
const cx = require('./cx-timeline-rows');
const { ownTabsClosed } = require('./own-tabs');

const WORD = 'lantern';
/* A word of the reply that comes up once, typed with the keyboard on the tab's title. */
const OTHER = 'cellar';
const EDITOR = '#workbench\\.parts\\.editor';
const VSCODE_FIND = '.simple-find-part-wrapper .simple-find-part.visible';
const FIND_KEY = process.platform === 'darwin' ? 'Meta+F' : 'Control+F';

/* The view of a Codex conversation with one turn in which WORD comes up three times. */
function viewOf(now) {
  const at = (s) => now - 60000 + s * 1000;
  return cx.viewOf([
    { type: 'userMessage', text: `Where is the ${WORD}?`, at: at(1) },
    { type: 'turnStart', turnId: 'cf1', at: at(1) },
    { type: 'text', delta: `The ${WORD} hangs in the ${OTHER}, beside an old ${WORD} that no longer works.`, at: at(2) },
    { type: 'turnEnd', turnId: 'cf1', reason: 'endTurn', at: at(3) },
  ], now);
}

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  const { viaUi } = helpers(call);
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  try {
    const activeId = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
    const opened = await cx.codexPage(t);
    const id = opened ? await until(async () => (await activeId()) || null, 30000) : null;
    if (!check(!!opened && !!id, 'a new Codex conversation on the stand-in app-server opens in a tab')) return;
    const chat = await frameWith(page, 'body[data-agent="Codex"] #input', 30000, id);
    if (!check(!!chat, 'its page loads')) return;
    const first = await chat.evaluate(readBar);
    if (!check(first.agent === 'Codex' && first.made && !first.open, 'it is a Codex page with its find bar made and closed', first)) return;
    await chat.evaluate((v) => window.postMessage({ type: 'reset', items: v.items, head: v.head, now: Date.now() }, '*'), viewOf(Date.now()));
    const drawn = await until(() => chat.evaluate((w) => { const n = (document.getElementById('log').textContent.match(new RegExp(w, 'g')) || []).length; return n >= 3 ? n : null; }, WORD), 10000);
    if (!check(!!drawn, `the page draws the turn, "${WORD}" in its message and reply`, drawn)) return;
    const vscodeFind = () => page.locator(VSCODE_FIND).count();

    /* Opens the bar with `press` and types `word` into it, `count` the matches it has; `where` names where the keyboard was. */
    const findOnce = async (where, press, word, count) => {
      await press();
      const open = await until(async () => { const b = await chat.evaluate(readBar); return b.open ? b : null; }, 5000);
      check(!!open && open.placeholder === 'Find in session', `${where}: Ctrl+F opens the page's Find in session bar on the Codex page`, open || await chat.evaluate(readBar));
      await sleep(500);
      check((await vscodeFind()) === 0, `${where}: and VS Code's find box does not open`, await vscodeFind());
      if (!open) return null;
      await page.keyboard.type(word);
      const counted = await until(async () => { const b = await chat.evaluate(readBar); return b.words === word && b.count === `1 of ${count}` ? b : null; }, 5000);
      check(!!counted && counted.inField, `${where}: the words typed go into its field and the count says 1 of ${count}`, counted || await chat.evaluate(readBar));
      const lights = await chat.evaluate(readLights);
      check(lights.lit === count && lights.now === 1, `${where}: the ${count} matches are lit, one as the current one`, lights);
      return counted;
    };
    const closeIt = async (where) => {
      await page.keyboard.press('Escape');
      const closed = await until(async () => { const b = await chat.evaluate(readBar); return b.open ? null : b; }, 5000);
      check(!!closed, `${where}: Esc closes the bar`, closed || await chat.evaluate(readBar));
      const lights = await chat.evaluate(readLights);
      check(lights.lit === 0 && lights.now === 0, `${where}: and nothing is lit once it closes`, lights);
    };

    // F1. The keyboard in the page: the page takes the key before VS Code or Codex's chrome hears of it.
    await chat.click('#log').catch(() => {});
    const inPage = await chat.evaluate(readBar);
    check(inPage.focused, 'a click into the log gives the page the keyboard', inPage);
    if (await findOnce('with the keyboard in the page', () => page.keyboard.press(FIND_KEY), WORD, 3)) await closeIt('with the keyboard in the page');

    // F2. The keyboard on the tab's title: the key reaches VS Code, whose Find in Conversation passes it to the page.
    await page.locator(`${EDITOR} .tabs-container .tab.active`).first().focus();
    await sleep(500);
    const onTitle = await chat.evaluate(readBar);
    check(!onTitle.focused, "with the tab's title focused, the page has not the keyboard", onTitle);
    const counted = await findOnce("with the keyboard on the tab's title", () => viaUi('agentTower.chat.findInConversation', () => page.keyboard.press(FIND_KEY)), OTHER, 1);
    if (counted) {
      await shot('cx-find-01-bar', { features: ['codex find'], part: EDITOR,
        expect: `A Codex conversation in a tab: the message "Where is the ${WORD}?" and its reply. Under the tab's title, above the conversation and at its right, a row with round corners: a magnifier, the field holding "${OTHER}", the count "1 of 1", up and down arrows and a close button. The word "${OTHER}" in the reply is lit in the button colour as the current match. No VS Code find box over the page.` });
      await closeIt("with the keyboard on the tab's title");
    }
    await cx.closeTab(call, opened.uri);
  } finally {
    await cx.dropStandIn(call);
  }
}

/* Its tab is closed however the step ends, by the id it is named by (lib/own-tabs.js). */
module.exports = { run: ownTabsClosed(run), viewOf };
