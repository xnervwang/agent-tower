// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Picking a conversation from the Recent sessions on a new conversation's page in a tab, for test/vscode/chat/run.js on
 * the stand-ins: the page of a new OpenCode conversation (the fake backend), of a new Claude Code one
 * (helper/claude-stand-in.js) and of a new Codex one (test/fake-codex-app-server.js), each with nothing sent yet, lists
 * an OpenCode conversation answered a moment before and closed. A click on its row opens it in that tab, as the Claude
 * Code panel opens a recent session where it was picked (chat/index.js openRecentHere): no tab opens beside it on any
 * read of the tab bar, the tab that held the new conversation shows the picked one's messages under its title, no tab
 * of the picked one's own resource is there, and the new conversation is released. The channels and the tabs opened
 * are put back as they were.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { kit } = require('./t1-menu');

const REPO = path.join(__dirname, '..', '..', '..', '..');
const CLAUDE_STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const CODEX_STAND_IN = path.join(REPO, 'test', 'fake-codex-app-server.js');
const VIEW = 'agentTower.chat.chat';
const AGENTS = ['opencode', 'claude', 'codex'];
const NAMES = { opencode: 'OpenCode', claude: 'Claude Code', codex: 'Codex' };
const ASK = 'Reply with only the word recentrow.';

/* In the window: counts the editor tabs the tab bars show. */
const tabCount = () => document.querySelectorAll('.tabs-container .tab').length;

