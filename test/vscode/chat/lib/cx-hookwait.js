// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex page's own message while the dialog "Trust the work plan hooks in Codex?" is open, for
 * test/vscode/chat/run.js on the fake backend. The Codex channel is pointed at the stand-in app-server
 * (test/fake-codex-app-server.js) with its answers for plugins (test/fake-codex/plugin.js), in a Codex home of this
 * step's, and the Install command installs the work plan plugin there, its own dialog closed unanswered. The token mode
 * set to Interface features and back has the window load the plugin again by itself, and so ask in the dialog that the
 * conversations' messages wait on. By then the page open since before the install, with no message waiting, has the
 * Review hooks button by its box, saying as many need approval as the dialog asks about.
 *
 * With that dialog open, a conversation's second message, sent from its page's box, is in nothing but the line over
 * the message box, "Waiting for your answer to “Trust the work plan hooks in Codex?”": a Codex page shows a message
 * after the first only once Codex has it. Cancel puts the line away and sends the message, without the hooks, which
 * the Review hooks button by the box then says need approval. Asked again, a new conversation's first message waits
 * the same way, and Trust them puts the line away, sends it and trusts the hooks, the button going. The window's first
 * pass, which the message also waits for and the page names while it runs, is not made here: the unit check
 * chat/test/ui/codex-panel-hookwait.test.js holds it. The channel and the token mode go back to their defaults.
 */
const fs = require('fs');
const path = require('path');
const { QUESTION, LINE } = require('./cx-trustwait');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const PLUGINS = path.join(ROOT, 'test', 'fake-codex', 'plugin.js');
const INSTALL = 'agentTower.chat.installCodexWorkPlanPlugin';
const NEW = 'agentTower.chat.newCodexConversation';
/* The pages' first messages, the stand-in's answer to every message (test/fake-codex-app-server.js runTurn), and the
   two messages sent while the dialog is open. */
const FIRST = 'hello';
const REPLY = 'Running it.';
const SECOND = 'Reply with only the word declined.';
const OPENER = 'Reply with only the word trusted.';
const EDITOR = '#workbench\\.parts\\.editor';

/* What the page shows: the line over the message box and where it is, the user's messages in the log, and the Review
   hooks button by the box; `reply`, the stand-in's answer, is counted in the log. */
function readPage(reply) {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const line = document.querySelector('.cx-trust-wait');
  const form = document.getElementById('composer');
  const l = line ? line.getBoundingClientRect() : null;
  const f = form ? form.getBoundingClientRect() : null;
  const shield = document.querySelector('.cx-hooks-btn');
  return {
    line: line ? { text: text(line), role: line.getAttribute('role'), checking: line.classList.contains('checking'),
      shown: !!(l && l.width > 0 && l.height > 0), above: !!(l && f && l.bottom <= f.top + 1 && f.top - l.bottom < 60) } : null,
    users: [...document.querySelectorAll('#log .msg.user')].map(text),
    replies: document.getElementById('log').textContent.split(reply).length - 1,
    idle: !!document.getElementById('status') && document.getElementById('status').hidden,
    shield: shield ? shield.title : null,
    box: (document.getElementById('input') || {}).value,
  };
}
/* Sends `words` from the page's message box as its send button does. VS Code's dialog over the window takes the
   pointer and the keys, so the box is filled and its form submitted from inside the page: a message typed before the
   dialog came up. */
function sendFromBox(words) {
  const i = document.getElementById('input');
  i.value = words;
  i.dispatchEvent(new Event('input', { bubbles: true }));
  document.getElementById('composer').requestSubmit();
  return true;
}
const dialogOf = (page) => page.evaluate(() => {
  const d = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent);
  return d ? d.innerText.replace(/\s+/g, ' ').trim() : null;
}).catch(() => null);
const press = (page, label) => page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: new RegExp(`^${label}$`) }).first()
  .click({ timeout: 5000 }).then(() => true, () => false);
