// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat sidebar's + (New Session in its title bar, agentTower.chat.sidebarNewSession) on the empty sidebar, for
 * test/vscode/chat/run.js (step side-plus). With Codex, then Claude Code, for new conversations, the empty sidebar shows
 * a page of its own for a new conversation that has had no message (src/host/chat-sidebar.js stand()); with OpenCode its
 * home page. The + is clicked there with the box empty, then with WORDS typed in it. Before each click the page's
 * document and its box are marked; after it, the page is read every TRACE_EVERY_MS for TRACE_MS: whether its frame is
 * gone, whether the document and the box are the ones marked, what the box holds and where the keyboard is, with the
 * conversation the sidebar holds. On the new conversation's page the + leaves the page as it was: the same conversation,
 * none started, the frame and its document kept, the words still in the box. Each round goes to <out>/side-plus/.
 */
const fs = require('fs');
const path = require('path');
const CTR = require('./cx-timeline-rows');
const { helpers } = require('./window');
const { sideLeftAsFound } = require('./editor-room');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const SIDE = '#workbench\\.parts\\.auxiliarybar';
const WORDS = 'side plus words';
const TRACE_MS = 6000;
const TRACE_EVERY_MS = 200;

/* In a page: marks its document and its message box with `mark`. */
function markPage(mark) {
  const box = document.getElementById('input') || document.getElementById('homeInput');
  window.__sidePlus = mark;
  if (box) box.dataset.sidePlus = String(mark);
  return !!box;
}

/* In a page: what it shows of `mark` (markPage()), its box, the keyboard and the conversation it is. */
function readPage(mark) {
  const box = document.getElementById('input') || document.getElementById('homeInput');
  const a = document.activeElement;
  return { document: window.__sidePlus === mark, sameBox: !!box && box.dataset.sidePlus === String(mark), box: box ? box.value : null,
    keyboard: !document.hasFocus() ? 'not this page' : box && a === box ? 'its box' : `its page (${a ? (a.id || a.tagName.toLowerCase()) : ''})`,
    home: !!document.getElementById('homeInput'), conversation: (document.body && document.body.dataset.conversation) || '' };
}

