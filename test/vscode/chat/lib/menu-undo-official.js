// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Undo and Redo do in Claude Code's own panel, for test/vscode/chat/run.js, beside lib/menu-undo.js, which checks
 * Agent Tower's pages: in the window lib/cc-compare.js prepares, Claude Code's panel is opened in an editor tab, words
 * are typed in its message box, and each way to undo and redo is tried in turn: the keys, the Command Palette's Undo and
 * Redo, and on Linux and Windows the Edit menu of the window's menu bar (opened with a click on Edit, the item taken
 * with the arrow keys and Enter). The step judges nothing of the panel: a note after each says what its box holds
 * and where the focus is, for comparing Agent Tower's pages with it. It is taken only when AGENT_TOWER_CHAT_UI_STEPS
 * names it, since run.js then installs Claude Code's extension from the marketplace beside Agent Tower.
 */
const cc = require('./cc-compare');
const cx = require('./cx-compare');
const { keysOf, pressRaw } = require('./box-edit-keys');
const { MENU_BAR } = require('./menu-undo');
const { until, sleep } = require('./window');
const { front } = require('./window-front');

const I = cc.internals;
const KEYS = keysOf(process.platform);
const WORDS = 'one two';

/* In the panel's page: its message box marked, the lowest editable element shown; whether there is one. */
function markBox() {
  const all = [...document.querySelectorAll('[contenteditable]:not([contenteditable="false"]), textarea')].filter((e) => e.getClientRects().length);
  all.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
  for (const e of document.querySelectorAll('[data-mu-box]')) e.removeAttribute('data-mu-box');
  if (all[0]) all[0].setAttribute('data-mu-box', '');
  return !!all[0];
}
/* In the panel's page: the box's words and where the focus is. */
function boxNow() {
  const b = document.querySelector('[data-mu-box]');
  const text = !b ? null : b.tagName === 'TEXTAREA' ? b.value : (b.innerText || '').replace(/\n+$/, '');
  return { text, focused: !!b && document.activeElement === b, frame: document.hasFocus() };
}

