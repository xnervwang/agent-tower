// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The bell after the title of a chat tab whose reply has not been read, for test/vscode/chat/run.js on the fake backend,
 * set beside the bell Agent Tower's session list draws for the same conversation (src/page/session-list-page.js, a
 * stroked drawing in the colour of the text). A conversation answered and marked unread opens in an editor group of its
 * own; its tab's label is its title followed by src/envelope.js BELL. Next to it, in the same group, a webview panel for
 * each character that could stand in its place is titled with that character, so that each is drawn by the tab row's
 * own font in the window's own fallback, as a tab title would be: one picture of the row in a dark and in a light
 * theme, the same two at a larger zoom, and the session list's row in each theme. The group, its tabs and the theme are
 * put back.
 */
const path = require('path');
const sessionList = require('./session-list');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const { BELL } = require(path.join(ROOT, 'src', 'envelope.js'));
const ROW = '#workbench\\.parts\\.editor .editor-group-container.active .tabs-and-actions-container';
const SIDEBAR = '#workbench\\.parts\\.sidebar';
const THEMES = { light: 'Default Light Modern', dark: 'Default Dark Modern' };
const WORKBENCH = { light: 'vs', dark: 'vs-dark' };
const VIEW = 'agentTower.chat.chat';
const TITLE = 'Bell tab';
/* Each character tried, after the letter of its panel's title: U+1F514 with the text variation selector, U+1F56D
   RINGING BELL, U+237E BELL SYMBOL, U+2407 SYMBOL FOR BELL, and U+1F514 alone, the bell drawn now. */
const CANDIDATES = [['a', '\u{1F514}\uFE0E'], ['b', '\u{1F56D}'], ['c', '\u237E'], ['d', '\u2407'], ['z', '\u{1F514}']];

/* t: { page, call, ext, check, shot, until, sleep } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const zoomWas = await call('return vscode.workspace.getConfiguration().inspect("window.zoomLevel").globalValue;');
  const setTheme = async (which) => {
    await call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', THEMES[which]);
    await until(() => page.evaluate((c) => { const wb = document.querySelector('.monaco-workbench'); return !!wb && wb.classList.contains(c); }, WORKBENCH[which]), 10000);
    await sleep(600);
  };
  const zoom = (level) => call('await vscode.workspace.getConfiguration("window").update("zoomLevel", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;', level);
  const clear = () => call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "${VIEW}")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], label: x.label, active: x.isActive, group: x.group.viewColumn }));`);
  const tabOf = async (id) => ((await tabs()) || []).find((x) => x.id === id) || null;
  const snapshot = (id) => ext('return api.test.snapshot(arg);', id).catch(() => null);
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
    /* Into a group of its own to the right, so that the tabs earlier steps left open are not in the pictured row. */
    const groups = await call('return vscode.window.tabGroups.all.length;');
    await call('await vscode.commands.executeCommand("workbench.action.moveEditorToLastGroup"); await vscode.commands.executeCommand("workbench.action.moveEditorToNextGroup"); return true;');
    const moved = await until(async () => { const x = await tabOf(id); return x && x.group === groups + 1 ? x : null; }, 10000, 200);
    check(!!moved, `tab bell: the conversation's tab moves into a new editor group, the ${groups + 1}th`, await tabOf(id));
    const column = (moved || await tabOf(id) || {}).group || groups + 1;
    await call('return vscode.commands.executeCommand("agentTower.chat.markUnread", arg);', id);
    const want = `${TITLE} ${BELL}`;
    const marked = await until(async () => { const x = await tabOf(id); return x && x.label === want ? x : null; }, 20000, 200);
    check(!!marked, `tab bell: marked unread, the tab's label is its title and the bell (${JSON.stringify(want)})`, await tabOf(id));
    await call(`globalThis.__agentTowerBellTry = arg.list.map(([k, c]) => vscode.window.createWebviewPanel("agentTowerBellTry", k + " " + c,
      { viewColumn: arg.column, preserveFocus: true }, {})); return true;`, { list: CANDIDATES, column });
    const labels = () => page.evaluate((s) => [...document.querySelectorAll(`${s} .tab .label-name`)].map((n) => n.textContent), ROW);
    const all = await until(async () => { const l = await labels(); return l.length === CANDIDATES.length + 1 ? l : null; }, 10000, 200);
    check(!!all, 'tab bell: the group holds the conversation\'s tab and one panel for each character tried', await labels());
    const words = (which) => `The tab row of the right-hand editor group in a ${which} theme: a chat tab titled "${TITLE}" followed by its bell, then `
      + `five tabs titled with a letter and a character: a U+1F514 U+FE0E, b U+1F56D, c U+237E, d U+2407, z U+1F514. Each character is either drawn or a box.`;
    for (const [n, which] of [[1, 'dark'], [2, 'light']]) {
      await setTheme(which);
      await clear();
      await page.mouse.move(5, 5);
      const o = { on: page, part: ROW, features: ['tab-bell'], settle: 800, expect: words(which) };
      if (n === 1) await shot('tab-bell-01-dark', o); else await shot('tab-bell-02-light', o);
    }
    await zoom(3);
    await sleep(1500);
    for (const [n, which] of [[3, 'dark'], [4, 'light']]) {
      await setTheme(which);
      await clear();
      await page.mouse.move(5, 5);
      const o = { on: page, part: ROW, features: ['tab-bell'], settle: 800, expect: `${words(which)} The window is zoomed in three steps.` };
      if (n === 3) await shot('tab-bell-03-dark-zoomed', o); else await shot('tab-bell-04-light-zoomed', o);
    }
    await zoom(zoomWas === undefined ? null : zoomWas);
    await sleep(1500);
    for (const [n, which] of [[5, 'dark'], [6, 'light']]) {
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
        expect: `Agent Tower's session list in a ${which} theme; the row "${TITLE}" ends with a bell drawn in lines in the colour of the text.` };
      if (n === 5) await shot('tab-bell-05-list-dark', o); else await shot('tab-bell-06-list-light', o);
    }
  } finally {
    await call('for (const p of globalThis.__agentTowerBellTry || []) p.dispose(); globalThis.__agentTowerBellTry = []; return true;').catch(() => {});
    if (id) await sl.closeLoaded(id).catch(() => {});
    await zoom(zoomWas === undefined ? null : zoomWas).catch(() => {});
    await call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', themeWas).catch(() => {});
  }
}

module.exports = { run, CANDIDATES };
