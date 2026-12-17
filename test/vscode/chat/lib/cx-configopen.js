// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * cx-configopen, for test/vscode/chat/run.js on the fake backend: Open config.toml in the Codex Settings tab opens
 * config.toml as one more tab of the Settings tab's group, as Codex's own settings page does with VS Code's vscode.open
 * and no options. The Settings tab, opened from the Settings menu of a Codex conversation whose group is locked, is in
 * that locked group; config.toml then goes to the same group by its number rather than to a new group VS Code would
 * make beside a locked one, which would squeeze the Settings tab to half the editor. Read: the number of editor groups,
 * the group config.toml is in, its tab a preview tab in front with the focus in its editor, every tab the group had
 * still there, and the Settings tab as wide as before once it is in front again. The channel is the stand-in app-server
 * (test/fake-codex-app-server.js with its account and settings parts).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const PARTS = ['account', 'settings'].map((n) => path.join(ROOT, 'test', 'fake-codex', `${n}.js`)).join(path.delimiter);
const EDITOR = '#workbench\\.parts\\.editor';
const SETTINGS = 'Codex Settings';
const CONFIG = 'config.toml';

/* The methods the stand-in was asked, in order. */
function asked(log) {
  try { return fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l).method; } catch (_) { return '?'; } }); } catch (_) { return []; }
}
/* The notifications on screen, by their message. */
const notices = (page) => page.evaluate(() => [...document.querySelectorAll('.notification-list-item')].filter((n) => n.offsetParent)
  .map((n) => (n.querySelector('.notification-list-item-message') || n).textContent.trim())).catch(() => []);

/* The rows of the open Codex menu by their names. */
function readMenu() {
  const box = document.querySelector('.cx-pop:not(.cx-sub)');
  return box ? [...box.querySelectorAll('.cx-pop-item')].map((c) => (c.querySelector('.cx-pop-name') || c).textContent.trim()) : null;
}

/* The editor groups as the window has them: each one's number, whether it is the active one, and its tabs (label,
   whether in front, a preview tab, a text file's path, the conversation of a chat tab); and the file of the editor
   with the focus. */
const PLACE = `const all = vscode.window.tabGroups.all;
  const ed = vscode.window.activeTextEditor;
  return { groups: all.map((g) => ({ column: g.viewColumn, active: g.isActive, tabs: g.tabs.map((t) => ({ label: t.label, front: t.isActive, preview: t.isPreview,
    file: t.input instanceof vscode.TabInputText ? t.input.uri.fsPath : "", chat: t.input instanceof vscode.TabInputCustom ? t.input.uri.path.split("/")[1] : "" })) })),
    focus: ed ? ed.document.uri.fsPath : "", focused: vscode.window.state.focused };`;
