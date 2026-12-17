// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The / list and the model menu of each agent's page in a chat 392px wide, for test/vscode/chat/run.js, in Dark
 * Modern, Light Modern and High Contrast: each menu floats over the conversation as the Claude Code panel's new look
 * stands its menus over its message box (lib/menu-float.js), the bottom bar as high as before and the log keeping its
 * room under its last row; the / list's foot 7px over the box's panel and its left end on the box's; the model menu's
 * foot 8px over the inside of the box's edge on a Claude Code or OpenCode page and 4px over the panel on a Codex page,
 * whose panel has Work locally joined to the top of the box. The pages: a Claude Code conversation on the
 * stand-in claude program after one turn (the claude-look-sizes profile and turn), an OpenCode conversation on the fake
 * backend after one turn, and a Codex conversation with an earlier turn on the stand-in app-server
 * (test/fake-codex/hidden-model.js). Each reading is noted with the page's width. The theme, the layout, the channels
 * and the tabs are put back as they were.
 */
const path = require('path');
const { kit } = require('./t1-menu');
const { readFloat, checkFloat } = require('./menu-float');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE_CODEX = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const CODEX_EXTRA = path.join(ROOT, 'test', 'fake-codex', 'hidden-model.js');
const CODEX_THREAD = '01a2cafe-0000-7000-8000-0000000000f1';
/* A channel of its own: the engine keeps a channel's app-server by its name, and the steps after this one start their
   stand-ins with other settings. */
const CODEX_CHANNEL = 'Codex stand-in for narrow menus';
const EDITOR_GROUP = '#workbench\\.parts\\.editor .editor-group-container.active';
/* The chat's width, one the Claude Code panel's new look was measured at. */
const WIDTH = 392;
const THEMES = [
  { key: 'dark', id: 'Default Dark Modern', body: 'vscode-dark', name: 'Dark Modern' },
  { key: 'light', id: 'Default Light Modern', body: 'vscode-light', name: 'Light Modern' },
  { key: 'hc', id: 'Default High Contrast', body: 'vscode-high-contrast', name: 'High Contrast' },
];
const TRUST_ASK = 'Trust the work plan hooks in Codex?';
const dialogText = (page) => page.evaluate(() => { const b = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent); return b ? b.innerText : ''; }).catch(() => '');
const dialogButton = (page, label) => page.locator('.monaco-dialog-box .dialog-buttons .monaco-button', { hasText: new RegExp(`^${label}$`) }).first().click({ timeout: 5000 }).then(() => true, () => false);

/* The pictures, one for each page, theme and menu. */
function pictures(shot) {
  return {
    'nm-claude-dark-slash': (o) => shot('nm-claude-dark-slash', o), 'nm-claude-dark-model': (o) => shot('nm-claude-dark-model', o),
    'nm-claude-light-slash': (o) => shot('nm-claude-light-slash', o), 'nm-claude-light-model': (o) => shot('nm-claude-light-model', o),
    'nm-claude-hc-slash': (o) => shot('nm-claude-hc-slash', o), 'nm-claude-hc-model': (o) => shot('nm-claude-hc-model', o),
    'nm-opencode-dark-slash': (o) => shot('nm-opencode-dark-slash', o), 'nm-opencode-dark-model': (o) => shot('nm-opencode-dark-model', o),
    'nm-opencode-light-slash': (o) => shot('nm-opencode-light-slash', o), 'nm-opencode-light-model': (o) => shot('nm-opencode-light-model', o),
    'nm-opencode-hc-slash': (o) => shot('nm-opencode-hc-slash', o), 'nm-opencode-hc-model': (o) => shot('nm-opencode-hc-model', o),
    'nm-codex-dark-slash': (o) => shot('nm-codex-dark-slash', o), 'nm-codex-dark-model': (o) => shot('nm-codex-dark-model', o),
    'nm-codex-light-slash': (o) => shot('nm-codex-light-slash', o), 'nm-codex-light-model': (o) => shot('nm-codex-light-model', o),
    'nm-codex-hc-slash': (o) => shot('nm-codex-hc-slash', o), 'nm-codex-hc-model': (o) => shot('nm-codex-hc-model', o),
  };
}

