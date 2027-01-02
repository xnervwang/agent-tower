// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * cx-bedrocklogout, for test/vscode/chat/run.js on the fake backend: a Codex conversation whose channel is signed in
 * through Amazon Bedrock has no Log out. Codex's own Log out would take the Bedrock provider out of config.toml, after
 * which Codex wants an OpenAI sign-in. The header's Settings menu reads "Logged in with Amazon Bedrock" over Codex
 * settings and Keyboard shortcuts and has no Log out row; Log Out of Codex run anyway says why, asks no "Log out?",
 * asks Codex no account/logout and leaves its configuration as it was; the Command Palette then lists Log Out of Claude
 * Code and no Log Out of Codex. The channel is the stand-in app-server the engine's checks run against
 * (test/fake-codex-app-server.js with its account and settings parts).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ownTabsClosed, chatTabs, closeNew } = require('./own-tabs');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const PARTS = ['account', 'settings'].map((n) => path.join(ROOT, 'test', 'fake-codex', `${n}.js`)).join(path.delimiter);
const EDITOR = '#workbench\\.parts\\.editor';
const WHY = 'Codex uses Amazon Bedrock. Logging out would take its Amazon Bedrock settings out of config.toml, so Log out is not offered.';

/* The methods the stand-in was asked, in order. */
function asked(log) {
  try { return fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l).method; } catch (_) { return '?'; } }); } catch (_) { return []; }
}
/* The text of the visible VS Code dialog, or ''. */
const dialogText = (page) => page.evaluate(() => { const b = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent); return b ? b.innerText : ''; }).catch(() => '');
/* Clicks the button named `label` of the visible VS Code dialog. */
const dialogButton = (page, label) => page.locator('.monaco-dialog-box .dialog-buttons .monaco-button', { hasText: new RegExp(`^${label}$`) }).first().click({ timeout: 5000 }).then(() => true, () => false);
/* The notifications on screen, by their message. */
const notices = (page) => page.evaluate(() => [...document.querySelectorAll('.notification-list-item')].filter((n) => n.offsetParent)
  .map((n) => (n.querySelector('.notification-list-item-message') || n).textContent.trim())).catch(() => []);

/* The rows of the open Codex menu: a row's name, "---" for a line between rows, a title row's words in brackets. */
function readCodexMenu() {
  const box = document.querySelector('.cx-pop:not(.cx-sub)');
  if (!box) return null;
  return [...box.children].map((c) => {
    if (c.classList.contains('cx-pop-sep')) return '---';
    if (c.classList.contains('cx-pop-item')) return (c.querySelector('.cx-pop-name') || c).textContent.trim();
    return `[${c.textContent.trim()}]`;
  });
}