/* How many hooks the trust dialog's text says wait for trust, or 0. */
const countIn = (dialog) => { const m = /\b(\d+|One) work plan hooks? needs? your trust/.exec(dialog || ''); return !m ? 0 : m[1] === 'One' ? 1 : Number(m[1]); };
const pluginTable = (file) => {
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch (_) { return ''; }
  const m = /\[plugins\."agent-work-plan@agent-tower"\]\n([^[]*)/.exec(text);
  return m ? m[1] : '';
};

/* t: { page, call, ext, check, shot, until, sleep, frameWith, out } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, out } = t;
  const { setting } = require('./window').helpers(call);
  const work = path.join(out, 'cx-hookwait');
  const home = path.join(work, 'codex-home');
  fs.mkdirSync(home, { recursive: true });
  const config = path.join(home, 'config.toml');
  const clear = () => call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  /* A channel of its own: the engine goes on using an app-server an earlier step started under the same name. */
  await setting('agentTower.chat.codex.channels', [{ name: 'Hooks wait stand-in', program: process.execPath, args: [FAKE],
    env: { FAKE_CODEX_EXTRA: PLUGINS, CODEX_HOME: home, FAKE_CODEX_LOG: path.join(work, 'app-server.jsonl') } }]);
  /* Interface features and back: the window loads the plugin again by itself and asks in the dialog messages wait on. */
  const askAgain = async () => {
    await setting('agentTower.tokenMode', 'interface');
    const off = await until(() => /enabled = false/.test(pluginTable(config)), 30000);
    await clear();
    await setting('agentTower.tokenMode', null);
    const asked = await until(async () => { const d = await dialogOf(page); return d && d.includes(QUESTION) ? d : null; }, 30000);
    return !!off && !!asked;
  };
  /* A new Codex conversation whose first message, sent from its page, gives it a thread, answered by the stand-in. */
  const started = async () => {
    await call(`await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand(${JSON.stringify(NEW)});`).catch(() => {});
    await sleep(1500);
    const start = await frameWith(page, 'body[data-agent="Codex"] #input', 30000);
    if (!start) return null;
    await start.fill('#input', FIRST);
    await start.press('#input', 'Enter');
    const chat = await frameWith(page, 'body[data-agent="Codex"] #log .msg.user', 30000);
    const ok = chat && await until(() => chat.evaluate((r) => document.getElementById('log').textContent.includes(r) && document.getElementById('status').hidden, REPLY), 30000);
    return ok ? chat : null;
  };
  try {
    const chat = await started();
    if (!check(!!chat, 'a Codex conversation on the stand-in app-server gets its first message, sent from its page, answered')) return;
    await call(`vscode.commands.executeCommand(${JSON.stringify(INSTALL)}); return true;`);
    const first = await until(async () => { const d = await dialogOf(page); return d && d.includes(QUESTION) ? d : null; }, 30000);
    if (!check(!!first && pluginTable(config).length > 0, 'the Install command installs the plugin into the stand-in Codex and asks about its hooks in its own dialog',
      { dialog: first || await dialogOf(page), table: pluginTable(config) })) return;
    await press(page, 'Cancel');
    check(await until(async () => !(await dialogOf(page)), 10000), 'that dialog closes unanswered');

    /* The page's second message while the dialog messages wait on is open, then Cancel. */
    if (!check(await askAgain(), 'back from Interface features, the window loads the plugin again and asks in a dialog', { dialog: await dialogOf(page), table: pluginTable(config) })) return;
    const before = await chat.evaluate(readPage, REPLY);
    check(!before.line, 'with no message waiting, the page says nothing of the dialog', before);
    const asking = countIn(await dialogOf(page));
    const early = await until(async () => { const r = await chat.evaluate(readPage, REPLY); return r.shield || null; }, 15000);
    check(asking > 0 && early === `Review hooks · ${asking} ${asking === 1 ? 'needs' : 'need'} approval`,
      'and its Review hooks button by the box is there already, saying as many need approval as the dialog asks about', { shield: early || null, dialog: asking });
    await chat.evaluate(sendFromBox, SECOND);
    const waiting = await until(async () => { const r = await chat.evaluate(readPage, REPLY); return r.line && r.line.shown ? r : null; }, 15000);
    if (!check(!!waiting, 'the message sent from the page waits for the dialog, and the page says so', await chat.evaluate(readPage, REPLY))) return;
    check(waiting.line.text === LINE && waiting.line.role === 'status' && waiting.line.above && !waiting.line.checking,
      'over the message box, naming the dialog\'s question, with the dot of the line that waits for you', waiting.line);
    check(waiting.users.length === before.users.length && waiting.box === '' && !!(await dialogOf(page)),
      'the line is all there is of the message: it is not in the log nor in the box, and the dialog is still open', { users: waiting.users, box: waiting.box, dialog: await dialogOf(page) });
    await clear();
    await shot('cxhw1-page-message-waits', { features: ['codex hooks wait'], part: EDITOR,
      expect: `A Codex conversation whose log holds the user's message "${FIRST}" and Codex's answer "${REPLY}" and no second message of the user's, dimmed behind VS Code's dialog "${QUESTION}" with Open Codex settings, Show the hooks, Cancel and a blue Trust them. Over the message box and the "Work locally" row joined to its top, at the left, a small red dot and then "${LINE}" in grey, on one line. The message box is empty, and the shield button among its buttons at the bottom has its small yellow dot. A notification of Agent Tower's at the bottom right may name the stand-in's own conversation "Parser fix" as waiting for approval: the stand-in lists it, and it is not this step's.` });
    await press(page, 'Cancel');
    const declined = await until(async () => { const r = await chat.evaluate(readPage, REPLY); return !r.line && r.users.length > before.users.length && r.idle && r.replies > before.replies ? r : null; }, 30000);
    check(!!declined && declined.users[declined.users.length - 1].includes(SECOND) && !(await dialogOf(page)),
      'Cancel puts the line away, and the message goes into the conversation and is answered', declined || await chat.evaluate(readPage, REPLY));
    check(!/trusted_hash/.test(fs.readFileSync(config, 'utf8')), 'without the hooks: none is trusted');
    const shield = await until(async () => { const r = await chat.evaluate(readPage, REPLY); return /^Review hooks · \d+ needs? approval$/.test(r.shield || '') ? r.shield : null; }, 15000);
    check(!!shield, 'and the Review hooks button by the box says how many need approval', shield || (await chat.evaluate(readPage, REPLY)).shield);
    await clear();
    await shot('cxhw2-declined', { features: ['codex hooks wait'], part: EDITOR,
      expect: `The Codex conversation with no dialog over it: after "${FIRST}" and its answer, the user's second message "${SECOND}" is in the log with Codex's answer "${REPLY}" to it, and nothing is written over the Work locally row and the message box (no red dot, no "Waiting for your answer" line). The shield button among the message box's buttons at the bottom has its small yellow dot: hooks still need approval.` });

    /* A new conversation's first message from its page while the dialog is asked again, then Trust them. */
    await call(`await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand(${JSON.stringify(NEW)});`).catch(() => {});
    await sleep(1500);
    const fresh = await frameWith(page, 'body[data-agent="Codex"] #input', 30000);
    const freshId = fresh ? await fresh.evaluate(() => document.body.dataset.conversation || '') : '';
    if (!check(!!fresh && freshId !== (await chat.evaluate(() => document.body.dataset.conversation || '').catch(() => '')), 'a new Codex conversation opens')) return;
    if (!check(await askAgain(), 'asked again, the dialog opens over it', { dialog: await dialogOf(page) })) return;
    await fresh.evaluate(sendFromBox, OPENER).catch(() => null);
    const front = async () => frameWith(page, 'body[data-agent="Codex"] #input', 5000);
    const asks = await until(async () => { const f = await front(); const r = f && await f.evaluate(readPage, REPLY).catch(() => null); return r && r.line && r.line.shown ? { f, r } : null; }, 15000);
    if (!check(!!asks, 'its first message, sent from its page, waits for the dialog, and the page in front says so', asks && asks.r)) return;
    check(asks.r.line.text === LINE && asks.r.line.above && !!(await dialogOf(page)), 'in the same words, over its message box, with the dialog still open', asks.r.line);
    await press(page, 'Trust them');
    const trusted = await until(async () => {
      const f = await front();
      const r = f && await f.evaluate(readPage, REPLY).catch(() => null);
      return r && !r.line && r.users.some((u) => u.includes(OPENER)) && r.idle && r.replies > 0 ? r : null;
    }, 30000);
    check(!!trusted && !(await dialogOf(page)), 'Trust them puts the line away, and the message goes into the new conversation and is answered', trusted || null);
    check(/trusted_hash/.test(fs.readFileSync(config, 'utf8')), 'the hooks were trusted in the stand-in Codex');
    const gone = await until(async () => { const f = await front(); const r = f && await f.evaluate(readPage, REPLY).catch(() => null); return r && r.shield === null ? r : null; }, 30000);
    check(!!gone, 'and no Review hooks button is left by its box, nothing waiting for approval', gone || null);
    await clear();
    await shot('cxhw3-trusted', { features: ['codex hooks wait'], part: EDITOR,
      expect: `A new Codex conversation with no dialog over it: the user's message "${OPENER}" in the log with Codex's answer "${REPLY}", nothing written over the Work locally row and the message box, and no shield button among the message box's buttons.` });
  } finally {
    if (await dialogOf(page)) await press(page, 'Cancel');
    await setting('agentTower.tokenMode', null).catch(() => {});
    await call('return vscode.commands.executeCommand("workbench.action.closeActiveEditor");').catch(() => {});
    await call('return vscode.commands.executeCommand("workbench.action.closeActiveEditor");').catch(() => {});
    await setting('agentTower.chat.codex.channels', null).catch(() => {});
  }
}

module.exports = { run, readPage };
