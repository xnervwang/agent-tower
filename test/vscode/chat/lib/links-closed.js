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
 *
 * Then a conversation of another project that another VS Code window shows. A stand-in for Claude Code's source, which
 * gives no machine-wide list, lists nothing in this window; the other window is played by its files: its attention
 * file reports the conversation running in its project's folder (src/attention.js), and its window entry says it
 * shows it (src/session-windows.js). A reply naming the conversation by its title in corner brackets links it, with
 * the conversation in the hover, and a click on the link asks the other windows to bring it forward
 * (src/window-open.js), which the played window takes, and opens nothing here.
 */
const fs = require('fs');
const path = require('path');
const EDITOR = '#workbench\\.parts\\.editor';
const CX = '0199b7c6-d5e4-7f3a-8b2c-1d0e9f8a7b61';
const TITLE = 'Docs pass notes';
const CC = '5e7a91c2-4b3d-4f60-8a1e-2c9d7b6e0f43';
const CC_TITLE = 'QA \u5468\u4F1A';
/* The other window's attention file, named as a window names its own (src/attention.js WINDOW). */
const AWAY_FILE = 'zz9links-0e1f2a3b.json';

/* Registers the stand-in in the extension host and keeps its registration and the actions it was asked for in
   globalThis. */
const STAND_IN = `
  const e = vscode.extensions.getExtension('xnervwang.agent-tower');
  const core = (e.isActive ? e.exports : await e.activate()).agentTower;
  const g = globalThis.__agentTowerChatLinkStandIn = { asked: [], reg: null, cc: null };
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
  const c = core.registerSource({
    protocol: 1, id: 'claude-code', label: 'Claude Code',
    planDir: () => arg.ccDir, planPath: () => null, sessionForTab: () => null,
    onDidFocus: new vscode.EventEmitter().event, onDidChangeConversations: new vscode.EventEmitter().event,
    listConversations: async () => [],
  });
  g.cc = c.registration;
  return { accepted: r.accepted && c.accepted, code: r.code || c.code || '', reason: r.reason || c.reason || '' };`;
const DISPOSE = `const g = globalThis.__agentTowerChatLinkStandIn;
  for (const r of g ? [g.reg, g.cc] : []) { if (r) { try { r.dispose(); } catch (_) {} } }
  return true;`;
const SHARED = 'return process.env.AGENT_WORK_PLAN_HOME || require("path").join(require("os").homedir(), ".agent-work-plan");';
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
  const linksTo = (f, id) => f.evaluate((sid) => [...document.querySelectorAll('#log a.conv-link')].filter((a) => a.dataset.session === sid)
    .map((a) => ({ source: a.dataset.source, text: a.textContent, tip: a.title })), id);
  const links = (f) => linksTo(f, CX);
  const ccDir = path.join(t.home, 'link-stand-in-claude-plans');
  const away = { folder: path.join(t.home, 'reports-project'), attention: '', entry: path.join(ccDir, 'windows', `${process.pid}.json`), timer: null };

  const reg = await call(STAND_IN, { dir: path.join(t.home, 'link-stand-in-plans'), ccDir, folder: t.folder, cx: CX, title: TITLE });
  check(!!reg && reg.accepted, 'the stand-ins for Codex Plus and Claude Code are registered with the session list', reg);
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

    // L4. A conversation of another project that another window shows, named by its title in corner brackets.
    const shared = await call(SHARED);
    away.attention = path.join(shared, 'attention', AWAY_FILE);
    const report = () => {
      const now = Date.now();
      fs.mkdirSync(path.dirname(away.attention), { recursive: true });
      fs.writeFileSync(away.attention, JSON.stringify({ format: 1, at: now, project: 'reports-project', needs: [], quiet: [], front: [], settled: [],
        items: [{ sourceId: 'claude-code', source: 'Claude Code', sessionId: CC, state: 'working', activity: 'working', unseen: false, steward: false,
          lastActiveAt: now - 60000, title: CC_TITLE, cwd: away.folder, here: true }] }) + '\n');
      fs.mkdirSync(path.dirname(away.entry), { recursive: true });
      fs.writeFileSync(away.entry, JSON.stringify({ pid: process.pid, at: now, name: 'reports-project', folders: [away.folder], sessions: [CC] }) + '\n');
    };
    report();
    /* A window rewrites both files well within the time after which the others count it gone. */
    away.timer = setInterval(report, 10000);
    await f.fill('#input', `Say: The weekly one is \u300C${CC_TITLE}\u300D, open in the reports window.`);
    await f.press('#input', 'Enter');
    const elsewhere = await until(async () => { const l = await linksTo(f, CC); return l.length ? l : null; }, 20000);
    check(!!elsewhere && elsewhere.length === 1 && elsewhere[0].source === 'claude-code' && elsewhere[0].text === CC_TITLE
      && elsewhere[0].tip.startsWith(CC_TITLE) && elsewhere[0].tip.includes(`Claude Code conversation ${CC.slice(0, 8)}`),
    'a reply naming, by its title in corner brackets, a conversation of another project that another window shows links it, with that conversation in the hover',
    { linked: elsewhere || await linksTo(f, CC) });
    await page.mouse.move(2, 450);
    await shot('04x-links-elsewhere', { features: ['links to other conversations'], part: EDITOR,
      expect: `The last reply reads "The weekly one is \u300C${CC_TITLE}\u300D, open in the reports window." where the title inside the corner brackets is a link (link colour, dotted underline): the conversation it names belongs to another project and is open in another VS Code window.` });

    // L5. A click asks the window that shows it to bring it forward, and opens nothing here.
    if (elsewhere) {
      const openDir = path.join(shared, 'open');
      const before = await inFront();
      let asked = null;
      const taking = (async () => {
        for (let i = 0; i < 300 && !asked; i++) {
          await sleep(50);
          let names = [];
          try { names = fs.readdirSync(openDir).filter((n) => n.endsWith('.json')); } catch (_) { continue; }
          for (const n of names) {
            let d = null;
            try { d = JSON.parse(fs.readFileSync(path.join(openDir, n), 'utf8')); } catch (_) { continue; }
            if (!d || d.sessionId !== CC) continue;
            const req = n.replace(/\.json$/, '');
            try { fs.renameSync(path.join(openDir, n), path.join(openDir, `${req}.taken`)); } catch (_) { continue; }
            fs.writeFileSync(path.join(openDir, `${req}.done`), '{}\n');
            asked = d;
            break;
          }
        }
      })();
      await f.click(`#log a.conv-link[data-session="${CC}"] >> nth=-1`);
      await taking;
      await sleep(500);
      const front = await inFront();
      check(!!asked && asked.sourceId === 'claude-code' && asked.sessionId === CC && asked.title === CC_TITLE && asked.cwd === away.folder && front === before,
        'a click on that link asks the other windows to bring that very conversation forward, and opens nothing in this window',
        { asked, before, front });
    }
    if (t.closeChat) await t.closeChat(id).catch(() => {});
    await sleep(500);
  } finally {
    if (away.timer) clearInterval(away.timer);
    for (const file of [away.attention, away.entry]) { if (file) { try { fs.rmSync(file, { force: true }); } catch (_) { /* gone */ } } }
    await call(DISPOSE).catch(() => {});
  }
}

module.exports = { run, CX };
