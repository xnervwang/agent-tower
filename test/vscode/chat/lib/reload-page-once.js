// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Chat tabs across two reloads of the window, for test/vscode/chat/run.js on the stand-ins: an OpenCode conversation
 * on the fake backend (A), a Claude Code one on helper/claude-stand-in.js, which writes its transcript so that the
 * conversation comes back (B), and a Codex one on test/fake-codex-app-server.js (C), each opened new, so that its tab's
 * resource says "New conversation", and answered, so that it has a title. A is in front of the first group with B
 * behind it, made sticky, and C in front of a second group; the first group has the focus. The tab bar and the chat
 * pages are read in a loop from each reload until a while after the pages have appeared.
 *
 * The first reload: VS Code brings the tabs back under the names their resources carry, and the window puts each under
 * a resource that carries its title before it has a page (chat/src/host/restored-front.js for A and C, which VS Code
 * asks the window to resolve, chat/src/host/restored-names.js for B, behind):
 *   - each page is made once: one page for A and one for C (api.test.pagesMade), each read under one
 *     performance.timeOrigin, and none for B until it is shown;
 *   - no read of the tab bar shows two tabs with the same conversation's title;
 *   - each tab's resource carries its title afterwards, and each group has its conversations in the same order, the
 *     same one in front, sticky or a preview as before, and the same group has the focus;
 *   - how long the tab bar shows one tab more than before the reload (the old tab next to the new one) is noted, with
 *     what the window logged about it.
 * The second reload: the tab bar shows each conversation's title from the first read that shows the tabs, no tab is
 * put in place of another, and the pages are made once again.
 * The reads go to <out>/reload-page-once/reload-<n>.json. The channels and the tabs opened are put back as they were.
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
const ASK = { opencode: 'Reply with only the word steadytab.', claude: 'Look around the folder for the steady tab.', codex: 'Say hello to the steady tab.' };
const PUT = /named the restored tab of (\S+) after its title before its page was made; both tabs were there for (\d+) ms/;
/* A title as a tab shows it (chat/src/host/agenttower-source.js tabTitle). */
const onTab = (t) => (t.length > 25 ? `${t.slice(0, 24)}\u2026` : t);

/* The chat log of each window of the newest log folder (as lib/slow-reload.js reads it). */
function logOf(user) {
  const base = path.join(user, 'logs');
  const last = fs.existsSync(base) ? fs.readdirSync(base).sort().pop() : '';
  if (!last) return [];
  const dir = path.join(base, last);
  return fs.readdirSync(dir).filter((n) => /^window\d+$/.test(n)).map((n) => path.join(dir, n, 'exthost', 'xnervwang.agent-tower', 'Agent Tower Chat.log'));
}
const marks = (user) => new Map(logOf(user).map((f) => [f, fs.existsSync(f) ? fs.statSync(f).size : 0]));
function since(user, mark) {
  const out = [];
  for (const f of logOf(user)) {
    if (!fs.existsSync(f)) continue;
    out.push(...fs.readFileSync(f).slice(mark.get(f) || 0).toString('utf8').split('\n').filter(Boolean));
  }
  return out;
}

/* In the window: the names on the editor tabs. */
function tabNames() {
  return [...document.querySelectorAll('.tabs-container .tab')].map((t) => ((t.querySelector('.label-name') || {}).textContent || t.getAttribute('aria-label') || '').trim());
}
/* In a chat page: its conversation and the time its document started (performance.timeOrigin). */
function pageNow() {
  return document.body && document.getElementById('input') ? { conversation: document.body.dataset.conversation || '', origin: performance.timeOrigin,
    rows: (document.getElementById('log') || { children: [] }).children.length, status: document.body.dataset.status || '' } : null;
}