/* The editor groups on screen: how many, each one's width, whether locked. */
const readGroups = () => {
  const all = [...document.querySelectorAll('#workbench\\.parts\\.editor .editor-group-container')].filter((g) => g.getBoundingClientRect().width > 0);
  return all.map((g) => ({ width: Math.round(g.getBoundingClientRect().width), active: g.classList.contains('active'),
    locked: g.classList.contains('locked') || !!g.querySelector('[aria-label^="Unlock Group"]') }));
};

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, check, until, sleep, frameWith } = t;
  const { setting } = require('./window').helpers(call);
  const clear = () => call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-configopen-'));
  const log = path.join(dir, 'fake-codex.jsonl');
  const settingsFile = path.join(dir, 'settings.json');
  fs.writeFileSync(settingsFile, JSON.stringify({ config: { model: 'a-model' } }));
  const state = { account: { account: { type: 'amazonBedrock' }, requiresOpenaiAuth: false } };
  const closeLabels = (labels) => call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => arg.includes(x.label));
    await vscode.window.tabGroups.close(tabs); return tabs.length;`, labels).catch(() => 0);
  let id = '';
  let unlock = false;
  try {
    await setting('agentTower.chat.codex.channels', [{ name: 'Config stand-in', program: process.execPath, args: [FAKE],
      env: { FAKE_CODEX_EXTRA: PARTS, FAKE_CODEX_LOG: log, FAKE_CODEX_SETTINGS_FILE: settingsFile, FAKE_CODEX_ACCOUNT_STATE: JSON.stringify(state) } }]);
    await sleep(500);
    await closeLabels([SETTINGS, CONFIG]);
    await clear();
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("agentTower.chat.newCodexConversation"); return true;').catch(() => {});
    const chat = await until(async () => {
      const f = await frameWith(page, 'body[data-agent="Codex"] #input', 30000);
      if (!f) return null;
      return (await f.evaluate(() => !!document.body.dataset.status).catch(() => false)) ? f : null;
    }, 45000);
    if (!check(!!chat, 'a Codex conversation opens in a tab', { asked: asked(log).slice(-20), notices: await notices(page) })) return;
    id = await call('const g = vscode.window.tabGroups.activeTabGroup; const x = g && g.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";').catch(() => '');
    /* The conversation's group locked, as the window keeps a group of chat tabs. */
    const wasLocked = await until(() => page.evaluate(readGroups).then((g) => (g && g.length ? g.find((x) => x.active) || null : null)), 5000);
    if (wasLocked && !wasLocked.locked) {
      await call('await vscode.commands.executeCommand("workbench.action.lockEditorGroup"); return true;').catch(() => {});
      unlock = true;
    }
    const locked = await until(() => page.evaluate(readGroups).then((g) => { const a = g.find((x) => x.active); return a && a.locked ? g : null; }), 5000);
    if (!check(!!locked && locked.length === 1, 'the conversation\'s group, the only one, is locked', { groups: await page.evaluate(readGroups) })) return;
    const fullWidth = locked[0].width;

    /* Codex settings from the header's Settings menu, then Configuration. */
    await chat.click('button[data-act="settings"]').catch(() => chat.click('#pageHead .cx-settings').catch(() => {}));
    const rows = await until(() => chat.evaluate(readMenu).catch(() => null), 5000);
    await chat.evaluate((name) => { const b = [...document.querySelectorAll('.cx-pop .cx-pop-item')].find((x) => (x.querySelector('.cx-pop-name') || x).textContent.trim() === name); if (b) b.click(); }, 'Codex settings').catch(() => {});
    const tab = await frameWith(page, '.nav-fold', 30000);
    if (!check(!!tab, 'Codex settings from the Settings menu opens its tab', { menu: rows, notices: await notices(page) })) return;
    await tab.evaluate(() => { const b = [...document.querySelectorAll('.nav-item')].find((x) => x.getAttribute('aria-label') === 'Configuration'); if (b) b.click(); });
    const openButton = await until(() => tab.evaluate(() => {
      const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Open config.toml');
      return b && b.getClientRects().length ? true : null;
    }), 10000);
    const before = await call(PLACE).catch(() => null);
    const settingsWidth = await tab.evaluate(() => window.innerWidth).catch(() => 0);
    const groupOf = (place, pred) => { const g = place && place.groups.find((x) => x.tabs.some(pred)); return g ? g.column : 0; };
    const settingsGroup = groupOf(before, (x) => x.label === SETTINGS);
    if (!check(!!openButton && !!before && before.groups.length === 1 && settingsGroup === groupOf(before, (x) => x.chat === id),
      'the Settings tab is in the conversation\'s locked group, on Configuration with its Open config.toml', { before, button: openButton })) return;

    /* Open config.toml. */
    await clear();
    await tab.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Open config.toml'); if (b) b.click(); });
    const after = await until(() => call(PLACE).then((p) => (p && p.groups.some((g) => g.tabs.some((x) => x.label === CONFIG)) ? p : null)), 15000);
    if (!check(!!after, 'Open config.toml opens config.toml in the editor', { asked: asked(log).slice(-12), notices: await notices(page), place: await call(PLACE).catch(() => null) })) return;
    await sleep(500);
    const now = await call(PLACE);
    const groupsOnScreen = await page.evaluate(readGroups);
    const configGroup = now.groups.find((g) => g.tabs.some((x) => x.label === CONFIG));
    const configTab = configGroup.tabs.find((x) => x.label === CONFIG);
    check(now.groups.length === 1 && groupsOnScreen.length === 1,
      'no new editor group is made: the window keeps its one group', { groups: now.groups.map((g) => ({ column: g.column, tabs: g.tabs.map((x) => x.label) })), onScreen: groupsOnScreen });
    check(configGroup.column === settingsGroup, 'config.toml is one more tab of the Settings tab\'s group', { config: configGroup.column, settings: settingsGroup });
    check(configTab.front && configGroup.active && path.basename(now.focus) === CONFIG,
      'its tab is in front in that group, with the focus in its editor, as Codex\'s vscode.open leaves it', { tab: configTab, focus: now.focus });
    check(configTab.preview === true, 'it is a preview tab, as vscode.open with no options opens it', configTab);
    const had = before.groups[0].tabs.map((x) => x.label);
    const has = configGroup.tabs.map((x) => x.label);
    check(had.every((l) => has.includes(l)), 'every tab the group had is still there, the conversation\'s and Codex Settings among them', { had, has });
    check(groupsOnScreen.length === 1 && Math.abs(groupsOnScreen[0].width - fullWidth) <= 2, 'the group keeps the editor\'s whole width', { width: groupsOnScreen.map((g) => g.width), full: fullWidth });
    await t.shot('cx-configopen-1-config-in-group', { features: ['codex-config-open-in-group'], part: EDITOR,
      expect: 'One editor group across the whole editor area, no second group beside it. Its tabs are the Codex conversation, "Codex Settings" and "config.toml", the last one in front with its name in italics (a preview tab) and the empty or short config.toml in the editor under it.' });

    /* The Settings tab in front again: as wide as it was. */
    await call('return vscode.commands.executeCommand("agentTower.chat.openCodexSettings", { section: "configuration" });').catch(() => {});
    const back = await until(async () => {
      const p = await call(PLACE).catch(() => null);
      const g = p && p.groups.find((x) => x.tabs.some((y) => y.label === SETTINGS && y.front));
      if (!g) return null;
      const w = await tab.evaluate(() => window.innerWidth).catch(() => 0);
      return w > 0 ? { width: w, groups: p.groups.length } : null;
    }, 10000);
    check(!!back && back.groups === 1 && Math.abs(back.width - settingsWidth) <= 2, 'the Settings tab, in front again, is as wide as before', { before: settingsWidth, back });
  } finally {
    await closeLabels([CONFIG, SETTINGS]);
    if (id) {
      await call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg);
        await vscode.window.tabGroups.close(tabs); return tabs.length;`, id).catch(() => 0);
    }
    if (unlock) await call('await vscode.commands.executeCommand("workbench.action.unlockEditorGroup"); return true;').catch(() => {});
    await setting('agentTower.chat.codex.channels', undefined).catch(() => {});
  }
}

module.exports = { run };
