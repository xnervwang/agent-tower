// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The bell of a reply not read yet on a chat tab, for test/vscode/chat/run.js on the fake backend, beside the bell
 * Agent Tower's session list draws for the same conversation (src/page/session-list-page.js, a stroked drawing in the
 * colour of the text). VS Code draws a tab's title as text alone, and no character draws a bell of one colour on every
 * system, so the tab carries its bell on its icon (chat/src/host/logo.js TAB_UNREAD): the session list's bell, white
 * edged in black, on the icon's bottom right corner. A conversation answered and marked unread, in an editor group of
 * its own so that the tabs earlier steps left are not in its pictures, has the icon with the bell, read pixel by pixel,
 * and its title with nothing after it, in a dark and a light theme; the session list's row has its own bell in each.
 * Brought to the front, the tab has the plain icon again. The group, its tab and the theme are put back.
 */
const path = require('path');
const sessionList = require('./session-list');
const { readIcon, wrongIn, iconName, fileOf, isUnread } = require('./tab-icons');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const { COLOUR, TEXT } = require(path.join(ROOT, 'src', 'envelope.js'));
/* The tab row of the editor group the step's tab is in, marked so in the window for its pictures. */
const ROW = '[data-agent-tower-bell-row]';
const SIDEBAR = '#workbench\\.parts\\.sidebar';
const THEMES = { light: 'Default Light Modern', dark: 'Default Dark Modern' };
const WORKBENCH = { light: 'vs', dark: 'vs-dark' };
const VIEW = 'agentTower.chat.chat';
const TITLE = 'Bell tab';

