// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A message the window sends a Codex conversation by itself while the dialog "Trust the work plan hooks in Codex?" is
 * open, for test/vscode/chat/run.js on the fake backend. The Codex channel is pointed at the stand-in app-server
 * (test/fake-codex-app-server.js) with its answers for plugins (test/fake-codex/plugin.js), in a Codex home of this
 * step's. A Codex conversation is opened and its page sends a first message, which gives it a thread. The Install
 * command installs the work plan plugin into that home and asks about its hooks in a dialog of its own, which is
 * closed unanswered. The token mode set to Interface features and back
 * then has the window load the plugin again by itself, and so ask in the dialog the messages the window sends wait on.
 * With that dialog open the page says nothing until a message is sent to the conversation as the window sends one
 * (api.test.send); then, over its message box, "Waiting for your answer to “Trust the work plan hooks in Codex?”",
 * while the message is not in the conversation yet. Trust them in the dialog puts the line away and the message goes
 * in. The channel and the token mode go back to their defaults afterwards.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const PLUGINS = path.join(ROOT, 'test', 'fake-codex', 'plugin.js');
const INSTALL = 'agentTower.chat.installCodexWorkPlanPlugin';
const QUESTION = 'Trust the work plan hooks in Codex?';
const LINE = `Waiting for your answer to \u201c${QUESTION}\u201d`;
const WORDS = 'Reply with only the word trusted.';
/* The page's first message, and the words of the stand-in's answer to it (test/fake-codex-app-server.js runTurn). */
const FIRST = 'hello';
const REPLY = 'Running it.';
const EDITOR = '#workbench\\.parts\\.editor';

/* What the page shows: the line over the message box, where it is, and the user's messages in the log. */
function readPage() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const line = document.querySelector('.cx-trust-wait');
  const form = document.getElementById('composer');
  const l = line ? line.getBoundingClientRect() : null;
  const f = form ? form.getBoundingClientRect() : null;
  return {
    line: line ? { text: text(line), role: line.getAttribute('role'), shown: !!(l && l.width > 0 && l.height > 0),
      above: !!(l && f && l.bottom <= f.top + 1 && f.top - l.bottom < 60), dot: getComputedStyle(line, '::before').content } : null,
    users: [...document.querySelectorAll('#log .msg.user')].map(text),
  };
}
/* The words of VS Code's dialog in front, or null with none. */
const dialogOf = (page) => page.evaluate(() => {
  const d = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent);
  return d ? d.innerText.replace(/\s+/g, ' ').trim() : null;
}).catch(() => null);
const press = (page, label) => page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: new RegExp(`^${label}$`) }).first()
  .click({ timeout: 5000 }).then(() => true, () => false);