/* t: { page, call, check, shot, out, prepared } */
async function run(t) {
  const { page, call, check, prepared: prep } = t;
  if (!prep) { console.log('  note  menu-undo-official is taken only when AGENT_TOWER_CHAT_UI_STEPS names it, since it installs Claude Code\'s extension from the marketplace'); return; }
  const installed = await call('const e = vscode.extensions.getExtension("anthropic.claude-code"); return e ? e.packageJSON.version : "";').catch(() => '');
  if (!check(!!installed, "menu-undo-official: Claude Code's own extension is installed beside Agent Tower", installed)) return;
  const was = await call('return vscode.workspace.getConfiguration().inspect("claudeCode.preferredLocation").globalValue;').catch(() => undefined);
  const cdp = KEYS.mac ? await page.context().newCDPSession(page) : null;
  const press = async (combo) => { if (cdp && KEYS.raw.includes(combo)) await pressRaw(cdp, combo); else await page.keyboard.press(combo); };
  try {
    await I.layout(t, I.PLACES.mid);
    await call('await vscode.workspace.getConfiguration().update("claudeCode.preferredLocation", "panel", vscode.ConfigurationTarget.Global); return true;').catch(() => {});
    await call('await vscode.commands.executeCommand("claude-vscode.editor.open", undefined, undefined, vscode.ViewColumn.One, undefined, undefined, { programmatic: "pin-to-panel" }); return true;').catch(() => {});
    const f = await I.shown(t, 'official', await I.regionOf(t, I.PLACES.mid), '', 60000);
    if (!check(!!f, "menu-undo-official: Claude Code's panel opens in an editor tab")) return;
    await cx.dismissDialogs(page).catch(() => {});
    if (!check(await f.evaluate(markBox).catch(() => false), "menu-undo-official: the panel has a message box")) return;
    const read = () => f.evaluate(boxNow).catch((e) => ({ error: e.message }));
    const typed = async () => {
      await f.click('[data-mu-box]', { timeout: 8000 }).catch(() => {});
      await press(KEYS.selectAll);
      await page.keyboard.press('Backspace');
      await sleep(200);
      await page.keyboard.type(WORDS, { delay: 10 });
      await until(async () => (await read()).text === WORDS, 3000, 50);
      return read();
    };
    const palette = async (label) => {
      await page.keyboard.press('F1');
      const open = await until(() => page.evaluate(() => !!document.activeElement && !!document.activeElement.closest('.quick-input-widget')), 5000, 50);
      if (!open) return 'the Command Palette did not open';
      await page.keyboard.type(label, { delay: 10 });
      /* The row is lit with the arrow keys and taken with Enter, as the palette is used from the keyboard. */
      const lit = () => page.evaluate((l) => {
        const rows = [...document.querySelectorAll('.quick-input-widget .quick-input-list .monaco-list-row')];
        const on = rows.find((r) => r.classList.contains('focused'));
        return { any: rows.some((r) => ((r.querySelector('.label-name') || {}).textContent || '').trim() === l),
          on: on ? ((on.querySelector('.label-name') || {}).textContent || '').trim() : '' };
      }, label);
      const listed = await until(async () => ((await lit()).any ? true : null), 5000, 50);
      if (!listed) { await page.keyboard.press('Escape'); return `no row "${label}" in the Command Palette`; }
      for (let n = 0; n < 40 && (await lit()).on !== label; n++) await page.keyboard.press('ArrowDown');
      if ((await lit()).on !== label) { await page.keyboard.press('Escape'); return `"${label}" not lit in the Command Palette`; }
      await page.keyboard.press('Enter');
      return '';
    };
    const menu = async (label) => {
      const edit = page.locator('.menubar .menubar-menu-button').filter({ hasText: /^\s*Edit\s*$/ });
      if (!(await edit.count())) return 'no Edit in the menu bar';
      await edit.first().click();
      const lit = () => page.locator('.monaco-menu .action-item.focused .action-label').first().textContent({ timeout: 500 }).then((x) => String(x || '').trim(), () => '');
      for (let n = 0; n < 12 && (await lit()) !== label; n++) await page.keyboard.press('ArrowDown');
      if ((await lit()) !== label) { await page.keyboard.press('Escape'); return `${label} not lit`; }
      await page.keyboard.press('Enter');
      return '';
    };
    /* Each way is tried with the window holding the system's focus, as lib/menu-undo.js tries Agent Tower's pages. */
    const focused = () => call('return vscode.window.state.focused === true;').catch(() => null);
    const tryIt = async (what, how) => {
      if ((await focused()) !== true) await front(page, null, focused, 5000);
      const before = await typed();
      const failed = await how();
      await sleep(1500);
      const after = await read();
      const focus = await page.evaluate(() => { const a = document.activeElement; return a ? `${a.tagName}.${String(a.className || '').split(' ')[0]}` : ''; }).catch(() => '');
      console.log(`  note  menu-undo-official: ${what}: ${JSON.stringify(before.text)} -> ${JSON.stringify(after.text)}${failed ? ` (${failed})` : ''}; the window's focus ${focus}, the panel's frame ${after.frame ? 'has' : 'has not'} it`);
      return after;
    };
    await tryIt(`the key's Undo (${KEYS.undo})`, () => press(KEYS.undo).then(() => ''));
    await tryIt("the Command Palette's Undo", () => palette('Undo'));
    if (MENU_BAR) await tryIt("the Edit menu's Undo", () => menu('Undo'));
    await t.shot('muo1-official-after-menu', { features: ['Undo and Redo from the menus, in the Claude Code panel'], part: '#workbench\\.parts\\.editor',
      expect: "Claude Code's own panel in an editor tab, the words \"one two\" in its message box or taken back, after an Undo from the window's menus; the panel as it is, for comparing." });
  } finally {
    await call('await vscode.workspace.getConfiguration().update("claudeCode.preferredLocation", arg, vscode.ConfigurationTarget.Global); return true;', was).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
    if (cdp) await cdp.detach().catch(() => {});
  }
}

module.exports = { run };
