// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Supervisor panel with a chat tab VS Code brought back behind another after a reload, for test/vscode/chat/run.js
 * on the fake backend. Such a tab has no page and its conversation is not open yet, but the window counts it as shown
 * (its entry lists it, chat/src/host/window-sessions.js): with the other conversation in front, the panel lists it
 * among the open conversations and a tick there makes the one in front its lead. Taken once with the conversations
 * running in this window and once with agentTower.chat.runInBackground on, where they run in the conversation host.
 * Each time, the lead's tab and its session list row get the supervisor's gold crown icon within a second of the tick;
 * how long the table, the chat's supervisor marks, the tab and the row each took is printed as a note.
 * At the end the supervisors' table is empty again and the two tabs are closed.
 */
const fs = require('fs');
const path = require('path');

const sessionList = require('./session-list');

const ASK = (word) => `Reply with only the word ${word}.`;
/* The file of a supervisor's tab icon (chat/src/host/logo.js tabIcons, STEWARD_STATES). */
const STEWARD_ICON = /tab-steward[A-Z]/;
/* How soon after a tick the lead's tab and row have to show the supervisor's icon. */
const STEWARD_MS = 1000;
const CORE = 'const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const ap = (e.isActive ? e.exports : await e.activate()).agentTower;';

/* The chat tabs of the window: conversation and whether in front. */
const chatTabs = (call) => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs.filter((t) => t.input instanceof vscode.TabInputCustom && t.input.viewType === "agentTower.chat.chat")
  .map((t) => ({ id: t.input.uri.path.split("/")[1], active: t.isActive && g.isActive })));`);
/* The conversations the window entry of extension host `pid` lists, in the plans folder `plans`, or null. */
const entrySessions = (plans, pid) => {
  let names = [];
  try { names = fs.readdirSync(path.join(plans, 'windows')).filter((n) => n.endsWith('.json')); } catch (_) { return null; }
  for (const n of names) {
    try { const d = JSON.parse(fs.readFileSync(path.join(plans, 'windows', n), 'utf8')); if (d && d.pid === pid && Array.isArray(d.sessions)) return d.sessions; } catch (_) { /* being written */ }
  }
  return null;
};

/* t: { page, call, ext, check, shot, until, sleep, frameWith, reload, plans } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, reload, plans } = t;
  const { setting } = require('./window').helpers(call);
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  const shared = await call('const p = require("path"), os = require("os"); return process.env.AGENT_WORK_PLAN_HOME || p.join(os.homedir(), ".agent-work-plan");');
  const tableFile = path.join(shared, 'supervisors', 'stewards.json');
  const clearTable = () => { fs.mkdirSync(path.dirname(tableFile), { recursive: true }); fs.writeFileSync(`${tableFile}.tmp`, JSON.stringify({ version: 5, stewards: {}, leads: {}, tickets: {} })); fs.renameSync(`${tableFile}.tmp`, tableFile); };
  /* A new conversation in front, named `title`, which has had one turn. */
  const start = async (title, word) => {
    const known = ((await chatTabs(call)) || []).map((y) => y.id);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    const id = await until(async () => { const y = ((await chatTabs(call)) || []).find((z) => z.active && !known.includes(z.id)); return y ? y.id : null; }, 30000);
    if (!id) return '';
    await ext('await api.test.send(arg.id, arg.text); return true;', { id, text: ASK(word) });
    const done = await until(() => ext('const s = api.test.snapshot(arg); return !!(s && s.activity === "stopped" && s.lastReplyAt);', id), 60000);
    if (!done) return '';
    await ext('return api.test.rename(arg.id, arg.title);', { id, title });
    return id;
  };
  /* The Supervisor panel's page: the keys of the conversations it lists. */
  const panelKeys = async () => {
    for (const f of page.frames()) {
      try { const keys = await f.evaluate(() => (document.querySelector('[data-switch]') ? [...document.querySelectorAll('input[data-key]')].map((b) => b.dataset.key) : null)); if (keys) return keys; } catch (_) { /* not that frame */ }
    }
    return null;
  };
  const OC = (await ext('return api.test.source ? api.test.source.id : "";')) || 'opencode';
  const sl = sessionList.create({ page, call, until, sleep });
  const tabLabel = (id) => call('const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg); return t ? t.label : "";', id);
  /* The image the tab row draws for conversation `id`'s tab, '' when there is none. */
  const tabIcon = async (id) => {
    const label = await tabLabel(id).catch(() => '');
    if (!label) return '';
    return page.evaluate((t) => {
      for (const el of document.querySelectorAll('.tabs-container .tab')) {
        const n = el.querySelector('.label-name');
        if (!n || !n.textContent.startsWith(t)) continue;
        const icon = el.querySelector('.monaco-icon-label-iconpath');
        return icon ? icon.style.backgroundImage : '';
      }
      return '';
    }, label).catch(() => '');
  };
  /* Whether conversation `id`'s session list row draws the supervisor's icon, an SVG in its gold; null without a row or
     a list. */
  const rowSteward = (id) => (sl.sl ? sl.sl.evaluate((x) => {
    const r = ['opencode', 'opencode-plus'].map((src) => document.querySelector(`.sl-section:not([data-key="closed"]) .sl-row[data-key='${JSON.stringify([src, x])}']`)).find(Boolean);
    const img = r && r.querySelector('.sl-logo-img');
    const src = img ? img.getAttribute('src') || '' : '';
    return r ? /^data:image\/svg\+xml;base64,/.test(src) && atob(src.split(',')[1]).includes('#FFD84A') : null;
  }, id).catch(() => null) : Promise.resolve(null));
  const made = [];
  try {
    for (const host of [false, true]) {
      const tag = host ? 'with the conversations in the conversation host' : 'with the conversations in this window';
      await setting('agentTower.chat.runInBackground', host);
      await reloaded();
      clearTable();
      // S1. Two conversations, the lead in front and the other behind it.
      const docs = await start(host ? 'Hosted behind' : 'Restored behind', host ? 'india' : 'hotel');
      const lead = docs ? await start(host ? 'Hosted lead' : 'Restored lead', host ? 'juliet' : 'golf') : '';
      check(!!docs && !!lead, `${tag}: two conversations open, each in a tab of its own, the lead in front`, { docs, lead });
      if (!docs || !lead) continue;
      made.push(docs, lead);
      // S2. After a reload the lead is in front with its page, the other back behind it with none.
      await reloaded();
      const back = await until(async () => {
        const all = (await chatTabs(call)) || [];
        const pages = (await ext('return api.test.chatPages();')) || [];
        return all.some((y) => y.id === docs && !y.active) && all.some((y) => y.id === lead && y.active) && pages.includes(lead) && !pages.includes(docs) ? all : null;
      }, 30000);
      check(!!back, `${tag}: after a reload the lead is in front with its page, and the other tab is back behind it with no page`,
        { tabs: await chatTabs(call), pages: await ext('return api.test.chatPages();') });
      if (!back) continue;
      // S3. With the lead in front, the Supervisor panel lists the tab behind, and a tick makes the lead its lead.
      await sl.show().catch(() => null);
      await call('await vscode.commands.executeCommand("agentTower.supervisor.focus"); return true;').catch(() => {});
      const row = `input[data-key$=${JSON.stringify(`:${docs}`)}]`;
      const panel = await frameWith(page, row, 20000);
      const pid = await ext('return process.pid;');
      check(!!panel, `${tag}: with the lead in front, the Supervisor panel lists the tab restored behind it, which has no page yet`,
        { listed: await panelKeys(), entry: plans ? entrySessions(plans, pid) : null, pages: await ext('return api.test.chatPages();'), docs, lead });
      if (panel) {
        const before = { tab: await tabIcon(lead), row: await rowSteward(lead) };
        const t0 = Date.now();
        await panel.click(row).catch(() => {});
        /* Milliseconds from the click until each first shows the lead as a supervisor: the table (Agent Tower's
           stewardsOf()), the chat's supervisor marks, the lead's tab icon and its session list row. */
        const since = { table: 0, marks: 0, tab: 0, row: 0 };
        await until(async () => {
          const [got, marks, icon, drawn] = await Promise.all([
            since.table ? null : call(`${CORE} return ap.stewardsOf(${JSON.stringify(OC)}, arg);`, docs).catch(() => null),
            since.marks ? null : ext('return api.test.supervisors();').catch(() => null),
            since.tab ? null : tabIcon(lead),
            since.row ? null : rowSteward(lead)]);
          const at = Math.max(1, Date.now() - t0);
          if (!since.table && Array.isArray(got) && got.some((x) => x.sessionId === lead && x.lead === true)) since.table = at;
          if (!since.marks && Array.isArray(marks) && marks.includes(lead)) since.marks = at;
          if (!since.tab && typeof icon === 'string' && STEWARD_ICON.test(icon)) since.tab = at;
          if (!since.row && drawn === true) since.row = at;
          return since.table && since.marks && since.tab && since.row ? since : null;
        }, 20000, 50);
        console.log(`  note  ${tag}: after the tick the table took ${since.table || '-'} ms, the supervisor marks ${since.marks || '-'} ms, the tab icon ${since.tab || '-'} ms, the session list row ${since.row || '-'} ms`);
        check(!STEWARD_ICON.test(before.tab) && before.row === false, `${tag}: before the tick the lead's tab and session list row have their plain icons`, before);
        check(since.tab > 0 && since.tab <= STEWARD_MS, `${tag}: the lead's tab has the supervisor's icon within a second of the tick`, since);
        check(since.row > 0 && since.row <= STEWARD_MS, `${tag}: and its session list row has it within a second too`, since);
        const ticked = await until(async () => {
          const got = await call(`${CORE} return ap.stewardsOf(${JSON.stringify(OC)}, arg);`, docs).catch(() => null);
          return Array.isArray(got) && got.some((x) => x.sessionId === lead && x.lead === true) ? got : null;
        }, 20000);
        check(!!ticked, `${tag}: ticking it there makes the lead its lead supervisor`, ticked);
        const boxed = await until(() => panel.evaluate((s) => { const b = document.querySelector(s); return !!b && b.checked || null; }, row).catch(() => null), 15000);
        check(!!boxed, `${tag}: and its row is ticked`);
        const pagesAfter = (await ext('return api.test.chatPages();')) || [];
        check(!pagesAfter.includes(docs), `${tag}: the tab behind is still behind, with no page`, pagesAfter);
        await page.mouse.move(2, 300);
        const leadTitle = host ? 'Hosted lead' : 'Restored lead', docsTitle = host ? 'Hosted behind' : 'Restored behind';
        const marked = { features: ['supervisor icon after a tick'],
          expect: `The whole window just after the tick in the Supervisor panel. The chat tab "${leadTitle}" in front has the supervisor's icon, a blue square with a bright gold crown on it in place of the letter, no frame round it, and no crown after its title, and in Agent Tower's session list in the side bar the "${leadTitle}" row has the same icon at its start; the "${docsTitle}" tab and row have the plain blue icon with a white O. The Supervisor panel at the bottom lists "${docsTitle}" ticked. Tabs and rows an earlier step left open may be there too. No error.` };
        if (host) await shot('rs2b-tick-icon-hosted', marked); else await shot('rs1b-tick-icon', marked);
        const look = { part: '#workbench\\.parts\\.panel', features: ['restored tab in the Supervisor panel'],
          expect: `The Supervisor panel at the bottom of the window, about the conversation "${host ? 'Hosted lead' : 'Restored lead'}" in front: the line "${host ? 'Hosted lead' : 'Restored lead'}" with a small icon, a blue square with a bright gold crown on it, after it, and the words "manages 1 conversation", then the switches "All, including new ones" and "New conversations", both unticked. Under them the OpenCode group lists the open conversations, among them "${host ? 'Hosted behind' : 'Restored behind'}", ticked, with "Lead" before its title. Conversations an earlier step left open may be listed too. No error.` };
        if (host) await shot('rs2-restored-tab-ticked-hosted', look); else await shot('rs1-restored-tab-ticked', look);
      }
      clearTable();
      await call('await vscode.commands.executeCommand("workbench.action.closePanel"); return true;').catch(() => {});
    }
  } finally {
    clearTable();
    await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && arg.includes(x.input.uri.path.split("/")[1]))); return true;', made).catch(() => false);
    await setting('agentTower.chat.runInBackground', false);
    await reloaded();
  }
  await sleep(300);
}

module.exports = { run };
