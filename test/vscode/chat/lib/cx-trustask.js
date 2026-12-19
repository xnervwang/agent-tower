// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The ask to trust the work plan hooks on a Codex page, for test/vscode/chat/run.js on the fake backend. The Codex
 * channel is pointed at the stand-in app-server (test/fake-codex-app-server.js) with its answers for plugins
 * (test/fake-codex/plugin.js), in a Codex home of this step's. A Codex conversation is opened and its page sends a first
 * message, which gives it a thread. The Install command installs the work plan plugin into that home and asks about its
 * hooks in a dialog of its own, which is closed unanswered. The token mode set to Interface features and back then has
 * the window load the plugin again by itself: nothing asks to trust its hooks then, in a dialog or a notification, nor
 * once a new Codex conversation opens, nor once the first one, its tab closed, is opened again by its id. A message sent
 * to the conversation as the window sends one (api.test.send) goes in and is answered at once, while over the message
 * box the page asks "Trust work plan hooks?" with how many hooks wait, Show the hooks, Not now and Trust
 * them, taking no focus. Trust them puts the card away and trusts the hooks, and Review hooks goes. Its tabs close by the
 * ids they are named by (lib/own-tabs.js), and the channel and the token mode go back to their defaults afterwards. On a
 * machine with no Python 3 the Install command first asks to download one, and without it the plugin goes into Codex
 * with no hooks, so nothing waits for trust: the step says so and stops there (installAsk).
 */
const fs = require('fs');
const path = require('path');
const { widthTo } = require('./editor-room');
const { ownTabsClosed, chatTabs, closeChatTabs, closeNew } = require('./own-tabs');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const PLUGINS = path.join(ROOT, 'test', 'fake-codex', 'plugin.js');
const INSTALL = 'agentTower.chat.installCodexWorkPlanPlugin';
const NEW = 'agentTower.chat.newCodexConversation';
const QUESTION = 'Trust the work plan hooks in Codex?';
/* The page's card asks it without "in Codex" (src/host/codex-work-plan.js ASK_TITLE). */
const CARD_TITLE = 'Trust work plan hooks?';
const WORDS = 'Reply with only the word trusted.';
/* As wide as a narrow tab or the side bar, where the card's question takes one line and its words five at most. */
const NARROW = 300;
/* The page's first message, and the words of the stand-in's answer to every message (test/fake-codex-app-server.js
   runTurn). */
const FIRST = 'hello';
const REPLY = 'Running it.';
const EDITOR = '#workbench\\.parts\\.editor';
/* How long the window is watched for a dialog or a notification asking about the hooks, after what would have set one
   off: such an ask comes as soon as the hooks are listed, within a turn of the event loop. */
const QUIET_MS = 5000;

/* What the page shows: the card that asks to trust the hooks, with its place and its buttons; the user's messages in
   the log, the stand-in's answers to them (`reply`), whether a turn runs, Review hooks, and where the focus is. */
function readPage(reply) {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const card = document.querySelector('.cx-trust-ask');
  const form = document.getElementById('composer');
  const c = card ? card.getBoundingClientRect() : null;
  const f = form ? form.getBoundingClientRect() : null;
  const btn = (sel) => { const b = card && card.querySelector(sel); return b ? { text: text(b), disabled: !!b.disabled } : null; };
  const shield = document.querySelector('.cx-hooks-btn');
  const log = document.getElementById('log');
  return {
    card: card ? { title: text(card.querySelector('.cx-trust-ask-title')), desc: text(card.querySelector('.cx-trust-ask-desc')), role: card.getAttribute('role'),
      shown: !!(c && c.width > 0 && c.height > 0), above: !!(c && f && c.bottom <= f.top + 1 && f.top - c.bottom < 60),
      show: btn('.cx-trust-ask-show'), later: btn('.cx-trust-ask-later'), trust: btn('.cx-trust-ask-trust'),
      focused: !!(document.activeElement && card.contains(document.activeElement)) } : null,
    users: [...document.querySelectorAll('#log .msg.user')].map(text),
    replies: log ? log.textContent.split(reply).length - 1 : 0,
    idle: !!document.getElementById('status') && document.getElementById('status').hidden,
    shield: shield ? shield.title : null,
  };
}
/* The text of the VS Code dialog in front, or null if there is none. */
const dialogOf = (page) => page.evaluate(() => {
  const d = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent);
  return d ? d.innerText.replace(/\s+/g, ' ').trim() : null;
}).catch(() => null);
const press = (page, label) => page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: new RegExp(`^${label}$`) }).first()
  .click({ timeout: 5000 }).then(() => true, () => false);