/* t: { page, call, ext, check, shot, until, sleep, folder, root, out } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, folder, root, out } = t;
  const { setting, viaUi } = helpers(call);
  const dir = path.join(out, 'side-plus');
  fs.mkdirSync(dir, { recursive: true });
  const engineWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("engine").globalValue;');
  const claudeWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("claude.channels").globalValue;');
  const gates = path.join(root, 'side-plus-gates');
  fs.mkdirSync(gates, { recursive: true });
  const sidebarNow = () => ext('return api.test.sidebar();').catch(() => ({}));
  const chatTabs = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat").length;').catch(() => -1);
  const pagesMade = (id) => ext('return api.test.pagesMade(arg);', id).catch(() => -1);

  /* The shown chat page in the secondary side bar with a message box: a conversation's (`id` when given) or the home
     page; null when there is none. */
  const sidePage = async (id = '') => {
    const r = await page.locator(SIDE).first().boundingBox().catch(() => null);
    if (!r) return null;
    for (const f of page.frames()) {
      try {
        const m = await f.evaluate(() => ({ box: !!(document.getElementById('input') || document.getElementById('homeInput')), agent: (document.body && document.body.dataset.agent) || '',
          home: !!document.getElementById('homeInput'), conversation: (document.body && document.body.dataset.conversation) || '' }));
        if (!m.box || (!m.agent && !m.home) || (id && m.conversation !== id)) continue;
        let top = f;
        while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
        const el = top.parentFrame() ? await top.frameElement() : null;
        const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
        if (b && b.width > 0 && b.x + b.width / 2 >= r.x && b.x + b.width / 2 <= r.x + r.width && b.y + b.height / 2 >= r.y && b.y + b.height / 2 <= r.y + r.height) return f;
      } catch (_) { /* detached */ }
    }
    return null;
  };
  /* The + in the sidebar's title bar, clicked; the command it runs where it is not on the screen. */
  const plus = () => viaUi('agentTower.chat.sidebarNewSession', async () => {
    const b = page.locator(`${SIDE} .title-actions .action-label[aria-label^="New Session"]`).first();
    await page.locator(SIDE).first().hover().catch(() => {});
    if (await b.count().catch(() => 0)) { try { await b.click({ timeout: 8000 }); return 'the + in the title bar'; } catch (_) { /* below */ } }
    await call('void vscode.commands.executeCommand("agentTower.chat.sidebarNewSession"); return true;');
    return 'the command';
  });
  const showView = async () => {
    const { viewId } = await sidebarNow();
    await call('await vscode.commands.executeCommand(arg + ".focus"); return true;', viewId || 'agentTower.chat.sidebarSecondary').catch(() => {});
  };
  const closeSide = () => call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});

  /* One round on the empty sidebar's page of `agent`: `typed` in its box first or nothing, then the +. */
  const round = async (agent, n, typed) => {
    const want = agent === 'OpenCode' ? null : await until(async () => { const s = await sidebarNow(); return s && s.standby ? s.standby : null; }, 30000, 200);
    const f = await until(() => sidePage(want || ''), 30000, 300);
    if (!check(!!f && (agent === 'OpenCode' ? true : !!want), `side plus, ${agent}: the empty sidebar shows ${agent === 'OpenCode' ? 'its home page' : 'its own page for a new conversation'}`,
      { sidebar: await sidebarNow() })) return null;
    if (agent === 'Codex') await CTR.pageSettled(t, f).catch(() => {});
    await f.evaluate(markPage, n);
    await f.click('[data-side-plus]', { timeout: 8000 }).catch(() => {});
    if (typed) await page.keyboard.type(typed);
    await sleep(300);
    const sb0 = await sidebarNow();
    const before = { ...(await f.evaluate(readPage, n).catch((e) => ({ error: e.message }))), sidebar: sb0, tabs: await chatTabs(), pages: want ? await pagesMade(want) : 0 };
    const how = await plus();
    const trace = [];
    const t0 = Date.now();
    let last = '';
    while (Date.now() - t0 < TRACE_MS) {
      const gone = f.isDetached();
      const seen = gone ? null : await f.evaluate(readPage, n).catch((e) => ({ error: String(e.message).slice(0, 80) }));
      const now = await sidePage();
      const fresh = now && now !== f ? await now.evaluate(readPage, n).catch(() => null) : null;
      const sb = await sidebarNow();
      const s = { gone, seen, other: !!fresh, fresh, sidebar: { current: sb.current, standby: sb.standby } };
      const key = JSON.stringify(s);
      if (key !== last) { trace.push({ ms: Date.now() - t0, ...s }); last = key; }
      await sleep(TRACE_EVERY_MS);
    }
    const after = { ...(trace[trace.length - 1] || {}), tabs: await chatTabs(), pages: want ? await pagesMade(want) : 0 };
    console.log(`  note  side plus, ${agent} round ${n} (${typed ? `"${typed}" typed` : 'box empty'}, ${how}): before ${JSON.stringify(before)}; after ${JSON.stringify(after)}`);
    const r = { agent, round: n, typed, how, before, trace, after };
    fs.writeFileSync(path.join(dir, `${agent.replace(/\s+/g, '-').toLowerCase()}-${n}.json`), JSON.stringify(r, null, 1));
    if (agent !== 'OpenCode') {
      check(after.sidebar && after.sidebar.current === before.sidebar.current && after.sidebar.standby === before.sidebar.standby && after.tabs === before.tabs,
        `side plus, ${agent}, ${typed ? 'words in the box' : 'box empty'}: the + on the empty sidebar's new conversation starts no other conversation`, { before: before.sidebar, after: after.sidebar, tabs: [before.tabs, after.tabs] });
      check(!after.gone && !!after.seen && after.seen.document === true && after.seen.sameBox === true && after.pages === before.pages,
        `side plus, ${agent}, ${typed ? 'words in the box' : 'box empty'}: and leaves its page as it was, not loaded again`, { gone: after.gone, seen: after.seen, pages: [before.pages, after.pages] });
      check(!!after.seen && after.seen.box === typed, `side plus, ${agent}, ${typed ? 'words in the box' : 'box empty'}: the box still holds what was typed`, after.seen);
    }
    return r;
  };

  try {
    await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
    // Codex, on the stand-in app-server.
    await CTR.useStandIn(call);
    await setting('agentTower.chat.engine', 'codex');
    await closeSide();
    await showView();
    await round('Codex', 1, '');
    await closeSide();
    await round('Codex', 2, WORDS);
    await shot('side-plus-01-codex', { features: ['side-plus'], part: SIDE, settle: 300,
      expect: "The secondary side bar Agent Tower Chat showing Codex's page for a new conversation after its + was clicked, the words typed before the click still in its box." });
    await closeSide();

    // Claude Code, on the stand-in claude program.
    await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in side plus', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: path.join(root, 'side-plus.jsonl'), CLAUDE_STAND_IN_PROFILE: 'claude-midturn', T7_BG_GATES: gates } }]);
    const trusted = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg).trusted;`, folder).catch(() => false);
    check(trusted === true, 'side plus: the workspace folder is trusted for Claude Code', trusted);
    await setting('agentTower.chat.engine', 'claude');
    await closeSide();
    await showView();
    await round('Claude Code', 1, '');
    await closeSide();
    await round('Claude Code', 2, WORDS);
    await closeSide();

    // OpenCode: the home page.
    await setting('agentTower.chat.engine', 'opencode');
    await closeSide();
    await showView();
    await round('OpenCode', 1, WORDS);
    await closeSide();
  } finally {
    await closeSide();
    await CTR.dropStandIn(call);
    await setting('agentTower.chat.claude.channels', claudeWas === undefined ? null : claudeWas).catch(() => {});
    await setting('agentTower.chat.engine', engineWas === undefined ? null : engineWas).catch(() => {});
  }
}

module.exports = { run: sideLeftAsFound(run), markPage, readPage };
