// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex page's own message while the work plan hooks wait for trust, for test/vscode/chat/run.js on the fake
 * backend. The Codex channel is pointed at the stand-in app-server (test/fake-codex-app-server.js) with its answers for
 * plugins (test/fake-codex/plugin.js), in a Codex home of this step's, and the Install command installs the work plan
 * plugin there, its own dialog closed unanswered; the page open since before has Review hooks by its box, saying how
 * many need approval. The conversation's second message, sent from its page's box, goes into the log and is answered
 * at once, with no dialog, while the page asks to trust the hooks over its message box. Show the hooks opens "Work
 * plan hooks" and leaves the card; Not now puts it away, nothing trusted, Review hooks still counting the hooks; and a
 * third message goes with nothing asked. The window's first pass, which a message also waits for and the page names
 * while it runs, is not made here: the unit check chat/test/ui/codex-panel-hookwait.test.js holds it. The page's tab
 * closes by the id it is named by (lib/own-tabs.js), and the channel goes back to its default. On a machine with no Python 3 nothing waits for trust, and the step says so and stops
 * (cx-trustask.js installAsk).
 */
const fs = require('fs');
const path = require('path');
const { readPage, dialogOf, press, askedOutside, installAsk, noPythonNote, pluginTable, countIn, CARD_TITLE } = require('./cx-trustask');
const { ownTabsClosed, chatTabs, closeNew } = require('./own-tabs');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const PLUGINS = path.join(ROOT, 'test', 'fake-codex', 'plugin.js');
const INSTALL = 'agentTower.chat.installCodexWorkPlanPlugin';
const NEW = 'agentTower.chat.newCodexConversation';
/* The page's first message, the stand-in's answer to every message (test/fake-codex-app-server.js runTurn), and the
   two messages sent while the hooks wait for trust. */
const FIRST = 'hello';
const REPLY = 'Running it.';
const SECOND = 'Reply with only the word declined.';
const THIRD = 'Reply with only the word again.';
const EDITOR = '#workbench\\.parts\\.editor';
const HOOKS_TITLE = 'Work plan hooks';