/* The work plan plugin's table in config.toml, as the stand-in keeps it. */
const pluginTable = (file) => {
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch (_) { return ''; }
  const m = /\[plugins\."agent-work-plan@agent-tower"\]\n([^[]*)/.exec(text);
  return m ? m[1] : '';
};

/* t: { page, call, ext, check, shot, until, sleep, frameWith, out } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, out } = t;
  const { setting } = require('./window').helpers(call);
  const work = path.join(out, 'cx-trustwait');
  const home = path.join(work, 'codex-home');
  fs.mkdirSync(home, { recursive: true });
  const config = path.join(home, 'config.toml');
  /* A channel of its own: the engine goes on using an app-server an earlier step started under the same name. */
  await setting('agentTower.chat.codex.channels', [{ name: 'Trust stand-in', program: process.execPath, args: [FAKE],
    env: { FAKE_CODEX_EXTRA: PLUGINS, CODEX_HOME: home, FAKE_CODEX_LOG: path.join(work, 'app-server.jsonl') } }]);
  try {
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
    await sleep(1500);
    const start = await frameWith(page, 'body[data-agent="Codex"] #input', 30000);
    if (!check(!!start, 'a new Codex conversation opens on the stand-in app-server')) return;
    /* A new Codex conversation has no thread until its page sends the first message, which starts one in its place;
       the messages the window sends go to a conversation that has one. */
    await start.fill('#input', FIRST);
    await start.press('#input', 'Enter');
    const chat = await frameWith(page, 'body[data-agent="Codex"] #log .msg.user', 30000);
    const replied = chat && await until(() => chat.evaluate((w) => document.getElementById('log').textContent.includes(w)
      && !!document.getElementById('status') && document.getElementById('status').hidden, REPLY), 30000);
    if (!check(!!replied, 'its first message, sent from the page, starts the conversation and the stand-in answers it',
      chat ? await chat.evaluate(readPage) : null)) return;
    const id = await chat.evaluate(() => document.body.dataset.conversation || '');

    /* The command's own dialog, which no message waits on: closed unanswered. */
    await call(`vscode.commands.executeCommand(${JSON.stringify(INSTALL)}); return true;`);
    const first = await until(async () => { const d = await dialogOf(page); return d && d.includes(QUESTION) ? d : null; }, 30000);
    if (!check(!!first && pluginTable(config).length > 0, 'the Install command installs the plugin into the stand-in Codex and asks about its hooks in a dialog',
      { dialog: first || await dialogOf(page), table: pluginTable(config) })) return;
    check(!(await chat.evaluate(readPage)).line, 'the command\'s dialog, which no message waits on, has the page say nothing', await chat.evaluate(readPage));
    await press(page, 'Cancel');
    check(await until(async () => !(await dialogOf(page)), 10000), 'that dialog closes unanswered');

    /* Interface features and back: the window loads the plugin again by itself and asks in the dialog messages wait on. */
    await setting('agentTower.tokenMode', 'interface');
    const off = await until(() => /enabled = false/.test(pluginTable(config)), 30000);
    check(off, 'in Interface features the plugin is unloaded', pluginTable(config));
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    await setting('agentTower.tokenMode', null);
    const asked = await until(async () => { const d = await dialogOf(page); return d && d.includes(QUESTION) ? d : null; }, 30000);
    if (!check(!!asked, 'back from Interface features, the window loads the plugin again and asks in a dialog', { dialog: await dialogOf(page), table: pluginTable(config) })) return;
    await sleep(500);
    const before = await chat.evaluate(readPage);
    check(!before.line, 'with no message waiting on it, the page says nothing of the dialog', before);

    /* A message the window sends, as a supervisor's or another conversation's is sent: it waits for the dialog. */
    await ext('api.test.send(arg.id, arg.text); return true;', { id, text: WORDS });
    const waiting = await until(async () => { const r = await chat.evaluate(readPage); return r.line && r.line.shown ? r : null; }, 15000);
    if (!check(!!waiting, 'while the message waits for the dialog, the page says so', await chat.evaluate(readPage))) return;
    check(waiting.line.text === LINE && waiting.line.role === 'status' && waiting.line.above && /\uea71|"\\?ea71"/.test(waiting.line.dot),
      'over the message box, in the words and with the dot of the page\'s line that waits for you', waiting.line);
    check(waiting.users.length === before.users.length && !!(await dialogOf(page)), 'the message is not in the conversation yet, and the dialog is still open',
      { users: waiting.users, dialog: await dialogOf(page) });
    /* The stand-in lists conversations of its own, which Agent Tower may tell of: those notifications go before a picture. */
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    await shot('cxtw1-trust-wait', { features: ['codex trust wait'], part: EDITOR,
      expect: `A Codex conversation whose log holds the user's message "${FIRST}" and Codex's answer "${REPLY}", dimmed behind VS Code's dialog "${QUESTION}" with Open Codex settings, Show the hooks, Cancel and a blue Trust them. Over the message box and the "Work locally" row joined to its top, at the left, a small red dot and then "${LINE}" in grey, on one line, with no banner card around it; the Work locally row still sits right on the box. No second message of the user's is in the log and no "Working…" line shows. A notification of Agent Tower's at the bottom right may name the stand-in's own conversation "Parser fix" as waiting for approval: the stand-in lists it, and it is not this step's.` });

    await press(page, 'Trust them');
    const sent = await until(async () => { const r = await chat.evaluate(readPage); return !r.line && r.users.length > before.users.length ? r : null; }, 30000);
    check(!!sent && sent.users[sent.users.length - 1].includes(WORDS) && !(await dialogOf(page)),
      'once the dialog is answered, the line goes and the message goes into the conversation', sent || await chat.evaluate(readPage));
    check(/trusted_hash/.test(fs.readFileSync(config, 'utf8')), 'the hooks were trusted in the stand-in Codex');
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    await shot('cxtw2-trust-answered', { features: ['codex trust wait'], part: EDITOR,
      expect: `The Codex conversation with no dialog over it: after "${FIRST}" and its answer, the user's second message "${WORDS}" is in the log with Codex's answer to it, and nothing is written over the Work locally row and the message box any more (no red dot, no "Waiting for your answer" line).` });
  } finally {
    if (await dialogOf(page)) await press(page, 'Cancel');
    await setting('agentTower.tokenMode', null).catch(() => {});
    await call('return vscode.commands.executeCommand("workbench.action.closeActiveEditor");').catch(() => {});
    await setting('agentTower.chat.codex.channels', null).catch(() => {});
  }
}

module.exports = { run, readPage, QUESTION, LINE };
