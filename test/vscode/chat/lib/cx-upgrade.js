// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * cx-upgrade, for test/vscode/chat/run.js on the fake backend: a Codex conversation signed in with ChatGPT on the free
 * plan has Upgrade for higher limits in its header's Settings menu, after the Personal account row, as Codex's profile
 * menu has it; a click asks VS Code to open ChatGPT's pricing page, which VS Code first asks about in its "open the
 * external website" dialog, where the step reads the address and presses Cancel, so nothing is opened. The same
 * account on the Plus plan has no such row. The channel is the stand-in app-server the engine's checks run against
 * (test/fake-codex-app-server.js with its account and settings parts), its plan changed with fake/account.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const PARTS = ['account', 'settings'].map((n) => path.join(ROOT, 'test', 'fake-codex', `${n}.js`)).join(path.delimiter);
const EDITOR = '#workbench\\.parts\\.editor';
const URL_WANTED = 'https://chatgpt.com/?source=unknown#pricing';
const ROW = 'Upgrade for higher limits';
/* The editor's webview tabs, each one's label and whether it is the active one. */
const TABS = 'return vscode.window.tabGroups.all.flatMap((g) => g.tabs.map((t) => ({ label: t.label, active: t.isActive && g.isActive, web: !!(t.input && t.input.viewType) })));';
/* Closes the webview tabs after the first `keep` of them. */
const CLOSE_AFTER = 'const web = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input && t.input.viewType); await vscode.window.tabGroups.close(web.slice(arg[0])); return true;';

const account = (planType) => ({ account: { type: 'chatgpt', email: 'pat@example.com', planType }, requiresOpenaiAuth: true });

/* The methods the stand-in was asked, in order. */
function asked(log) {
  try { return fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l).method; } catch (_) { return '?'; } }); } catch (_) { return []; }
}
/* The text of the visible VS Code dialog, or ''. */
const dialogText = (page) => page.evaluate(() => { const b = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent); return b ? b.innerText : ''; }).catch(() => '');
/* Clicks the button named `label` of the visible VS Code dialog. */
const dialogButton = (page, label) => page.locator('.monaco-dialog-box .dialog-buttons .monaco-button', { hasText: new RegExp(`^${label}$`) }).first().click({ timeout: 5000 }).then(() => true, () => false);
const notices = (page) => page.evaluate(() => [...document.querySelectorAll('.notification-list-item')].filter((n) => n.offsetParent)
  .map((n) => (n.querySelector('.notification-list-item-message') || n).textContent.trim())).catch(() => []);