/* The text of each notification showing. */
const notices = (page) => page.evaluate(() => [...document.querySelectorAll('.notification-list-item')].filter((n) => n.offsetParent)
  .map((n) => (n.querySelector('.notification-list-item-message') || n).textContent.trim())).catch(() => []);
/* A dialog or a notification asking to trust the hooks within `ms`, or null. */
async function askedOutside(page, until, ms = QUIET_MS) {
  return (await until(async () => {
    const d = await dialogOf(page);
    if (d && (d.includes(QUESTION) || /work plan hooks? needs? your trust/.test(d))) return `dialog: ${d}`;
    const n = (await notices(page)).find((x) => x.includes(QUESTION) || /work plan hooks?/.test(x));
    return n ? `notification: ${n}` : null;
  }, ms)) || null;
}
/* The work plan plugin's table in config.toml, as the stand-in keeps it. */
const pluginTable = (file) => {
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch (_) { return ''; }
  const m = /\[plugins\."agent-work-plan@agent-tower"\]\n([^[]*)/.exec(text);
  return m ? m[1] : '';
};
/* What the Install command asks first: its dialog about the hooks ({ dialog }), or, with no Python 3 on the machine,
   its notification offering to download one ({ noPython }, which is closed unanswered); null when nothing came. */
const NO_PYTHON = 'Work plans need Python 3, and none was found.';
async function installAsk(page, until, call) {
  const r = await until(async () => {
    const d = await dialogOf(page);
    if (d && d.includes(QUESTION)) return { dialog: d };
    const n = (await notices(page)).find((x) => x.includes(NO_PYTHON));
    return n ? { noPython: n } : null;
  }, 30000);
  if (r && r.noPython) await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  return r || null;
}
/* Says on the run's log that the rest of `step` cannot run on this machine. */
const noPythonNote = (step) => console.log(`  note  ${step}: this machine has no Python 3, so the work plan plugin goes into Codex without its hooks and none `
  + 'waits for trust; the rest of the step is not run here');
/* How many hooks the card's words say wait for trust, or 0. */
/* In the page: its width, and the lines the card's question and its words take, a line being each run of the text's
   boxes that start within 4px of each other from the top; Show the hooks, a button, is one box. */
function readCardLines() {
  const card = document.querySelector('.cx-trust-ask');
  if (!card) return null;
  const lines = (n) => {
    if (!n) return 0;
    const r = document.createRange();
    r.selectNodeContents(n);
    const tops = [...r.getClientRects()].filter((b) => b.width > 0).map((b) => b.top).sort((a, b) => a - b);
    let count = 0, last = -Infinity;
    for (const top of tops) if (top - last > 4) { count++; last = top; }
    return count;
  };
  const show = card.querySelector('.cx-trust-ask-show');
  const desc = card.querySelector('.cx-trust-ask-desc');
  return { page: innerWidth, title: lines(card.querySelector('.cx-trust-ask-title')), words: lines(desc),
    showLast: !!show && !!desc && Math.abs(show.getBoundingClientRect().bottom - desc.getBoundingClientRect().bottom) <= 4,
    height: Math.round(card.getBoundingClientRect().height), wordsWidth: desc ? Math.round(desc.getBoundingClientRect().width) : 0 };
}
/* How many hooks the dialog's words ("N work plan hooks need your trust") or the card's ("Codex skips N work plan hooks
   until you trust them") count. */
const countIn = (words) => { const m = /\b(\d+|One|one) work plan hooks?(?: needs? your trust| until you trust)/.exec(words || ''); return !m ? 0 : /^one$/i.test(m[1]) ? 1 : Number(m[1]); };

/* t: { page, call, ext, check, shot, until, sleep, frameWith, out } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, out } = t;
  const { setting } = require('./window').helpers(call);
  const work = path.join(out, 'cx-trustask');
  const home = path.join(work, 'codex-home');
  fs.mkdirSync(home, { recursive: true });
  const config = path.join(home, 'config.toml');
  const clear = () => call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  /* The window's chat tabs as the step began: those it opens are closed by their ids, whatever a step before left open. */
  const tabsAtStart = await chatTabs(call);
  /* A channel of its own: the engine goes on using an app-server an earlier step started under the same name. */
  await setting('agentTower.chat.codex.channels', [{ name: 'Trust ask stand-in', program: process.execPath, args: [FAKE],
    env: { FAKE_CODEX_EXTRA: PLUGINS, CODEX_HOME: home, FAKE_CODEX_LOG: path.join(work, 'app-server.jsonl') } }]);
  try {
    await call(`await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand(${JSON.stringify(NEW)});`).catch(() => {});
    await sleep(1500);
    const start = await frameWith(page, 'body[data-agent="Codex"] #input', 30000);
    if (!check(!!start, 'a new Codex conversation opens on the stand-in app-server')) return;
    /* The id its tab is named by, which it keeps once the first message starts a conversation in its place. */
    const startId = await start.evaluate(() => document.body.dataset.conversation || '').catch(() => '');
    /* A new Codex conversation has no thread until its page sends the first message, which starts one in its place;
       the messages the window sends need a conversation that already has a thread. */
    await start.fill('#input', FIRST);
    await start.press('#input', 'Enter');
    let chat = await frameWith(page, 'body[data-agent="Codex"] #log .msg.user', 30000);
    const replied = chat && await until(() => chat.evaluate((w) => document.getElementById('log').textContent.includes(w)
      && !!document.getElementById('status') && document.getElementById('status').hidden, REPLY), 30000);
    if (!check(!!replied, 'its first message, sent from the page, starts the conversation and the stand-in answers it',
      chat ? await chat.evaluate(readPage, REPLY) : null)) return;
    const id = await chat.evaluate(() => document.body.dataset.conversation || '');

    /* The command's own dialog, which the user asked for by running it: closed unanswered. */
    await call(`vscode.commands.executeCommand(${JSON.stringify(INSTALL)}); return true;`);
    const first = await installAsk(page, until, call);
    if (first && first.noPython) { noPythonNote('cx-trustask'); return; }
    if (!check(!!first && pluginTable(config).length > 0, 'the Install command installs the plugin into the stand-in Codex and asks about its hooks in its own dialog',
      { dialog: (first && first.dialog) || await dialogOf(page), table: pluginTable(config) })) return;
    await press(page, 'Cancel');
    check(await until(async () => !(await dialogOf(page)), 10000), 'that dialog closes unanswered');

    /* Interface features and back: the window loads the plugin again by itself, and asks nothing. */
    await setting('agentTower.tokenMode', 'interface');
    const off = await until(() => /enabled = false/.test(pluginTable(config)), 30000);
    check(off, 'in Interface features the plugin is unloaded', pluginTable(config));
    await clear();
    await setting('agentTower.tokenMode', null);
    const on = await until(() => pluginTable(config).length > 0 && !/enabled = false/.test(pluginTable(config)), 30000);
    check(on, 'back from Interface features, the window loads the plugin again by itself', pluginTable(config));
    const loaded = await askedOutside(page, until);
    check(!loaded, 'and nothing asks to trust its hooks, in a dialog or a notification', loaded);
    if (loaded && (await dialogOf(page))) await press(page, 'Cancel');
    check(!(await chat.evaluate(readPage, REPLY)).card, 'nor on the page, where no message has been sent since', await chat.evaluate(readPage, REPLY));

    /* Codex pages opening: a new conversation, and the first one opened again by its id once its tab is closed. */
    const pagesNow = () => ext('return api.test.chatPages();').then((x) => x || [], () => []);
    const had = new Set(await pagesNow());
    void call(`return vscode.commands.executeCommand(${JSON.stringify(NEW)});`).catch(() => {});
    const made = await until(async () => (await pagesNow()).find((x) => !had.has(x)) || null, 30000);
    const fresh = made && await frameWith(page, 'body[data-agent="Codex"] #input', 30000, made);
    if (!check(!!fresh, 'a new Codex conversation opens')) return;
    const atNew = await askedOutside(page, until);
    check(!atNew && !(await fresh.evaluate(readPage, REPLY)).card, 'and nothing asks to trust the hooks as it opens', atNew);
    if (atNew && (await dialogOf(page))) await press(page, 'Cancel');
    /* The conversations that have a chat tab, as the window finds them among its tabs. */
    const tabbed = () => ext('return api.test.tabConversations();').then((x) => x || [], () => []);
    /* Closes the chat tab of conversation `x`, by the ids in `names` it may be named by: its own, or that of the new
       conversation whose first message started it in its place. */
    const closeChat = async (x, names = [x]) => {
      await closeChatTabs(call, names);
      return until(async () => (!(await tabbed()).includes(x) && !(await pagesNow()).includes(x)) || null, 10000);
    };
    check(!!(await closeChat(made)), 'the new conversation\'s tab is closed', { tabs: await tabbed(), pages: await pagesNow() });
    check(!!(await closeChat(id, [startId, id])), 'the first conversation\'s tab is closed', { tabs: await tabbed(), pages: await pagesNow() });
    await call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', id).catch(() => {});
    chat = await frameWith(page, 'body[data-agent="Codex"] #log .msg.user', 30000, id);
    if (!check(!!chat, 'the first conversation, after its tab is closed, opens again by its id', { pages: await pagesNow() })) return;
    const atOpen = await askedOutside(page, until);
    check(!atOpen && !(await chat.evaluate(readPage, REPLY)).card, 'and nothing asks to trust the hooks as it opens', atOpen);
    if (atOpen && (await dialogOf(page))) await press(page, 'Cancel');

    /* A message the window sends, the way a supervisor's or another conversation's message is sent: it starts a turn,
       the first moment the hooks would run. The page asks then, and the message goes in without waiting for the answer.
       */
    const before = await chat.evaluate(readPage, REPLY);
    await ext('api.test.send(arg.id, arg.text); return true;', { id, text: WORDS });
    const asked = await until(async () => { const r = await chat.evaluate(readPage, REPLY); return r.card && r.card.shown ? r : null; }, 20000);
    if (!check(!!asked, 'after the message the page asks, over its message box, to trust the hooks', await chat.evaluate(readPage, REPLY))) return;
    const n = countIn(asked.card.desc);
    check(asked.card.title === CARD_TITLE && n > 0 && asked.card.role === 'status' && asked.card.above && !asked.card.focused
      && asked.card.desc.endsWith('Trusted hooks run outside its sandbox, from your next message. Show the hooks')
      && JSON.stringify([asked.card.show, asked.card.later, asked.card.trust]) === JSON.stringify([{ text: 'Show the hooks', disabled: false },
        { text: 'Not now', disabled: false }, { text: 'Trust them', disabled: false }]),
    'the card names the question and how many hooks wait, over the box, with Show the hooks, Not now and Trust them, and takes no focus', asked.card);
    const went = await until(async () => { const r = await chat.evaluate(readPage, REPLY); return r.users.length > before.users.length && r.idle && r.replies > before.replies ? r : null; }, 30000);
    check(!!went && went.users[went.users.length - 1].includes(WORDS) && !!(await chat.evaluate(readPage, REPLY)).card,
      'the message goes into the conversation and is answered while the card still asks', went || await chat.evaluate(readPage, REPLY));
    const outside = await dialogOf(page);
    check(!outside, 'no dialog asks', outside);
    const shield = (await chat.evaluate(readPage, REPLY)).shield;
    check(shield === `Review hooks · ${n} ${n === 1 ? 'needs' : 'need'} approval`, 'and Review hooks by the box counts the same hooks', { shield, card: n });
    await clear();
    await shot('cxta1-trust-ask', { features: ['codex trust ask'], part: EDITOR,
      expect: `A Codex conversation, with no dialog over the window: its log holds the user's messages "${FIRST}" and "${WORDS}", each answered "${REPLY}". Over the message box and the "Work locally" row joined to its top, a rounded card as wide as the box with a yellow shield at its left, "${CARD_TITLE}" in bold, and under it in grey "Codex skips ${n} work plan hooks until you trust them. Trusted hooks run outside its sandbox, from your next message." ending in an underlined link "Show the hooks"; at its right two round buttons, "Not now" and "Trust them" filled in the theme's button colour. The shield button among the message box's buttons has its small yellow dot. A notification of Agent Tower's at the bottom right may name the stand-in's own conversation "Parser fix" as waiting for approval: the stand-in lists it, and it is not this step's.` });

    /* In a page about 300 pixels wide the card's question takes one line and its words five at most, Show the hooks at
       the end of the last: the card leaves the log the room over the box it can (src/host/codex-work-plan.js ASK_TITLE). */
    const narrow = await widthTo({ page, call, until }, chat, NARROW, { most: 0.85, least: 0.08, tries: 6, hit: (w, px) => Math.abs(w - px) <= 8 });
    const tight = await chat.evaluate(readCardLines);
    check(Math.abs(narrow.width - NARROW) <= 8 && !!tight && tight.title === 1 && tight.words >= 1 && tight.words <= 5 && tight.showLast,
      `in a page about ${NARROW} pixels wide the card's question takes one line and its words five at most`, { narrow, lines: tight });
    await clear();
    await shot('cxta1-trust-ask-narrow', { features: ['codex trust ask'], part: EDITOR,
      expect: `A Codex conversation about ${NARROW} pixels wide at the left of the editor area. Over the message box the card with the yellow shield: "${CARD_TITLE}" in bold on one line, then its grey words on five lines at most, the last ending in the underlined "Show the hooks", and under them "Not now" and "Trust them" side by side across the card.` });
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});

    await chat.click('.cx-trust-ask-trust');
    const trusted = await until(async () => { const r = await chat.evaluate(readPage, REPLY); return !r.card ? r : null; }, 30000);
    check(!!trusted && /trusted_hash/.test(fs.readFileSync(config, 'utf8')), 'Trust them puts the card away and trusts the hooks in the stand-in Codex', trusted || await chat.evaluate(readPage, REPLY));
    const gone = await until(async () => { const r = await chat.evaluate(readPage, REPLY); return r.shield === null ? r : null; }, 30000);
    check(!!gone, 'and the Review hooks button leaves the box, with nothing waiting for approval', gone || await chat.evaluate(readPage, REPLY));
    await clear();
    await shot('cxta2-trusted', { features: ['codex trust ask'], part: EDITOR,
      expect: `The same Codex conversation with nothing over the message box: no card asking to trust the hooks, the "Work locally" row right on the box, and no shield button among the box's buttons. The log as before, "${WORDS}" answered "${REPLY}".` });
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (await dialogOf(page)) await press(page, 'Cancel');
    await setting('agentTower.tokenMode', null).catch(() => {});
    await closeNew(call, tabsAtStart);
    await setting('agentTower.chat.codex.channels', null).catch(() => {});
  }
}

module.exports = { run: ownTabsClosed(run), readPage, dialogOf, press, askedOutside, installAsk, noPythonNote, pluginTable, countIn, QUESTION, CARD_TITLE };