/* t: { page, call, ext, check, shot, until, sleep, frameWith, out } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, out } = t;
  const { setting } = require('./window').helpers(call);
  const work = path.join(out, 'cx-hookwait');
  const home = path.join(work, 'codex-home');
  fs.mkdirSync(home, { recursive: true });
  const config = path.join(home, 'config.toml');
  const clear = () => call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  /* Sends `words` from the page's message box, and waits until it is in the log and answered. */
  const sendFromBox = async (chat, words) => {
    const before = await chat.evaluate(readPage, REPLY);
    await chat.fill('#input', words);
    await chat.press('#input', 'Enter');
    return until(async () => { const r = await chat.evaluate(readPage, REPLY); return r.users.length > before.users.length && r.idle && r.replies > before.replies ? r : null; }, 30000);
  };
  /* The labels of the editor tabs. */
  const tabs = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).map((b) => b.label);').then((x) => x || [], () => []);
  /* The window's chat tabs as the step began: the one it opens is closed by its id, whatever a step before left open. */
  const had = await chatTabs(call);
  /* A channel of its own: the engine goes on using an app-server an earlier step started under the same name. */
  await setting('agentTower.chat.codex.channels', [{ name: 'Hooks wait stand-in', program: process.execPath, args: [FAKE],
    env: { FAKE_CODEX_EXTRA: PLUGINS, CODEX_HOME: home, FAKE_CODEX_LOG: path.join(work, 'app-server.jsonl') } }]);
  try {
    await call(`await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand(${JSON.stringify(NEW)});`).catch(() => {});
    await sleep(1500);
    const start = await frameWith(page, 'body[data-agent="Codex"] #input', 30000);
    if (!check(!!start, 'a new Codex conversation opens on the stand-in app-server')) return;
    await start.fill('#input', FIRST);
    await start.press('#input', 'Enter');
    const chat = await frameWith(page, 'body[data-agent="Codex"] #log .msg.user', 30000);
    const ok = chat && await until(() => chat.evaluate((r) => document.getElementById('log').textContent.includes(r) && document.getElementById('status').hidden, REPLY), 30000);
    if (!check(!!ok, 'a Codex conversation on the stand-in app-server gets its first message, sent from its page, answered')) return;
    const id = await chat.evaluate(() => document.body.dataset.conversation || '');

    await call(`vscode.commands.executeCommand(${JSON.stringify(INSTALL)}); return true;`);
    const first = await installAsk(page, until, call);
    if (first && first.noPython) { noPythonNote('cx-hookwait'); return; }
    if (!check(!!first && pluginTable(config).length > 0, 'the Install command installs the plugin into the stand-in Codex and asks about its hooks in its own dialog',
      { dialog: (first && first.dialog) || await dialogOf(page), table: pluginTable(config) })) return;
    await press(page, 'Cancel');
    check(await until(async () => !(await dialogOf(page)), 10000), 'that dialog closes unanswered');
    const early = await until(async () => { const r = await chat.evaluate(readPage, REPLY); return r.shield || null; }, 15000);
    const n = Number((/· (\d+) needs? approval$/.exec(early || '') || [])[1] || 0);
    check(n > 0 && !(await chat.evaluate(readPage, REPLY)).card, 'the page open since before has Review hooks by its box, and no card: no message was sent since', { shield: early });

    /* The page's second message: it goes at once, and the page asks. */
    const declined = await sendFromBox(chat, SECOND);
    check(!!declined && declined.users[declined.users.length - 1].includes(SECOND), 'the message sent from the page goes into the log and is answered at once',
      declined || await chat.evaluate(readPage, REPLY));
    const asked = await until(async () => { const r = await chat.evaluate(readPage, REPLY); return r.card && r.card.shown ? r : null; }, 15000);
    if (!check(!!asked, 'and the page asks to trust the hooks over its message box', await chat.evaluate(readPage, REPLY))) return;
    check(asked.card.title === CARD_TITLE && countIn(asked.card.desc) === n && asked.card.above && !asked.card.focused,
      'naming as many hooks as Review hooks counts, over the box, taking no focus', { card: asked.card, shield: n });
    const outside = await askedOutside(page, until, 2000);
    check(!outside, 'no dialog or notification asks', outside);
    await clear();
    await shot('cxhw1-page-ask', { features: ['codex hooks wait'], part: EDITOR,
      expect: `A Codex conversation with no dialog over the window: its log holds the user's messages "${FIRST}" and "${SECOND}", each answered "${REPLY}". Over the message box and the "Work locally" row joined to its top, a rounded card with a yellow shield, "${CARD_TITLE}" in bold, its grey words saying how many work plan hooks need your trust and ending in an underlined "Show the hooks", and at its right "Not now" and "Trust them" filled in the theme's button colour. The message box is empty, and the shield button among its buttons at the bottom has its small yellow dot. A notification of Agent Tower's at the bottom right may name the stand-in's own conversation "Parser fix" as waiting for approval: the stand-in lists it, and it is not this step's.` });

    /* Show the hooks: the list opens, and the card stays. */
    await chat.click('.cx-trust-ask-show');
    const listed = await until(async () => ((await tabs()).includes(HOOKS_TITLE) ? true : null), 15000);
    check(!!listed, `Show the hooks opens "${HOOKS_TITLE}"`, await tabs());
    await call('const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((b) => b.label === arg); return vscode.window.tabGroups.close(tabs);', HOOKS_TITLE).catch(() => {});
    await call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', id).catch(() => {});
    const back = await frameWith(page, 'body[data-agent="Codex"] #log .msg.user', 30000, id);
    const stays = back && await until(async () => { const r = await back.evaluate(readPage, REPLY); return r.card ? r : null; }, 10000);
    check(!!stays, 'and the card is still there', back ? await back.evaluate(readPage, REPLY) : null);
    const page2 = back || chat;

    /* Not now: the card goes, nothing is trusted, and Review hooks still counts them. */
    await page2.click('.cx-trust-ask-later');
    const gone = await until(async () => { const r = await page2.evaluate(readPage, REPLY); return !r.card ? r : null; }, 15000);
    check(!!gone && !/trusted_hash/.test(fs.readFileSync(config, 'utf8')), 'Not now puts the card away, nothing trusted', gone || await page2.evaluate(readPage, REPLY));
    const shield = await until(async () => { const r = await page2.evaluate(readPage, REPLY); return /^Review hooks · \d+ needs? approval$/.test(r.shield || '') ? r.shield : null; }, 15000);
    check(!!shield, 'and Review hooks by the box still says how many need approval', shield || (await page2.evaluate(readPage, REPLY)).shield);

    const again = await sendFromBox(page2, THIRD);
    check(!!again && again.users[again.users.length - 1].includes(THIRD), 'a third message goes and is answered', again || await page2.evaluate(readPage, REPLY));
    const reasked = await until(async () => { const r = await page2.evaluate(readPage, REPLY); return r.card ? r : null; }, 3000);
    check(!reasked, 'with nothing asked again in this window', reasked);
    await clear();
    await shot('cxhw2-declined', { features: ['codex hooks wait'], part: EDITOR,
      expect: `The Codex conversation with nothing over the message box: after "${FIRST}", "${SECOND}" and "${THIRD}", each answered "${REPLY}", no card asking to trust the hooks, the "Work locally" row right on the box. The shield button among the message box's buttons at the bottom has its small yellow dot: hooks still need approval.` });
  } finally {
    if (await dialogOf(page)) await press(page, 'Cancel');
    await closeNew(call, had);
    await setting('agentTower.chat.codex.channels', null).catch(() => {});
  }
}

module.exports = { run: ownTabsClosed(run) };
