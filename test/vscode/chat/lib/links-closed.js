// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A link to a conversation whose tab is closed, on the fake backend, for test/vscode/chat/run.js. A stand-in for Codex
 * Plus's source is registered with the session list's members and no conversation open: Agent Tower's session list
 * has its conversation "Docs pass notes", and Agent Tower's list of every conversation does not, as for a Codex
 * conversation whose tab closed. A reply in one of this extension's conversations that names it by its whole id and by
 * its first 8 characters links both, with the conversation in the hover, and a click on the link has the stand-in open
 * it in a tab, as a click on its row in the session list does.
 */
const EDITOR = '#workbench\\.parts\\.editor';
const CX = '0199b7c6-d5e4-7f3a-8b2c-1d0e9f8a7b61';
const TITLE = 'Docs pass notes';

/* Registers the stand-in in the extension host and keeps its registration and the actions it was asked for in
   globalThis. */
const STAND_IN = `
  const e = vscode.extensions.getExtension('xnervwang.agent-tower');
  const core = (e.isActive ? e.exports : await e.activate()).agentTower;
  const g = globalThis.__agentTowerChatLinkStandIn = { asked: [], reg: null };
  const now = Date.now();
  const r = core.registerSource({
    protocol: 1, id: 'codex', label: 'Codex', features: ['sessions'],
    planDir: () => arg.dir, planPath: () => null, sessionForTab: () => null,
    onDidFocus: new vscode.EventEmitter().event, onDidChangeConversations: new vscode.EventEmitter().event,
    listConversations: async () => [],
    listSessions: async () => ({ sessions: [{ sessionId: arg.cx, title: arg.title, cwd: arg.folder, createdAt: now - 3600000, lastActiveAt: now - 600000 }], cursor: null }),
    onDidChangeSessions: new vscode.EventEmitter().event,
    sessionActions: Object.freeze({ open: ['tab'], create: [], rename: false, delete: false, close: false, own: [] }),
    runSessionAction: async (action, ids, args) => {
      g.asked.push({ action, ids, where: (args && args.where) || '' });
      return { results: (ids || []).map((sessionId) => ({ sessionId, outcome: 'done', reason: '' })) };
    },
  });
  g.reg = r.registration;
  return { accepted: r.accepted, code: r.code || '', reason: r.reason || '' };`;
const DISPOSE = 'const g = globalThis.__agentTowerChatLinkStandIn; if (g && g.reg) { try { g.reg.dispose(); } catch (_) {} } return true;';
/* What Agent Tower's session list and its list of every conversation have of the stand-in's conversation. */
const LISTED = `
  const e = vscode.extensions.getExtension('xnervwang.agent-tower');
  const core = (e.isActive ? e.exports : await e.activate()).agentTower;
  const snap = core.sessionHistory && core.sessionHistory.snapshot();
  return { row: !!snap && snap.rows.some((r) => r.s === 'codex' && r.id === arg), all: core.allConversations().some((c) => c.sessionId === arg) };`;

/* t: { page, call, check, shot, until, sleep, frameWith, folder, home, closeChat } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  const inFront = () => call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom ? t.input.uri.path.split("/")[1] : "";');
  const links = (f) => f.evaluate((sid) => [...document.querySelectorAll('#log a.conv-link')].filter((a) => a.dataset.session === sid)
    .map((a) => ({ source: a.dataset.source, text: a.textContent, tip: a.title })), CX);

  const reg = await call(STAND_IN, { dir: require('path').join(t.home, 'link-stand-in-plans'), folder: t.folder, cx: CX, title: TITLE });
  check(!!reg && reg.accepted, 'the stand-in for Codex Plus is registered with the session list', reg);
  if (!reg || !reg.accepted) { await call(DISPOSE); return; }
  try {
    // L1. A conversation of this extension's, in front.
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    await sleep(1500);
    const f = await frameWith(page, '#input', 30000);
    const id = f ? await until(async () => (await inFront()) || null, 10000) : '';
    check(!!f && !!id, 'a new conversation of this extension opens', { id });
    if (!f || !id) return;
    const listed = await until(async () => { const l = await call(LISTED, CX); return l && l.row ? l : null; }, 20000);
    check(!!listed && listed.row && !listed.all, "the session list has the stand-in's conversation, and Agent Tower's list of every conversation does not",
      listed || await call(LISTED, CX));

    // L2. A reply naming it by its id and by its first 8 characters.
    await f.fill('#input', `Say: The notes are in ${CX}, or ${CX.slice(0, 8)} for short.`);
    await f.press('#input', 'Enter');
    const linked = await until(async () => { const l = await links(f); return l.length >= 2 ? l : null; }, 20000);
    check(!!linked && linked.every((x) => x.source === 'codex') && linked.some((x) => x.text === CX) && linked.some((x) => x.text === CX.slice(0, 8))
      && linked.every((x) => x.tip.startsWith(TITLE)),
    'a reply naming a conversation only the session list has, by its id and by its first 8 characters, links both, with its title in the hover',
    { linked: linked || await links(f) });
    await page.mouse.move(2, 450);
    await shot('04w-links-closed', { features: ['links to other conversations'], part: EDITOR,
      expect: `The last reply reads "The notes are in ${CX}, or ${CX.slice(0, 8)} for short." where both the whole id and its first 8 characters are links (link colour, dotted underline): the conversation they name has no tab open.` });

    // L3. A click opens it as its row in the session list does.
    if (linked) {
      const from = Date.now();
      await f.click(`#log a.conv-link[data-session="${CX}"] >> nth=0`);
      const asked = await until(async () => {
        const a = await call('const g = globalThis.__agentTowerChatLinkStandIn; return g ? g.asked : [];');
        return (a || []).find((x) => x.action === 'open') || null;
      }, 15000);
      const ms = Date.now() - from;
      /* Agent Tower asks the other windows for 5 seconds before it opens a conversation none of them shows. */
      check(!!asked && asked.ids.length === 1 && asked.ids[0] === CX && asked.where === 'tab' && ms < 4000,
        'a click on the link has its agent open the conversation in a tab, without first waiting for the other windows', { asked, ms });
    }
    if (t.closeChat) await t.closeChat(id).catch(() => {});
    await sleep(500);
  } finally {
    await call(DISPOSE).catch(() => {});
  }
}

module.exports = { run, CX };