/* The rows the Command Palette lists for `words`, then closed again. */
async function paletteRows(page, call, until, words) {
  await call('await vscode.commands.executeCommand("workbench.action.showCommands"); return true;').catch(() => {});
  const box = await page.waitForSelector('.quick-input-widget input', { state: 'visible', timeout: 15000 }).catch(() => null);
  if (!box) return null;
  await page.keyboard.type(words);
  const rows = await until(async () => {
    const r = await page.evaluate(() => [...document.querySelectorAll('.quick-input-widget .quick-input-list .monaco-list-row')].filter((x) => x.offsetParent)
      .map((x) => x.innerText.replace(/\s+/g, ' ').trim()));
    return r.length ? r : null;
  }, 10000);
  await page.keyboard.press('Escape');
  return rows || [];
}

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, check, until, sleep } = t;
  const { setting } = require('./window').helpers(call);
  const clear = () => call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  const shot = async (name, opts) => { await clear(); return t.shot(name, opts); };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-bedrocklogout-'));
  const log = path.join(dir, 'fake-codex.jsonl');
  const settingsFile = path.join(dir, 'settings.json');
  fs.writeFileSync(settingsFile, JSON.stringify({ config: { model_provider: 'amazon-bedrock', model: 'a-bedrock-model', model_providers: { 'amazon-bedrock': { name: 'Amazon Bedrock' } } } }));
  const config = fs.readFileSync(settingsFile, 'utf8');
  const state = { account: { account: { type: 'amazonBedrock' }, requiresOpenaiAuth: false } };
  /* The window's chat tabs as the step began: those it opens are closed by the ids they are named by, whatever a step
     before left open. */
  let had = null;
  try {
    await setting('agentTower.chat.codex.channels', [{ name: 'Bedrock stand-in', program: process.execPath, args: [FAKE],
      env: { FAKE_CODEX_EXTRA: PARTS, FAKE_CODEX_LOG: log, FAKE_CODEX_SETTINGS_FILE: settingsFile, FAKE_CODEX_ACCOUNT_STATE: JSON.stringify(state) } }]);
    await sleep(500);
    had = await chatTabs(call);
    await clear();
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("agentTower.chat.newCodexConversation"); return true;').catch(() => {});
    const chat = await until(async () => {
      const f = await t.frameWith(page, 'body[data-agent="Codex"] #input', 30000);
      if (!f) return null;
      return (await f.evaluate(() => !!document.body.dataset.status).catch(() => false)) ? f : null;
    }, 45000);
    if (!check(!!chat, 'a Codex page opens on a channel signed in through Amazon Bedrock', { asked: asked(log).slice(-20), notices: await notices(page) })) return;

    /* The header's Settings menu, once the page has been told how Codex is signed in. */
    let menu = null;
    await until(async () => {
      await chat.click('#pageHead .cx-settings').catch(() => {});
      menu = await until(() => chat.evaluate(readCodexMenu).catch(() => null), 3000);
      if (menu && menu.includes('Logged in with Amazon Bedrock')) return true;
      await page.keyboard.press('Escape');
      await sleep(500);
      return null;
    }, 20000);
    check(!!menu && menu.join(', ') === 'Logged in with Amazon Bedrock, ---, Codex settings, Keyboard shortcuts',
      'the Settings menu reads "Logged in with Amazon Bedrock" over Codex settings and Keyboard shortcuts, and has no Log out', menu);
    await shot('cxbl1-bedrock-settings-menu', { features: ['codex-bedrock-no-logout'], part: EDITOR,
      expect: 'A Codex conversation in a tab with the header\'s gear menu open: a greyed "Logged in with Amazon Bedrock" row, a thin line, then "Codex settings" and "Keyboard shortcuts". No "Log out" row, and no tooltip over the menu.' });
    /* While the menu is open, with the pointer still on the gear, the gear has no title for the browser to raise a
       tooltip from, and no tooltip box is up in the page or in the window around it. */
    const hover = await chat.evaluate(() => {
      const gear = document.querySelector('#pageHead .cx-settings');
      const up = (root) => [...root.querySelectorAll('[role="tooltip"], .cx-tip, .cc-page-tip')].filter((x) => !x.hidden && x.getClientRects().length)
        .map((x) => ({ cls: String(x.className), text: x.textContent.trim().slice(0, 60) }));
      return { title: gear ? gear.getAttribute('title') : 'no gear', expanded: gear ? gear.getAttribute('aria-expanded') : null, tips: up(document) };
    }).catch((e) => ({ error: String(e) }));
    const around = await page.evaluate(() => [...document.querySelectorAll('.monaco-hover, .workbench-hover, [role="tooltip"]')]
      .filter((x) => x.getClientRects().length && getComputedStyle(x).visibility !== 'hidden').map((x) => ({ cls: String(x.className), text: x.textContent.trim().slice(0, 60) }))).catch(() => []);
    check(!!hover && !hover.error && !hover.title && hover.expanded === 'true' && !hover.tips.length && !around.some((x) => /^Settings$/.test(x.text)),
      'while the Settings menu is open its button keeps no tooltip of its own, so none comes up over the menu', { hover, around });
    await page.keyboard.press('Escape');

    /* Log Out of Codex run anyway. */
    await clear();
    void call('return vscode.commands.executeCommand("agentTower.chat.logOutOfCodex");').catch(() => {});
    const seen = new Set();
    const said = await until(async () => { const n = await notices(page); n.forEach((x) => seen.add(x)); return n.some((x) => x.endsWith(WHY)) ? true : null; }, 15000);
    const dialog = await dialogText(page);
    if (/Log out\?/.test(dialog)) await dialogButton(page, 'Cancel');
    check(!!said && !dialog && !asked(log).includes('account/logout') && fs.readFileSync(settingsFile, 'utf8') === config,
      `Log Out of Codex run anyway says "${WHY}", asks no "Log out?" and Codex no account/logout, and Codex's configuration stays as it was`,
      { notices: [...seen], dialog, asked: asked(log).slice(-12) });
    await clear();
    let rows = null;
    const gone = await until(async () => { rows = await paletteRows(page, call, until, 'Log Out of'); return rows && rows.some((r) => /Log Out of Claude Code/.test(r)) && !rows.some((r) => /Log Out of Codex/.test(r)) ? true : null; }, 10000);
    check(!!gone, 'the Command Palette then has Log Out of Claude Code and no Log Out of Codex', rows);
  } finally {
    if (had) await closeNew(call, had);
    await setting('agentTower.chat.codex.channels', undefined).catch(() => {});
  }
}

module.exports = { run: ownTabsClosed(run) };
