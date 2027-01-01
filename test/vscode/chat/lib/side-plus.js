// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat sidebar's + (New Session in its title bar, agentTower.chat.sidebarNewSession) on the empty sidebar, for
 * test/vscode/chat/run.js (step side-plus). With Codex, then Claude Code, for new conversations, the empty sidebar shows
 * a page of its own for a new conversation that has had no message (src/host/chat-sidebar.js stand()); with OpenCode its
 * home page. The + is clicked there with the box empty, then with WORDS typed in it; before each click the page's
 * document and its box are marked (markPage()). On the new conversation's page the + leaves that page as it is, as
 * Codex's own New chat leaves its new chat and the Claude Code panel's + its page (lib/side-plus-official.js): the
 * sidebar holds the same conversation, none other is started and no tab opens, the page's frame, document and box are
 * the ones marked and its page was not built again, and its box has the keyboard; on Codex's page the box still holds
 * what was typed, on Claude Code's it is empty, as the Claude Code panel's + leaves its box. On OpenCode's home page the
 * + starts an OpenCode conversation in the sidebar. Each round goes to <out>/side-plus/.
 */
const fs = require('fs');
const path = require('path');
const CTR = require('./cx-timeline-rows');
const { helpers } = require('./window');
const { sideLeftAsFound } = require('./editor-room');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const SIDE = '#workbench\\.parts\\.auxiliarybar';
const WORDS = 'side plus words';
/* How long the page has, after the +, to give its box the keyboard. */
const SETTLE_MS = 15000;
/* Readings of the keyboard taken sooner than this after the + do not count: the click on the title bar takes the
   focus from the page, the view asks for it again 400 ms after the + (chat-sidebar.js showView, FOCUS_AGAIN_MS), and
   VS Code's webview reads whether it has the focus only every 250 ms. A box that had the keyboard before the click can
   still show it a few ms after, before the click's blur reaches the page. */
const REFOCUS_MS = 400 + 250;
/* From REFOCUS_MS on, the box counts as having the keyboard once every reading for this long finds it there: the
   view's second ask for the focus can itself take the focus from the page for a moment (on Windows about 450 ms after
   the +, back by about 760 ms), and on a slower machine that moment can come after REFOCUS_MS. */