/* t: { page, call, ext, check, shot, until, sleep, reload, folder, root, user, out } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, reload, folder, root, user } = t;
  const k = kit(t);
  const dir = path.join(t.out || root, 'reload-page-once');
  fs.mkdirSync(dir, { recursive: true });
  const claudeWas = await k.channels();
  const codexWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.codex.channels").globalValue;');
  /* The chat tabs by group: the session id its resource names, the conversation it shows, the name its resource
     carries, its label, in front of its group or not, sticky, a preview; and the column of the group with the focus. */
  const layout = () => ext(`const conv = api.test.tabConversations();
    let i = 0;
    const groups = vscode.window.tabGroups.all.map((g) => ({ column: g.viewColumn, tabs: g.tabs.filter((x) => x.input instanceof vscode.TabInputCustom && String(x.input.viewType).endsWith("${VIEW}"))
      .map((x) => ({ raw: x.input.uri.path.split("/")[1], name: x.input.uri.path.split("/").slice(2).join("/"), label: x.label, active: x.isActive, pinned: x.isPinned, preview: x.isPreview })) }));
    for (const g of groups) for (const x of g.tabs) x.conv = conv[i++] || "";
    return { groups, focus: vscode.window.tabGroups.activeTabGroup.viewColumn };`);
  const flat = (l) => ((l && l.groups) || []).flatMap((g) => g.tabs.map((x) => ({ ...x, column: g.column })));
  const pageOf = async (id) => {
    for (const f of page.frames()) {
      try { if (await f.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x && !!document.body.dataset.status, id)) return f; } catch (_) { /* not ready */ }
    }
    return null;
  };
  const closeRaw = (raw) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', raw).catch(() => false);
  const closeConv = async (id) => { for (const x of flat(await layout())) if (x.conv === id) await closeRaw(x.raw); };
  const newOf = {
    opencode: () => call('return vscode.commands.executeCommand("agentTower.chat.newOpenCodeConversation");'),
    claude: () => call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");'),
    codex: () => call('return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");'),
  };
  const show = (id) => call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', id).catch(() => false);
  const standDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reload-page-once-'));
  const codexHome = path.join(standDir, 'codex-home');
  fs.mkdirSync(codexHome);
  const conv = {};
  try {
    await k.setting('agentTower.chat.claude.channels', [{ name: 'Stand-in steady tab', program: process.execPath, args: [CLAUDE_STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: path.join(root, 'reload-page-once-claude.jsonl'), CLAUDE_STAND_IN_TRANSCRIPT: '1' } }]);
    await k.setting('agentTower.chat.codex.channels',
      [{ name: 'Stand-in', program: process.execPath, args: [CODEX_STAND_IN], env: { FAKE_CODEX_LOG: path.join(standDir, 'codex.jsonl'), CODEX_HOME: codexHome } }]);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'reload once: the workspace folder is trusted for Claude Code', trust);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});

    // A new conversation of each agent, answered, so that it has a title while its resource says "New conversation".
    for (const agent of AGENTS) {
      const what = `reload once, ${NAMES[agent]}`;
      const known = flat(await layout()).map((x) => x.raw);
      await newOf[agent]().catch(() => {});
      const raw = await until(async () => { const x = flat(await layout()).find((y) => !known.includes(y.raw)); return x ? x.raw : null; }, 30000) || '';
      if (!check(!!raw, `${what}: a new conversation opens in a tab`, await layout())) return;
      await show(raw);
      const f = await until(() => pageOf(raw), 30000);
      if (!check(!!f, `${what}: its page loads`, raw)) return;
      await f.fill('#input', ASK[agent]);
      await f.press('#input', 'Enter');
      /* A new Codex conversation's tab is taken over by the thread its first message starts. */
      const id = await until(async () => {
        const mine = flat(await layout()).find((x) => x.raw === raw);
        const s = mine && mine.conv ? await ext('return api.test.snapshot(arg);', mine.conv).catch(() => null) : null;
        return s && s.activity === 'stopped' && s.lastReplyAt && s.named ? mine.conv : null;
      }, 90000) || '';
      if (!check(!!id, `${what}: the first message is answered and the conversation has a title`, await layout())) return;
      conv[agent] = { id, raw, title: ((await ext('return api.test.snapshot(arg);', id)) || {}).title || '' };
    }
    const A = conv.opencode, B = conv.claude, C = conv.codex;
    // The layout: A in front in the first group, B behind it and made sticky, and C in front in a second group.
    await show(C.id);
    await call('await vscode.commands.executeCommand("workbench.action.moveEditorToRightGroup"); return true;').catch(() => {});
    await show(B.id);
    await call('await vscode.commands.executeCommand("workbench.action.pinEditor"); return true;').catch(() => {});
    await show(A.id);
    await call('await vscode.commands.executeCommand("workbench.action.focusFirstEditorGroup"); return true;').catch(() => {});
    const before = await until(async () => {
      const l = await layout();
      const at = (id) => flat(l).find((x) => x.conv === id) || {};
      return at(A.id).active && at(A.id).column === 1 && at(B.id).column === 1 && !at(B.id).active && at(B.id).pinned && at(C.id).active && at(C.id).column === 2 && l.focus === 1 ? l : null;
    }, 15000);
    if (!check(!!before, 'reload once: A in front of the first group, B behind it and sticky, C in front of a second group, the focus in the first', await layout())) return;
    for (const c of [A, B, C]) {
      const x = flat(before).find((y) => y.conv === c.id);
      c.name = x.name;
      check(x.name === 'New conversation' && x.label.includes(onTab(c.title)), `reload once: the tab of "${c.title}" shows its title while its resource says New conversation`, x);
    }
    /* The record of the window's chat tabs is written a moment after a change. */
    await sleep(1500);

    /* Each reload is checked against the tabs as they were just before it. */
    let prior = before;
    for (const n of [1, 2]) {
      const what = `reload ${n}`;
      const names0 = await page.evaluate(tabNames).catch(() => []);
      const mark = marks(user);
      const samples = [];
      let sampling = true;
      const t0 = Date.now();
      const sampler = (async () => {
        while (sampling) {
          const at = Date.now() - t0;
          const names = await page.evaluate(tabNames).catch(() => null);
          const pages = [];
          for (const fr of page.frames()) {
            try { const p = await fr.evaluate(pageNow); if (p && [A.id, B.id, C.id].includes(p.conversation)) pages.push(p); } catch (_) { /* not ready, or gone */ }
          }
          samples.push({ at, names, pages });
          await sleep(25);
        }
      })();
      const reloadAt = Date.now();
      await reload();
      const up = await until(() => ext('return !!(api && api.test);').catch(() => false), 120000);
      const shown = await until(async () => {
        const a = await pageOf(A.id), c = await pageOf(C.id);
        const ready = async (g) => !!g && await g.evaluate(() => document.body.dataset.status === 'idle' && document.getElementById('log').children.length > 0).catch(() => false);
        return (await ready(a)) && (await ready(c)) ? true : null;
      }, 90000);
      /* The tab behind is named a moment after the start, and a page opened again would load well within this. */
      await sleep(5000);
      sampling = false;
      await sampler;
      const after = await layout();
      const made = up ? await ext('return [api.test.pagesMade(arg[0]), api.test.pagesMade(arg[1]), api.test.pagesMade(arg[2])];', [A.id, B.id, C.id]).catch(() => null) : null;
      const lines = since(user, mark).filter((l) => PUT.test(l)).map((l) => { const m = PUT.exec(l); return { id: m[1], ms: Number(m[2]) }; });
      const read = samples.filter((x) => x.names && x.names.length);
      const origins = (id) => [...new Set(samples.flatMap((x) => x.pages.filter((p) => p.conversation === id).map((p) => p.origin)).filter((o) => o > reloadAt))];
      const twice = read.filter((x) => [A, B, C].some((c) => x.names.filter((m) => m.includes(onTab(c.title))).length > 1));
      /* Reads that show one tab more than before the reload: the old tab next to the one that replaced it. */
      const extra = read.filter((x) => x.names.length > names0.length);
      const firstAfter = read.find((x) => x.at > reloadAt - t0 + 300) || null;
      fs.writeFileSync(path.join(dir, `reload-${n}.json`), JSON.stringify({ conv, before, after, made, lines, names0, samples }, null, 1));
      const extraMs = extra.length ? extra[extra.length - 1].at - extra[0].at : 0;
      console.log(`  note  reload once, ${what}: ${read.length} reads of the tab bar; ${extra.length} with a tab more than before (${extraMs} ms from the first to the last of them); the window logged ${JSON.stringify(lines)}; pages made ${JSON.stringify(made)}`);
      check(!!up && !!shown, `reload once, ${what}: each tab in front shows its page with its conversation`, { up, shown, after });
      check(read.length > 5 && !twice.length, `reload once, ${what}: no read of the tab bar shows two tabs with the same conversation's title`,
        { twice: twice.slice(0, 3).map((x) => ({ at: x.at, names: x.names })) });
      check(!!made && made[0] === 1 && made[1] === 0 && made[2] === 1 && origins(A.id).length === 1 && origins(C.id).length === 1 && origins(B.id).length === 0,
        `reload once, ${what}: one page is made for A and one for C, each with a single performance.timeOrigin, and none for B, behind them, until B is shown`,
        { made, A: origins(A.id), B: origins(B.id), C: origins(C.id) });
      const at = (l, id) => flat(l).find((x) => x.conv === id) || null;
      const order = (l) => ((l && l.groups) || []).map((g) => ({ column: g.column, tabs: g.tabs.map((x) => [x.conv, x.active, x.pinned, x.preview]) })).filter((g) => g.tabs.length);
      check(JSON.stringify(order(after)) === JSON.stringify(order(prior)),
        `reload once, ${what}: each group has its conversations in the same order, the same one in front, sticky or a preview as before`,
        { before: order(prior), after: order(after) });
      check(after.focus === prior.focus, `reload once, ${what}: the same group has the focus`, { focus: [prior.focus, after.focus], lines });
      prior = after;
      check([A, B, C].every((c) => { const x = at(after, c.id); return !!x && x.name === onTab(c.title); }),
        `reload once, ${what}: each tab's resource carries its conversation's title`, flat(after).map((x) => [x.conv, x.name]));
      if (n === 1) {
        console.log(`  note  reload once: the old tab and the one put in its place were both in the tab bar for ${extraMs} ms on the reads (${extra.length} reads), and ${JSON.stringify(lines.map((l) => l.ms))} ms as the window logged it for the tabs it resolved`);
        check(lines.length === 2 && lines.every((l) => [A.id, C.id].includes(l.id)), 'reload once, reload 1: the window puts the two tabs in front under their titles before their pages are made', lines);
        await shot('reload-page-once-01', { features: ['a tab comes back once after a reload'], part: '#workbench\\.parts\\.editor',
          expect: `Two editor groups after the window reloaded. In the left one an OpenCode chat tab named "${onTab(A.title)}" in front, with its message "${ASK.opencode}" and the reply under it, and behind it a sticky (pinned) tab "${onTab(B.title)}"; in the right one a Codex chat tab "${onTab(C.title)}" with its conversation. No tab named "New conversation" and no two tabs of the same name.` });
      } else {
        const wrong = firstAfter ? read.filter((x) => x.at >= firstAfter.at && x.names.length >= 3 && ![A, B, C].every((c) => x.names.some((m) => m.includes(onTab(c.title))))) : [];
        const first = read.find((x) => x.at > reloadAt - t0 + 300 && x.names.length >= 3) || null;
        check(!!first && [A, B, C].every((c) => first.names.some((m) => m.includes(onTab(c.title)))) && !wrong.length && !extra.length && !lines.length,
          'reload once, reload 2: the tab bar shows each conversation\'s title from the first read that shows the tabs, and no tab is put in place of another',
          { first: first && { at: first.at, names: first.names }, wrong: wrong.slice(0, 3).map((x) => ({ at: x.at, names: x.names })), extra: extra.length, lines });
      }
    }
  } finally {
    for (const c of Object.values(conv)) await closeConv(c.id);
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await k.setting('agentTower.chat.claude.channels', claudeWas).catch(() => {});
    await k.setting('agentTower.chat.codex.channels', codexWas).catch(() => {});
  }
}

module.exports = { run };