/* t: { page, call, ext, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, folder, root } = t;
  const k = kit(t);
  const picture = pictures(shot);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const claudeWas = await k.channels();
  const codexWas = await call('const i = vscode.workspace.getConfiguration("agentTower.chat.codex").inspect("channels"); return i && i.globalValue !== undefined ? i.globalValue : null;');
  const setTheme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const single = () => call('return vscode.commands.executeCommand("workbench.action.editorLayoutSingle");').catch(() => {});
  const log = path.join(root, 'narrow-menus.jsonl');
  /* The chat pages open now, to tell a new one by. */
  const pagesNow = async () => new Set((await ext('return api.test.chatPages();')) || []);
  const newPage = async (before) => until(async () => ((await ext('return api.test.chatPages();')) || []).find((x) => !before.has(x)) || null, 20000);

  /* The chat's group about WIDTH wide beside an empty one, the page `f` in it measured until its width is WIDTH, as
     near as whole device pixels let it be: within one of them, which in a window zoomed out, as on a macOS runner, is
     more than a CSS pixel (1.44 at level -2), so that 392 may read 391 or 393 there. */
  let onePx = 1;
  const isWide = (w) => Math.abs(w - WIDTH) < onePx;
  const narrow = async (f) => {
    const all = await page.evaluate(() => { const e = document.querySelector('#workbench\\.parts\\.editor'); return e ? e.getBoundingClientRect().width : 0; });
    let share = all ? WIDTH / all : 0.3;
    let width = 0;
    for (let i = 0; i < 5; i++) {
      await call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', share);
      await sleep(500);
      const [w, dpr] = await f.evaluate(() => [window.innerWidth, window.devicePixelRatio || 1]).catch(() => [0, 1]);
      width = w;
      onePx = Math.max(1, 1 / dpr);
      if (isWide(width) || !all) break;
      share += (WIDTH - width) / all;
    }
    return width;
  };

  /* The / list and then the model menu of page `p` in each theme, checked and pictured. */
  const menus = async (p) => {
    for (const th of THEMES) {
      await setTheme(th.id);
      const themed = await until(() => p.f.evaluate((c) => document.body.classList.contains(c) || null, th.body), 10000);
      check(!!themed, `the ${p.name} page takes ${th.name}`);
      await sleep(400);
      await page.mouse.move(2, 450);

      const shutList = await p.f.evaluate(readFloat, 'menu');
      await p.f.fill('#input', '');
      await p.f.click('#input');
      await page.keyboard.type('/', { delay: 30 });
      const listed = await until(() => p.f.evaluate(() => { const m = document.getElementById('menu'); return m && !m.hidden && m.querySelectorAll('.menu-item').length ? true : null; }), 10000);
      const openList = await p.f.evaluate(readFloat, 'menu');
      if (check(!!listed, `"/" opens the ${p.name} page's / list in ${th.name}`, openList)) {
        checkFloat(check, shutList, openList, { name: `the ${p.name} page's / list in ${th.name}`, gap: 7, left: true });
        if (openList.menu) {
          console.log(`  note  ${p.name}, ${th.name}, page ${p.width}px: the / list ${Math.round(openList.menu.right - openList.menu.left)}px wide, its foot ${(openList.box.top - openList.menu.bottom).toFixed(1)}px over the box's panel${openList.box.joined ? ` (from ${openList.box.joined})` : ''}, its left ${(openList.menu.left - openList.box.left).toFixed(1)}px from the box's, the bottom bar ${shutList.bar.height.toFixed(1)}px shut and ${openList.bar.height.toFixed(1)}px open`);
        }
        await picture[`nm-${p.key}-${th.key}-slash`]({ features: ['narrow-menus'], part: EDITOR_GROUP,
          expect: `A ${p.name} conversation in a narrow chat tab, about ${WIDTH}px wide, in the ${th.name} theme. Its "/" menu is open just above the message box, which holds "/": as wide as the box, its left edge on the box's left edge, its lower edge a few pixels over the box's top edge${p.key === 'codex' ? ' and over the "Work locally" row joined to the top of the box, which stays whole in view between them' : ''}. The menu covers the conversation's rows behind it; the rows above the menu are drawn as usual, and no plain band of the page's ground runs across the page between them and the menu. Under the menu the message box and the row of buttons under its words are as in a page with no menu open.` });
      }
      await p.f.press('#input', 'Escape').catch(() => {});
      await p.f.fill('#input', '');
      await until(() => p.f.evaluate(() => document.getElementById('menu').hidden || null), 5000);

      const shutModels = await p.f.evaluate(readFloat, 'modelMenu');
      await p.f.click('#model', { timeout: 5000 }).catch(() => {});
      const shown = await until(() => p.f.evaluate(() => { const m = document.getElementById('modelMenu'); return m && !m.hidden && m.getClientRects().length ? true : null; }), 10000);
      const openModels = await p.f.evaluate(readFloat, 'modelMenu');
      if (check(!!shown, `the model button opens the ${p.name} page's model menu in ${th.name}`, openModels)) {
        checkFloat(check, shutModels, openModels, { name: `the ${p.name} page's model menu in ${th.name}`, gap: p.modelGap, inside: p.key !== 'codex' });
        if (openModels.menu) {
          console.log(`  note  ${p.name}, ${th.name}, page ${p.width}px: the model menu ${Math.round(openModels.menu.right - openModels.menu.left)}px wide, its foot ${(openModels.box.top - openModels.menu.bottom).toFixed(1)}px over the box's panel${openModels.box.joined ? ` (from ${openModels.box.joined})` : ''}, the bottom bar ${shutModels.bar.height.toFixed(1)}px shut and ${openModels.bar.height.toFixed(1)}px open`);
        }
        await page.mouse.move(2, 450);
        await picture[`nm-${p.key}-${th.key}-model`]({ features: ['narrow-menus'], part: EDITOR_GROUP,
          expect: `The same ${p.name} conversation in the narrow chat tab in the ${th.name} theme, its model menu open over the conversation just above the message box: the list of models with the one in use marked, its lower edge a few pixels over the box's top edge${p.key === 'codex' ? ' and over the "Work locally" row joined to it, which stays whole in view' : ''}, as wide as the box or nearly so. The rows of the conversation above the menu are drawn as usual, with no plain band of the page's ground between them and the menu, and the message box under it is as in a page with no menu open.` });
      }
      await page.keyboard.press('Escape').catch(() => {});
      await until(() => p.f.evaluate(() => document.getElementById('modelMenu').hidden || null), 5000);
    }
  };

  try {
    // NM1. A Claude Code conversation after one turn on the stand-in.
    await k.standIn('Stand-in narrow menus', 'claude-look-sizes', log);
    await k.trust(folder);
    const c = await k.open();
    if (check(!!c.f && (await c.f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page', c.id)) {
      const went = await k.send(c.f, log, '[turn:claude-look-sizes] look');
      const idle = went && await until(() => c.f.evaluate(() => (document.body.dataset.status === 'idle' && /One problem/.test(document.getElementById('log').textContent)) || null), 60000, 500);
      check(!!idle, 'the Claude Code conversation has its turn', went);
      const width = await narrow(c.f);
      check(isWide(width), `the Claude Code page is ${WIDTH}px wide`, width);
      await menus({ key: 'claude', name: 'Claude Code', f: c.f, width, modelGap: 8 });
    }
    await single();
    if (c.id) await k.close(c.id);
    await k.putBack(claudeWas).catch(() => {});

    // NM2. An OpenCode conversation after one turn on the fake backend.
    const before = await pagesNow();
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    const oid = await newPage(before);
    const o = oid ? await frameWith(page, 'body[data-agent="OpenCode"] #input', 20000, oid) : null;
    if (check(!!o, 'New Conversation opens an OpenCode chat page', oid)) {
      await o.fill('#input', 'Wait 1 seconds, then reply with only the word Ready.');
      await o.press('#input', 'Enter');
      const replied = await until(() => o.evaluate(() => (document.body.dataset.status !== 'working' && /\bReady\b/.test(document.getElementById('log').textContent)) || null), 30000, 500);
      check(!!replied, 'the OpenCode conversation has its turn');
      const width = await narrow(o);
      check(isWide(width), `the OpenCode page is ${WIDTH}px wide`, width);
      await menus({ key: 'opencode', name: 'OpenCode', f: o, width, modelGap: 8 });
    }
    await single();
    if (oid) await k.close(oid);

    // NM3. A Codex conversation with an earlier turn on the stand-in app-server.
    await call('await vscode.workspace.getConfiguration("agentTower.chat").update("codex.channels", arg, vscode.ConfigurationTarget.Global); return true;',
      [{ name: CODEX_CHANNEL, program: process.execPath, args: [FAKE_CODEX], env: { FAKE_CODEX_EXTRA: CODEX_EXTRA, FAKE_CODEX_THREAD_MODEL: 'gpt-5.6-sol', FAKE_CODEX_HIDDEN_THREAD: CODEX_THREAD } }]);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', CODEX_THREAD).catch(() => {});
    const x = await until(async () => {
      const d = await dialogText(page);
      if (d && d.includes(TRUST_ASK)) { await dialogButton(page, 'Cancel'); return null; }
      return frameWith(page, 'body[data-agent="Codex"] #input', 1000, CODEX_THREAD);
    }, 45000);
    if (check(!!x, 'a Codex conversation with an earlier turn opens a Codex chat page')) {
      await until(() => x.evaluate(() => (!/Loading/.test(document.getElementById('model').textContent) && /Earlier answer/.test(document.getElementById('log').textContent)) || null), 20000);
      const width = await narrow(x);
      check(isWide(width), `the Codex page is ${WIDTH}px wide`, width);
      await menus({ key: 'codex', name: 'Codex', f: x, width, modelGap: 4 });
    }
    await single();
    if (x) await k.close(CODEX_THREAD);
  } finally {
    await single();
    await setTheme(themeWas === undefined ? null : themeWas).catch(() => {});
    await k.putBack(claudeWas).catch(() => {});
    await call('await vscode.workspace.getConfiguration("agentTower.chat").update("codex.channels", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;', codexWas).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run };