const STEADY_MS = 500;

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
  /* The + in the sidebar's title bar, clicked; the command it runs where it is not on the screen. The pointer goes to
     the sidebar's title bar first, where its actions are. Not to the middle of the sidebar: the view's webview lies
     there, in a layer VS Code puts over the part from outside it, so a hover of the part never reaches it and waits out
     Playwright's timeout. */
  const plus = () => viaUi('agentTower.chat.sidebarNewSession', async () => {
    const b = page.locator(`${SIDE} .title-actions .action-label[aria-label^="New Session"]`).first();
    const hovered = await page.locator(`${SIDE} .composite.title`).first().hover({ timeout: 5000 }).then(() => '', (e) => String((e && e.message) || e).split('\n')[0].slice(0, 160));
    if (await b.count().catch(() => 0)) { try { await b.click({ timeout: 8000 }); return hovered ? `the + in the title bar, its title bar not hovered first: ${hovered}` : 'the + in the title bar'; } catch (_) { /* below */ } }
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
    await until(async () => { const r = await f.evaluate(readPage, n).catch(() => null); return r && r.box === typed ? r : null; }, 5000, 100);
    const sb0 = await sidebarNow();
    const before = { ...(await f.evaluate(readPage, n).catch((e) => ({ error: e.message }))), sidebar: sb0, tabs: await chatTabs(), pages: want ? await pagesMade(want) : 0 };
    const how = await plus();
    const plusAt = Date.now();
    const label = `side plus, ${agent}, ${typed ? 'words in the box' : 'box empty'}`;
    if (agent === 'OpenCode') {
      const held = await until(async () => { const s = await sidebarNow(); return s && s.current ? s.current : null; }, 30000, 200);
      const fresh = held ? await until(() => sidePage(held), 30000, 300) : null;
      const r = { agent, round: n, typed, how, before, after: { sidebar: await sidebarNow(), page: fresh ? await fresh.evaluate(readPage, n).catch(() => null) : null } };
      fs.writeFileSync(path.join(dir, `opencode-${n}.json`), JSON.stringify(r, null, 1));
      console.log(`  note  ${label} (${how}): ${JSON.stringify(r.after)}`);
      check(!!fresh, `${label}: the + on the home page starts an OpenCode conversation in the sidebar`, r.after);
      return r;
    }
    /* The box that held the keyboard before the click lets it go to the +; the page gives it back once the + is done
       with it, the words left as Codex's own New chat leaves them, or the box emptied on a Claude Code page. */
    const left = agent === 'Claude Code' ? '' : typed;
    let lostMs = null;
    let heldFrom = null;
    const settled = await until(async () => {
      if (f.isDetached()) return { gone: true };
      const r = await f.evaluate(readPage, n).catch(() => null);
      const at = Date.now() - plusAt;
      if (r && r.keyboard !== 'its box' && lostMs === null) lostMs = at;
      if (!r || r.keyboard !== 'its box' || r.box !== left || at < REFOCUS_MS) { heldFrom = null; return null; }
      if (heldFrom === null) heldFrom = at;
      return at - heldFrom >= STEADY_MS ? r : null;
    }, SETTLE_MS, 150);
    /* How long after the + the box had held the keyboard for STEADY_MS, and how long after the + a reading first found
       the keyboard elsewhere (null when none did). */
    const settledMs = settled && !settled.gone ? Date.now() - plusAt : null;
    const seen = f.isDetached() ? null : await f.evaluate(readPage, n).catch((e) => ({ error: String(e.message).slice(0, 80) }));
    const sb = await sidebarNow();
    const after = { gone: f.isDetached(), seen, sidebar: { current: sb.current, standby: sb.standby }, tabs: await chatTabs(), pages: want ? await pagesMade(want) : 0, settled: !!settled && !settled.gone, settledMs, lostMs };
    console.log(`  note  ${label} (${how}): before ${JSON.stringify(before)}; after ${JSON.stringify(after)}`);
    const r = { agent, round: n, typed, how, before, after };
    fs.writeFileSync(path.join(dir, `${agent.replace(/\s+/g, '-').toLowerCase()}-${n}.json`), JSON.stringify(r, null, 1));
    check(after.sidebar.current === before.sidebar.current && after.sidebar.standby === before.sidebar.standby && after.tabs === before.tabs,
      `${label}: the + on the empty sidebar's own page for a new conversation starts no other conversation and opens no tab`, { before: before.sidebar, after: after.sidebar, tabs: [before.tabs, after.tabs] });
    check(!after.gone && !!seen && seen.document === true && seen.sameBox === true && after.pages === before.pages,
      `${label}: and leaves that page as it was, its frame, document and box kept and the page not built again`, { gone: after.gone, seen, pages: [before.pages, after.pages] });
    check(!!seen && seen.box === left, `${label}: ${agent === 'Claude Code' ? 'its box is emptied, as the Claude Code panel\'s + leaves its box' : 'its box still holds what was typed, as Codex\'s own New chat leaves it'}`, seen);
    check(!!seen && seen.keyboard === 'its box', `${label}: and the box has the keyboard`, seen);
    return after.gone ? r : { ...r, frame: f, id: want };
  };
  /* The words of round `r` go from its box, so that the empty sidebar's next page for a new conversation, which takes
     over the draft of this one (chat/index.js codexStandby), starts with an empty box. */
  const emptied = async (r) => {
    if (!r || !r.frame || !r.typed) return;
    await r.frame.fill('#input', '').catch(() => {});
    await until(async () => ((await ext('return api.test.keptDraft(arg);', r.id).catch(() => null)) === '' ? true : null), 5000, 150);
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
    const words = await round('Codex', 2, WORDS);
    await shot('side-plus-01-codex', { features: ['side-plus'], part: SIDE, settle: 300,
      expect: "The secondary side bar Agent Tower Chat showing Codex's page for a new conversation after its + was clicked, the words typed before the click still in its box." });
    await emptied(words);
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