/* t: { page, call, ext, check, shot, until, sleep } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const setTheme = async (which) => {
    await call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', THEMES[which]);
    await until(() => page.evaluate((c) => { const wb = document.querySelector('.monaco-workbench'); return !!wb && wb.classList.contains(c); }, WORKBENCH[which]), 10000);
    await sleep(600);
  };
  const clear = () => call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "${VIEW}")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], label: x.label, active: x.isActive, group: x.group.viewColumn }));`);
  const tabOf = async (id) => ((await tabs()) || []).find((x) => x.id === id) || null;
  const snapshot = (id) => ext('return api.test.snapshot(arg);', id).catch(() => null);
  /* The image the tab row draws as the icon of the tab labelled `label`, and the tab row of its group marked for the
     pictures. */
  const iconOf = (label) => page.evaluate(([l, mark]) => {
    for (const el of document.querySelectorAll('.tabs-container .tab')) {
      const n = el.querySelector('.label-name');
      if (!n || n.textContent !== l) continue;
      const row = el.closest('.tabs-and-actions-container');
      for (const r of document.querySelectorAll(`[${mark}]`)) if (r !== row) r.removeAttribute(mark);
      if (row) row.setAttribute(mark, '');
      const icon = el.querySelector('.monaco-icon-label-iconpath');
      return icon ? icon.style.backgroundImage : '';
    }
    return '';
  }, [label, 'data-agent-tower-bell-row']);
  /* What that icon draws (tab-icons.js readIcon). */
  const pixelsOf = async (image) => {
    const url = (/url\("?([^")]+)"?\)/.exec(String(image || '')) || [])[1];
    return url ? page.evaluate(readIcon, url).catch((e) => ({ error: String((e && e.message) || e) })) : { error: 'no icon URL' };
  };
  const sl = sessionList.create({ page, call, until, sleep });
  let id = '';
  try {
    const known = ((await tabs()) || []).map((x) => x.id);
    await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");');
    id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
    if (!check(!!id, 'tab bell: a new conversation opens in a tab of its own', await tabs())) return;
    await sl.loaded(id);
    await ext('await api.test.send(arg, "Say: Ready."); return true;', id);
    const answered = await until(async () => { const s = await snapshot(id); return s && s.activity === 'stopped' && Number(s.lastUserAt) > 0 && s.lastReplyAt ? s : null; }, 30000);
    if (!check(!!answered, 'tab bell: its message is answered', await snapshot(id))) return;
    await ext('return api.test.rename(arg.id, arg.title);', { id, title: TITLE });
    /* Into a group of its own, after the last one. */
    const groups = await call('return vscode.window.tabGroups.all.length;');
    await call('await vscode.commands.executeCommand("workbench.action.moveEditorToLastGroup"); await vscode.commands.executeCommand("workbench.action.moveEditorToNextGroup"); return true;');
    const moved = await until(async () => { const x = await tabOf(id); return x && x.group === groups + 1 && x.label === TITLE ? x : null; }, 10000, 200);
    check(!!moved, `tab bell: the conversation's tab, titled "${TITLE}", moves into a new editor group, the ${groups + 1}th`, await tabOf(id));
    const plain = { dark: iconName('opencode', 'stopped', 'dark'), light: iconName('opencode', 'stopped', 'light') };
    check(fileOf(await iconOf(TITLE)) === plain.dark || fileOf(await iconOf(TITLE)) === plain.light, 'tab bell: read, its icon is the plain stopped one', fileOf(await iconOf(TITLE)));
    await call('return vscode.commands.executeCommand("agentTower.chat.markUnread", arg);', id);
    for (const [n, which] of [[1, 'dark'], [2, 'light']]) {
      await setTheme(which);
      const want = iconName('opencode', 'stopped', which, true);
      const got = await until(async () => { const x = await tabOf(id); const f = fileOf(await iconOf(TITLE)); return x && x.label === TITLE && f === want ? { label: x.label, icon: f } : null; }, 20000, 200);
      const now = { tab: await tabOf(id), icon: fileOf(await iconOf(TITLE)) };
      check(!!got, `tab bell, ${which} theme: marked unread, the tab's icon is the stopped one with the bell (${want}) and its title "${TITLE}" with nothing after it`, now);
      check(!!now.tab && !now.tab.label.includes(COLOUR) && !now.tab.label.includes(TEXT) && isUnread(now.icon), `tab bell, ${which} theme: no bell character in the tab's title`, now);
      const wrong = wrongIn(await pixelsOf(await iconOf(TITLE)), 'opencode', 'stopped', which, true);
      check(!wrong.length, `tab bell, ${which} theme: the icon is drawn as the white O on its blue square with no dot, and a white bell edged in black on its bottom right corner`, wrong);
      await clear();
      await page.mouse.move(5, 5);
      const o = { on: page, part: ROW, features: ['tab-bell'], settle: 800,
        expect: `The tab row of an editor group in a ${which} theme with one chat tab, titled "${TITLE}" with nothing after it. Its icon is a blue rounded square with a white O, and on its bottom right corner a small white bell edged in black, the mark of a reply not read. Not: a golden bell, a box or any other mark after the title; a dot on the icon.` };
      if (n === 1) await shot('tab-bell-01-dark', o); else await shot('tab-bell-02-light', o);
    }
    for (const [n, which] of [[3, 'dark'], [4, 'light']]) {
      await setTheme(which);
      if (!check(!!await sl.show(), `tab bell, ${which} theme: Agent Tower's session list shows`)) continue;
      await sl.themed(which === 'light');
      const bell = await until(() => sl.sl.evaluate((x) => {
        const r = [...document.querySelectorAll('.sl-row')].find((y) => y.querySelector('.sl-title') && y.querySelector('.sl-title').textContent === x && !y.closest('.sl-section[data-key="closed"]'));
        return r && r.querySelector('.sl-unread svg') ? r.querySelector('.sl-unread').innerHTML : null;
      }, TITLE), 20000, 300);
      check(!!bell, `tab bell, ${which} theme: the session list's row "${TITLE}" ends with its drawn bell`, bell);
      await sl.away();
      await clear();
      const o = { on: page, part: SIDEBAR, features: ['tab-bell'],
        expect: `Agent Tower's session list in a ${which} theme; the row "${TITLE}" ends with a bell drawn in lines in the colour of the text, the same bell the tab's icon carries.` };
      if (n === 3) await shot('tab-bell-03-list-dark', o); else await shot('tab-bell-04-list-light', o);
    }
    /* Marked while it was in front, it stays unread until another tab has been in front (chat/src/host/unread-marks.js):
       the first group's tab comes to the front, then the step's tab again, which reads it: the plain icon again. */
    await call('await vscode.commands.executeCommand("workbench.action.focusFirstEditorGroup"); return true;');
    await until(async () => { const x = await tabOf(id); const front = await call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t ? t.label : "";'); return x && front !== TITLE ? true : null; }, 10000, 200);
    await sleep(500);
    await page.locator('.tabs-container .tab', { hasText: TITLE }).first().click();
    const read = await until(async () => { const x = await tabOf(id); const f = fileOf(await iconOf(TITLE)); return x && x.active && x.label === TITLE && (f === plain.dark || f === plain.light) ? { label: x.label, icon: f } : null; }, 20000, 300);
    check(!!read, 'tab bell: brought to the front, the tab is read and its icon is the plain stopped one again', { tab: await tabOf(id), icon: fileOf(await iconOf(TITLE)) });
  } finally {
    if (id) await sl.closeLoaded(id).catch(() => {});
    await call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', themeWas).catch(() => {});
  }
}

module.exports = { run };
