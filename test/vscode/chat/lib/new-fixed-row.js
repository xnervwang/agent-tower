// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model menu's row that says what the settings of an agent's new conversations fix, on a new conversation's page of
 * each agent, for test/vscode/chat/run.js on the stand-ins (a Claude Code conversation on helper/claude-stand-in.js, a
 * Codex one on test/fake-codex-app-server.js, an Antigravity one on test/fake-agy.js, an OpenCode one on the fake
 * backend). With agentTower.chat.<agent>NewConversationModel or ...Effort set, the model menu has, over its last row,
 * Set as default for new conversations, a row that names the model and the effort set (chat/media/composer.js
 * newFixedRow): Claude Code's with both set, Codex's with the model alone, Antigravity's with the effort alone and
 * OpenCode's with both. The row's words are not cut off and stay in the menu, its tooltip names the setting, and a
 * click on it (on the OpenCode page, Up until the keys light it, then Enter) opens the Settings editor at that
 * setting, or at the two of the agent's when both are set
 * (chat/src/host/new-settings.js openFixed). Once both of OpenCode's are taken out while its page is open, its menu has
 * no such row and ends at Set as default for new conversations. The settings, the channels and the tabs opened are put
 * back.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { kit } = require('./t1-menu');

const REPO = path.join(__dirname, '..', '..', '..', '..');
const CODEX_STAND_IN = path.join(REPO, 'test', 'fake-codex-app-server.js');
const AGY_STAND_IN = path.join(REPO, 'test', 'fake-agy.js');
const AGENTS = ['claude', 'codex', 'antigravity', 'opencode'];
const NAMES = { claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode', antigravity: 'Antigravity' };
/* What each agent's settings fix in this step: made-up models, a model the agent lists or not alike. */
const FIXED = {
  claude: { model: 'sonnet', effort: 'high' },
  codex: { model: 'gpt-5.5', effort: '' },
  antigravity: { model: '', effort: 'high' },
  opencode: { model: 'fake/fake-large', effort: 'high' },
};
const keyOf = (agent, part) => `agentTower.chat.${agent === 'opencode' ? 'openCode' : agent}NewConversation${part === 'model' ? 'Model' : 'Effort'}`;

/* In the page: the model menu's row that says what is fixed, and the rows after it, or null while the menu has none. */
function readRow() {
  const menu = document.getElementById('modelMenu');
  const row = menu ? menu.querySelector('.model-new-default .model-new-fixed') : null;
  const shown = (e) => !!e && !e.closest('[hidden]');
  const rows = menu ? [...menu.querySelectorAll('.menu-item')].filter(shown) : [];
  const last = rows[rows.length - 1] || null;
  if (!shown(row)) return { row: null, last: last ? last.textContent : '' };
  const name = row.querySelector('.menu-name');
  const box = menu.getBoundingClientRect();
  const r = row.getBoundingClientRect();
  const n = name.getBoundingClientRect();
  return {
    row: {
      name: name.textContent, desc: (row.querySelector('.menu-desc') || {}).textContent || '', title: row.title,
      /* The words inside the row and the row inside the menu: nothing cut off or out of it. */
      inMenu: r.left >= box.left - 1 && r.right <= box.right + 1, nameIn: n.left >= r.left - 1 && n.right <= r.right + 1,
      cut: name.scrollWidth > name.clientWidth + 1,
      next: row.nextElementSibling ? row.nextElementSibling.textContent : '',
    },
    last: last ? last.textContent : '',
  };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const globalOf = (key) => call('const i = vscode.workspace.getConfiguration().inspect(arg); return i ? (i.globalValue === undefined ? null : i.globalValue) : null;', key);
  const claudeWas = await k.channels();
  const codexWas = await globalOf('agentTower.chat.codex.channels');
  const agyWas = await globalOf('agentTower.chat.antigravity.channels');
  const was = {};
  for (const a of AGENTS) for (const part of ['model', 'effort']) was[keyOf(a, part)] = await globalOf(keyOf(a, part));
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const openNew = {
    claude: () => call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");'),
    codex: () => call('return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");'),
    antigravity: () => call('return vscode.commands.executeCommand("agentTower.chat.newAntigravityConversation");'),
    opencode: () => call('return vscode.commands.executeCommand("agentTower.chat.newOpenCodeConversation");'),
  };
  /* The Settings editor in front, as it shows: { query, keys } of its search box and the settings it lists, or null. */
  const settingsShown = () => page.evaluate(() => {
    const ed = document.querySelector('.settings-editor');
    if (!ed || !ed.offsetParent) return null;
    const q = ed.querySelector('.settings-header .suggest-input-container .view-lines');
    const keys = [...ed.querySelectorAll('.setting-item-contents')].map((e) => (e.querySelector('.setting-item-label') || {}).textContent || '').filter(Boolean);
    return { query: q ? q.innerText.replace(/\u00a0/g, ' ').trim() : '', keys };
  }).catch(() => null);
  const closeSettings = async () => {
    await page.keyboard.press('Escape').catch(() => {});
    if (await page.evaluate(() => { const ed = document.querySelector('.settings-editor'); return !!ed && !!ed.offsetParent; }).catch(() => false)) {
      await call('await vscode.commands.executeCommand("workbench.action.closeActiveEditor"); return true;').catch(() => {});
    }
  };
  const SHOTS = {
    claude: (o) => shot('new-fixed-01-claude', o),
    codex: (o) => shot('new-fixed-02-codex', o),
    antigravity: (o) => shot('new-fixed-03-antigravity', o),
    opencode: (o) => shot('new-fixed-04-opencode', o),
  };
  const standDir = fs.mkdtempSync(path.join(os.tmpdir(), 'new-fixed-row-'));
  const codexHome = path.join(standDir, 'codex-home');
  fs.mkdirSync(codexHome);
  const made = [];
  let last = null;
  try {
    await k.standIn('Stand-in new fixed row', '', path.join(root, 'new-fixed-row-claude.jsonl'));
    await k.setting('agentTower.chat.codex.channels',
      [{ name: 'Stand-in', program: process.execPath, args: [CODEX_STAND_IN], env: { FAKE_CODEX_LOG: path.join(standDir, 'codex.jsonl'), CODEX_HOME: codexHome } }]);
    await k.setting('agentTower.chat.antigravity.channels', [{ name: 'Stand-in', program: process.execPath, args: [AGY_STAND_IN], env: { FAKE_AGY_LOG: path.join(standDir, 'agy.jsonl'), FAKE_AGY_FIRST: String((Math.floor(Date.now() / 100) % 1e8) * 1000 + 1) } }]);
    await k.trust(folder);
    await k.setting('agentTower.chat.claudeNewConversationModel', FIXED.claude.model);
    await k.setting('agentTower.chat.claudeNewConversationEffort', FIXED.claude.effort);
    await k.setting('agentTower.chat.codexNewConversationModel', FIXED.codex.model);
    await k.setting('agentTower.chat.codexNewConversationEffort', undefined);
    await k.setting('agentTower.chat.antigravityNewConversationModel', undefined);
    await k.setting('agentTower.chat.antigravityNewConversationEffort', FIXED.antigravity.effort);
    await k.setting('agentTower.chat.openCodeNewConversationModel', FIXED.opencode.model);
    await k.setting('agentTower.chat.openCodeNewConversationEffort', FIXED.opencode.effort);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    for (const agent of AGENTS) {
      const label = NAMES[agent];
      const known = ((await tabs()) || []).map((x) => x.id);
      await openNew[agent]();
      const id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
      if (!check(!!id, `new fixed row: New ${label} Conversation opens a page`, await tabs())) continue;
      made.push(id);
      const f = await until(() => k.pageOf(id), 30000);
      if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent).catch(() => '')) === label, `new fixed row: the page shows a ${label} conversation`, id)) continue;
      if (await f.evaluate(() => document.getElementById('modelMenu').hidden)) await f.click('#model');
      const got = await until(async () => { const r = await f.evaluate(readRow).catch(() => null); return r && r.row ? r : null; }, 15000, 300);
      const want = FIXED[agent];
      const keys = [...(want.model ? [keyOf(agent, 'model')] : []), ...(want.effort ? [keyOf(agent, 'effort')] : [])];
      const r = got && got.row;
      check(!!r && /^New conversations: /.test(r.name) && (!want.model || r.name.length > 'New conversations: '.length)
        && (!want.effort || /effort \S+/i.test(r.name)) && (want.effort || !/effort/i.test(r.name)) && r.desc === 'Set in Settings',
      `new fixed row (${label}): the model menu says what the settings of new ${label} conversations fix`, got || await f.evaluate(readRow).catch(() => null));
      check(!!r && keys.every((key) => r.title.includes(key)) && /this conversation alone/.test(r.title),
        `new fixed row (${label}): its tooltip names ${keys.join(' and ')} and says a pick here is for this conversation alone`, r && r.title);
      check(!!r && r.next === 'Set as default for new conversations' && got.last === 'Set as default for new conversations',
        `new fixed row (${label}): the row is over Set as default for new conversations, which stays the menu's last row`, got);
      check(!!r && r.inMenu && r.nameIn && !r.cut, `new fixed row (${label}): its words are in the row and the row in the menu, nothing cut off`, r);
      await page.mouse.move(5, 5).catch(() => {});
      await SHOTS[agent]({ on: page, features: ['new fixed row'],
        expect: `A new ${label} conversation with its model menu open. Near the bottom of the menu, under a thin line, two rows: first "New conversations:" followed by ${[want.model ? `a model (${want.model} or its name in the list)` : '', want.effort ? `"effort" and a level (${want.effort})` : ''].filter(Boolean).join(' and ')}, with "Set in Settings" in grey at its right end, then "Set as default for new conversations" as the last row. Both rows are in the menu's type, their words whole, nothing cut off, overlapping or outside the menu.` });
      /* The row opens the Settings editor at what it names: clicked, or on the OpenCode page lit by the keys, as the
         menu's other rows are, and taken with Enter. */
      if (agent === 'opencode') {
        let lit = false;
        for (let i = 0; i < 40 && !lit; i++) {
          await page.keyboard.press('ArrowUp');
          lit = await f.evaluate(() => !!document.querySelector('#modelMenu .model-new-fixed.active')).catch(() => false);
        }
        check(lit, `new fixed row (${label}): Up in the model menu comes to the row, as it comes to the menu's other rows`);
        await page.keyboard.press('Enter');
      } else await f.click('#modelMenu .model-new-fixed').catch(() => {});
      const opened = await until(async () => { const s = await settingsShown(); return s && s.query ? s : null; }, 20000, 500);
      const query = keys.length === 1 ? keys[0] : `agentTower.chat.${agent === 'opencode' ? 'openCode' : agent}NewConversation`;
      check(!!opened && opened.query === query, `new fixed row (${label}): a click opens the Settings editor at ${query}`, opened || await settingsShown());
      await closeSettings();
      last = { f, id };
    }
    /* With neither of OpenCode's set, taken out while its page is open, its menu has no such row. */
    if (last) {
      await k.setting('agentTower.chat.openCodeNewConversationModel', undefined);
      await k.setting('agentTower.chat.openCodeNewConversationEffort', undefined);
      const f = last.f;
      if (await f.evaluate(() => document.getElementById('modelMenu').hidden).catch(() => false)) await f.click('#model').catch(() => {});
      const none = await until(async () => { const r = await f.evaluate(readRow).catch(() => null); return r && !r.row ? r : null; }, 15000, 300);
      check(!!none && none.last === 'Set as default for new conversations',
        'new fixed row (OpenCode): once both of its settings are taken out, the open page\'s menu has no such row and ends at Set as default for new conversations',
        none || await f.evaluate(readRow).catch(() => null));
      await page.keyboard.press('Escape').catch(() => {});
    }
    await sleep(200);
  } finally {
    for (const id of made) await closeTab(id);
    for (const [key, value] of Object.entries(was)) await k.setting(key, value === null ? undefined : value).catch(() => {});
    await k.putBack(claudeWas).catch(() => {});
    await k.setting('agentTower.chat.codex.channels', codexWas === null ? undefined : codexWas).catch(() => {});
    await k.setting('agentTower.chat.antigravity.channels', agyWas === null ? undefined : agyWas).catch(() => {});
    fs.rmSync(standDir, { recursive: true, force: true });
  }
}

module.exports = { run, readRow };