/* t: { page, call, ext, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const claudeWas = await k.channels();
  const codexWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.codex.channels").globalValue;');
  /* Each chat tab: the session id its resource names, the conversation it shows, its label, whether it is in front. */
  const tabs = () => ext(`const conv = api.test.tabConversations();
    return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && String(x.input.viewType).endsWith("${VIEW}"))
      .map((x, i) => ({ raw: x.input.uri.path.split("/")[1], conv: conv[i] || "", label: x.label, active: x.isActive }));`);
  const pageOf = async (id, words = '') => {
    for (const f of page.frames()) {
      try {
        if (await f.evaluate(([x, w]) => !!document.getElementById('input') && document.body.dataset.conversation === x && !!document.body.dataset.status
          && (!w || document.getElementById('log').textContent.includes(w)), [id, words])) return f;
      } catch (_) { /* not ready */ }
    }
    return null;
  };
  const newOf = {
    opencode: () => call('return vscode.commands.executeCommand("agentTower.chat.newOpenCodeConversation");'),
    claude: () => call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");'),
    codex: () => call('return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");'),
  };
  const closeRaw = (raw) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', raw).catch(() => false);
  const openNew = async (agent) => {
    const known = ((await tabs()) || []).map((x) => x.raw);
    await newOf[agent]().catch(() => {});
    const raw = await until(async () => { const x = ((await tabs()) || []).find((y) => !known.includes(y.raw)); return x ? x.raw : null; }, 30000) || '';
    if (raw) await call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', raw).catch(() => false);
    return raw;
  };
  const standDir = fs.mkdtempSync(path.join(os.tmpdir(), 'recent-in-tab-'));
  const codexHome = path.join(standDir, 'codex-home');
  fs.mkdirSync(codexHome);
  const made = [];
  try {
    await k.setting('agentTower.chat.claude.channels', [{ name: 'Stand-in recent', program: process.execPath, args: [CLAUDE_STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: path.join(root, 'recent-in-tab-claude.jsonl') } }]);
    await k.setting('agentTower.chat.codex.channels',
      [{ name: 'Stand-in', program: process.execPath, args: [CODEX_STAND_IN], env: { FAKE_CODEX_LOG: path.join(standDir, 'codex.jsonl'), CODEX_HOME: codexHome } }]);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'recent in its tab: the workspace folder is trusted for Claude Code', trust);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});

    /* The conversation to pick: answered, with a title, its tab closed. */
    const earlier = await openNew('opencode');
    if (!check(!!earlier, 'recent in its tab: an OpenCode conversation opens to be picked later', await tabs())) return;
    made.push(earlier);
    const ef = await until(() => pageOf(earlier), 30000);
    if (!check(!!ef, 'recent in its tab: its page loads', earlier)) return;
    await ef.fill('#input', ASK);
    await ef.press('#input', 'Enter');
    const title = await until(async () => { const s = await ext('return api.test.snapshot(arg);', earlier).catch(() => null); return s && s.activity === 'stopped' && s.lastReplyAt && s.named ? s.title : null; }, 60000) || '';
    if (!check(!!title, 'recent in its tab: it is answered and has a title', await ext('return api.test.snapshot(arg);', earlier).catch(() => null))) return;
    await closeRaw(earlier);
    if (!check(!!await until(async () => !(await ext('return api.test.snapshot(arg);', earlier).catch(() => null)), 15000), 'recent in its tab: its tab closed, the window lets go of it', earlier)) return;

    for (const agent of AGENTS) {
      const what = `recent in its tab, ${NAMES[agent]}`;
      const raw = await openNew(agent);
      if (!check(!!raw, `${what}: a new conversation opens in a tab`, await tabs())) continue;
      made.push(raw);
      const f = await until(() => pageOf(raw), 30000);
      if (!check(!!f, `${what}: its page loads`, raw)) continue;
      const row = await until(async () => {
        const r = f.locator('#recent .recent-row', { hasText: title }).first();
        return (await r.count()) && (await r.isVisible()) ? r : null;
      }, 20000);
      if (!check(!!row, `${what}: its Recent sessions list the conversation answered before`, await f.evaluate(() => (document.getElementById('recent') || {}).innerText || '').catch(() => ''))) continue;
      const before = (await tabs()) || [];
      const count0 = await page.evaluate(tabCount);
      const counts = [];
      let reading = true;
      const reader = (async () => {
        const t0 = Date.now();
        while (reading) { const n = await page.evaluate(tabCount).catch(() => null); if (n !== null) counts.push({ at: Date.now() - t0, n }); await sleep(20); }
      })();
      await row.click();
      const shown = await until(async () => { const x = ((await tabs()) || []).find((y) => y.raw === raw); return x && x.conv === earlier ? x : null; }, 30000);
      const g = shown ? await until(() => pageOf(earlier, ASK), 30000) : null;
      const blankGone = await until(async () => !(await ext('return api.test.snapshot(arg);', raw).catch(() => null)), 15000);
      await sleep(1500);
      reading = false;
      await reader;
      const after = (await tabs()) || [];
      const more = counts.filter((x) => x.n > count0);
      console.log(`  note  ${what}: ${counts.length} reads of the tab bar, ${count0} tabs before the click, at most ${Math.max(count0, ...counts.map((x) => x.n))}; the tab now ${JSON.stringify(shown)}`);
      check(!!shown && !!g, `${what}: a click on its row opens it in the tab of the new conversation, with its messages`, { shown, page: !!g, after });
      check(!more.length && after.length === before.length && !after.some((x) => x.raw === earlier),
        `${what}: no tab opens beside it on any read of the tab bar, and no tab opens on the picked conversation's own resource`, { more: more.slice(0, 3), count0, before, after });
      const now = after.find((x) => x.raw === raw);
      check(!!now && now.label.includes(title.length > 25 ? title.slice(0, 24) : title), `${what}: the tab takes its title`, now);
      check(!!blankGone, `${what}: the new conversation is let go of`, raw);
      if (agent === 'opencode') {
        await shot('recent-in-tab-01', { features: ['a recent session opens in its tab'], part: '#workbench\\.parts\\.editor',
          expect: `One chat tab named after "${title}" in front, which was a new conversation's tab: the message "${ASK}" and its reply, and the message box at the bottom. No other chat tab beside it, and no tab named "New conversation".` });
      }
      await closeRaw(raw);
      await until(async () => !(await ext('return api.test.snapshot(arg);', earlier).catch(() => null)), 15000);
    }
  } finally {
    for (const raw of made) await closeRaw(raw);
    await k.setting('agentTower.chat.claude.channels', claudeWas).catch(() => {});
    await k.setting('agentTower.chat.codex.channels', codexWas).catch(() => {});
  }
}

module.exports = { run };
