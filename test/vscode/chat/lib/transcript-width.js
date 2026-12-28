// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * agentTower.chat.transcriptWidth, for test/vscode/chat/run.js on the fake backend: how wide messages and the message
 * box can get, as Claude Code's panel takes claudeCode.transcriptWidth. On an OpenCode, a Claude Code (the stand-in
 * claude program) and a Codex page (the fake app-server), each alone in a wide editor, the message box is at most 768
 * pixels wide with narrow, 960 with medium and 1280 with wide, the default, and each value makes it wider than the one
 * before. With full the log's column runs from the page's left edge, no narrower than with wide, and the message box is
 * at most 680 pixels wide, centred on the page, inside it, its words not cut at its sides. The setting is put back as
 * it was.
 */
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const CODEX_STAND_IN = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const LIMITS = { narrow: 768, medium: 960, wide: 1280, full: 100000 };

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep } = t;
  const { setting } = require('./window').helpers(call);
  const was = await call('const c = vscode.workspace.getConfiguration(); return { width: c.inspect("agentTower.chat.transcriptWidth").globalValue, claude: c.inspect("agentTower.chat.claude.channels").globalValue, codex: c.inspect("agentTower.chat.codex.channels").globalValue };');
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  const pageOf = async (id) => {
    for (const f of page.frames()) {
      try { if (await f.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x, id)) return f; } catch (_) { /* not ready */ }
    }
    return null;
  };
  const made = [];
  const widthOf = (f) => f.evaluate(() => {
    const c = document.getElementById('composer');
    const r = c ? c.getBoundingClientRect() : null;
    const input = document.getElementById('input');
    const log = document.getElementById('log');
    const ls = log ? getComputedStyle(log) : null;
    const edge = parseFloat(getComputedStyle(document.body).getPropertyValue('--chat-edge')) || parseFloat(getComputedStyle(document.body).getPropertyValue('--page-side')) || 0;
    return { box: r ? Math.round(r.width) : 0, left: r ? Math.round(r.left) : 0, right: r ? Math.round(r.right) : 0,
      page: Math.round(document.documentElement.clientWidth), dock: getComputedStyle(document.body).getPropertyValue('--dock').trim(), agent: document.body.dataset.agent || '',
      logLeft: ls ? Math.round(parseFloat(ls.paddingLeft)) : -1, column: ls ? Math.round(log.clientWidth - parseFloat(ls.paddingLeft) - parseFloat(ls.paddingRight)) : 0, edge: Math.round(edge),
      cut: input ? input.scrollWidth > input.clientWidth + 1 : true };
  });
  try {
    await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    const trust = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg).trusted;`, t.folder).catch(() => false);
    await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN], env: { CLAUDE_STAND_IN_LOG: path.join(t.root, 'transcript-width-claude.jsonl') } }]);
    await setting('agentTower.chat.codex.channels', [{ name: 'Stand-in', program: process.execPath, args: [CODEX_STAND_IN], env: { FAKE_CODEX_LOG: path.join(t.root, 'transcript-width-codex.jsonl') } }]);
    for (const [label, command] of [['OpenCode', 'agentTower.chat.newConversation'], ['Claude Code', 'agentTower.chat.newClaudeConversation'], ['Codex', 'agentTower.chat.newCodexConversation']]) {
      if (label === 'Claude Code' && !check(trust === true, 'transcript width: the workspace folder is trusted for Claude Code', trust)) continue;
      const known = ((await tabs()) || []).map((x) => x.id);
      await call('return vscode.commands.executeCommand(arg);', command).catch(() => {});
      const id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
      const f = id ? await until(() => pageOf(id), 30000) : null;
      if (id) made.push(id);
      if (!check(!!f, `transcript width: a new ${label} conversation opens in a tab`, { id })) continue;
      const seen = {};
      for (const value of ['narrow', 'medium', 'wide', 'full']) {
        await setting('agentTower.chat.transcriptWidth', value === 'wide' ? undefined : value);
        seen[value] = await until(async () => { const w = await widthOf(f); return w.dock === `${LIMITS[value]}px` ? w : null; }, 10000, 150) || await widthOf(f);
        if (value === 'narrow') {
          if (label === 'OpenCode') await shot('transcript-width-01-narrow', { features: ['transcript width'], part: '#workbench\\.parts\\.editor',
            expect: 'An OpenCode chat tab alone in the editor with agentTower.chat.transcriptWidth at narrow: the message box at the bottom is centred and much narrower than the tab, with wide empty margins at its left and right; the empty page\'s words over it are centred too.' });
        }
        if (value === 'full') {
          if (label === 'OpenCode') await shot('transcript-width-02-full', { features: ['transcript width'], part: '#workbench\\.parts\\.editor',
            expect: 'An OpenCode chat tab alone in the editor with agentTower.chat.transcriptWidth at full: the message box at the bottom is centred and about 680 pixels wide, with equal empty margins at its left and right, its placeholder words whole; nothing overlaps it.' });
        }
      }
      const ok = ['narrow', 'medium', 'wide'].every((v) => seen[v].dock === `${LIMITS[v]}px` && seen[v].box > 0 && seen[v].box <= LIMITS[v]);
      check(ok && seen.narrow.box < seen.medium.box && seen.medium.box < seen.wide.box && seen.wide.agent === label,
        `transcript width: on a ${label} page the message box is at most 768, 960 and 1280 pixels wide with narrow, medium and wide, and wider at each step`, seen);
      const full = seen.full;
      check(full.dock === '100000px' && full.box > 0 && full.box <= 680 && Math.abs(full.left - (full.page - full.right)) <= 2 && full.left >= 0 && full.right <= full.page && !full.cut
        && full.logLeft === full.edge && full.column >= seen.wide.column && full.column > full.box,
        `transcript width: on a ${label} page with full the log's column starts at the page's edge and is no narrower than with wide, and the message box is at most 680 pixels wide, centred and inside the page, its words not cut`, { full, wide: seen.wide });
    }
  } finally {
    await setting('agentTower.chat.transcriptWidth', was && was.width).catch(() => {});
    await setting('agentTower.chat.claude.channels', was && was.claude).catch(() => {});
    await setting('agentTower.chat.codex.channels', was && was.codex).catch(() => {});
    if (made.length) await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && arg.includes(x.input.uri.path.split("/")[1]))); return true;', made).catch(() => false);
    await sleep(500);
  }
}

module.exports = { run };