/* The rows of the open Codex menu: a row's name, "---" for a line between rows; the upgrade row with its icons. */
function readCodexMenu() {
  const box = document.querySelector('.cx-pop:not(.cx-sub)');
  if (!box) return null;
  return [...box.children].map((c) => {
    if (c.classList.contains('cx-pop-sep')) return '---';
    if (!c.classList.contains('cx-pop-item')) return `[${c.textContent.trim()}]`;
    const name = (c.querySelector('.cx-pop-name') || c).textContent.trim();
    if (name !== 'Upgrade for higher limits') return name;
    const icons = [...c.querySelectorAll('.codicon')].map((i) => ([...i.classList].find((k) => k.startsWith('codicon-') && k !== 'codicon-modifier-spin') || '').slice('codicon-'.length));
    return `${name} {${icons.join(' ')}}${c.disabled ? ' (off)' : ''}`;
  });
}

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, check, until, sleep } = t;
  const { setting } = require('./window').helpers(call);
  const clear = () => call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  const shot = async (name, opts) => { await clear(); return t.shot(name, opts); };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-upgrade-'));
  const log = path.join(dir, 'fake-codex.jsonl');
  const settingsFile = path.join(dir, 'settings.json');
  fs.writeFileSync(settingsFile, JSON.stringify({ config: {} }));
  let kept = null;
  try {
    await setting('agentTower.chat.codex.channels', [{ name: 'ChatGPT stand-in', program: process.execPath, args: [FAKE],
      env: { FAKE_CODEX_EXTRA: PARTS, FAKE_CODEX_LOG: log, FAKE_CODEX_SETTINGS_FILE: settingsFile, FAKE_CODEX_ACCOUNT_STATE: JSON.stringify({ account: account('free') }) } }]);
    await sleep(500);
    kept = (await call(TABS).catch(() => [])).filter((x) => x.web).length;
    await clear();
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("agentTower.chat.newCodexConversation"); return true;').catch(() => {});
    const chat = await until(async () => {
      const f = await t.frameWith(page, 'body[data-agent="Codex"] #input', 30000);
      if (!f) return null;
      return (await f.evaluate(() => !!document.body.dataset.status).catch(() => false)) ? f : null;
    }, 45000);
    if (!check(!!chat, 'a Codex page opens on a channel signed in with ChatGPT on the free plan', { asked: asked(log).slice(-20), notices: await notices(page) })) return;

    /* Opens the header's Settings menu until it reads `done`, and gives its rows. */
    const openMenu = async (done) => {
      let menu = null;
      await until(async () => {
        await chat.click('#pageHead .cx-settings').catch(() => {});
        menu = await until(() => chat.evaluate(readCodexMenu).catch(() => null), 3000);
        if (menu && done(menu)) return true;
        await page.keyboard.press('Escape');
        await sleep(500);
        return null;
      }, 20000);
      return menu;
    };

    const free = await openMenu((m) => m.includes('pat@example.com'));
    const wanted = ['pat@example.com', 'Personal account', `${ROW} {sparkle-filled link-external}`, '---', 'Codex settings', 'Keyboard shortcuts', 'Log out'];
    check(!!free && free.join(', ') === wanted.join(', '),
      'on the free plan the Settings menu has Upgrade for higher limits after Personal account, with its sparkle and link icon', free);
    await shot('cxup1-free-settings-menu', { features: ['codex-free-upgrade'], part: EDITOR,
      expect: 'A Codex conversation in a tab with the header\'s gear menu open: "pat@example.com", a greyed "Personal account", then "Upgrade for higher limits" with a sparkle at its left and a faint link arrow at its right, a thin line, "Codex settings", "Keyboard shortcuts" and "Log out".' });

    /* A click: VS Code asks before it opens the address; the step reads it and cancels. */
    const row = chat.locator('.cx-pop:not(.cx-sub) .cx-pop-item', { hasText: ROW }).first();
    await row.click({ timeout: 5000 }).catch(() => {});
    const dialog = await until(async () => { const d = await dialogText(page); return d ? d : null; }, 15000);
    const cancelled = dialog ? await dialogButton(page, 'Cancel') : false;
    check(!!dialog && dialog.includes(URL_WANTED) && cancelled,
      `a click asks VS Code to open ${URL_WANTED}, which is cancelled at VS Code's question`, { dialog, cancelled, notices: await notices(page) });

    /* The same account on the Plus plan: the first page closed, a new one on a channel whose stand-in says Plus. */
    await call(CLOSE_AFTER, [kept]).catch(() => {});
    await setting('agentTower.chat.codex.channels', [{ name: 'ChatGPT Plus stand-in', program: process.execPath, args: [FAKE],
      env: { FAKE_CODEX_EXTRA: PARTS, FAKE_CODEX_LOG: log, FAKE_CODEX_SETTINGS_FILE: settingsFile, FAKE_CODEX_ACCOUNT_STATE: JSON.stringify({ account: account('plus') }) } }]);
    await sleep(500);
    await call('await vscode.commands.executeCommand("agentTower.chat.newCodexConversation"); return true;').catch(() => {});
    const plusChat = await until(async () => {
      const f = await t.frameWith(page, 'body[data-agent="Codex"] #input', 30000);
      if (!f) return null;
      return (await f.evaluate(() => !!document.body.dataset.status).catch(() => false)) ? f : null;
    }, 45000);
    if (!check(!!plusChat, 'a Codex page opens on a channel signed in with ChatGPT on the Plus plan', { asked: asked(log).slice(-20), notices: await notices(page) })) return;
    let plus = null;
    await until(async () => {
      await plusChat.click('#pageHead .cx-settings').catch(() => {});
      plus = await until(() => plusChat.evaluate(readCodexMenu).catch(() => null), 3000);
      if (plus && plus.includes('pat@example.com')) return true;
      await page.keyboard.press('Escape');
      await sleep(500);
      return null;
    }, 20000);
    check(!!plus && plus.join(', ') === 'pat@example.com, Personal account, ---, Codex settings, Keyboard shortcuts, Log out',
      'on the Plus plan the Settings menu has no Upgrade for higher limits', plus);
    await page.keyboard.press('Escape');
  } finally {
    if (typeof kept === 'number') await call(CLOSE_AFTER, [kept]).catch(() => {});
    await setting('agentTower.chat.codex.channels', undefined).catch(() => {});
  }
}

module.exports = { run };
