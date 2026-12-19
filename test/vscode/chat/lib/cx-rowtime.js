// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The time of a Codex conversation that Codex took in from a transcript put in its sessions folder and has not opened
 * since, for test/vscode/chat/run.js, against the stand-in app-server (test/fake-codex-app-server.js with
 * test/fake-codex/session-list.js) as the only Codex channel. As Codex does for such a conversation, the stand-in dates
 * its record a minute ago and gives none of its turns; its rollout says its last turn ended four days and two hours
 * ago. The listing dates it at that turn's end, as Codex's own panel dates the conversation days back, not a minute ago
 * (src/engines/codex/session-list.js readReplies). A new Codex conversation's empty page lists the folder's three newest
 * conversations under Recent sessions, by that date: it lists this one as 4d, or, in a folder with three newer ones (a
 * corpus home's), leaves it out for them. The session list's row says 4d and the row's hover has its Last active at
 * that turn's end. The channel setting goes back as it was and the tab closes.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const LISTS = path.join(ROOT, 'test', 'fake-codex', 'session-list.js');
const THREAD = '01a2c0de-0000-7000-8000-0000000000f6';
const TITLE = 'Budget check taken in';
const CHANNEL = 'Codex stand-in';
const EDITOR = '#workbench\\.parts\\.editor';
const SIDEBAR = '#workbench\\.parts\\.sidebar';

/* As the session list writes a time in its hover (src/session-list.js stampOf). */
function stampOf(ms) {
  const d = new Date(ms), p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/* The stand-in's threads and the conversation's rollout, under `dir`: its last turn ended `ended` (s), Codex's record
   dated `took` (s). */
function seed(dir, folder, ended, took) {
  fs.mkdirSync(dir, { recursive: true });
  const iso = (s) => new Date(s * 1000).toISOString();
  const start = ended - 30;
  const rows = [
    { timestamp: iso(start - 60), type: 'session_meta', payload: { id: THREAD, cwd: folder, timestamp: iso(start - 60) } },
    { timestamp: iso(start), type: 'event_msg', payload: { type: 'task_started', turn_id: 'turn-1', started_at: start } },
    { timestamp: iso(start), type: 'turn_context', payload: { turn_id: 'turn-1', cwd: folder } },
    { timestamp: iso(start), type: 'event_msg', payload: { type: 'user_message', message: 'Add a budget check to the report.' } },
    { timestamp: iso(ended), type: 'response_item', payload: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Added the budget check.' }] } },
    { timestamp: iso(ended), type: 'event_msg', payload: { type: 'task_complete', turn_id: 'turn-1', completed_at: ended, last_agent_message: 'Added the budget check.' } },
  ];
  const rollout = path.join(dir, `rollout-${THREAD}.jsonl`);
  fs.writeFileSync(rollout, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
  const threads = path.join(dir, 'threads.json');
  fs.writeFileSync(threads, JSON.stringify({
    threads: [{ id: THREAD, sessionId: THREAD, preview: 'Add a budget check to the report.', name: TITLE, cwd: folder, path: rollout,
      createdAt: start - 60, updatedAt: took, recencyAt: took, status: { type: 'notLoaded' }, source: 'vscode', modelProvider: 'test', model: 'gpt-test' }],
    readStates: {},
    turns: { [THREAD]: [] },
    sections: [],
  }));
  return threads;
}

/* t: { page, call, ext, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, folder, root } = t;
  const { setting } = require('./window').helpers(call);
  const real = fs.realpathSync.native(folder);
  const now = Math.floor(Date.now() / 1000);
  const ended = now - (4 * 24 + 2) * 3600;
  const threads = seed(path.join(root, 'cx-rowtime'), real, ended, now - 60);
  const was = await call('const i = vscode.workspace.getConfiguration("agentTower.chat.codex").inspect("channels"); return i && i.globalValue !== undefined ? i.globalValue : null;');
  let opened = '';
  try {
    await setting('agentTower.chat.codex.channels', [{ name: CHANNEL, program: process.execPath, args: [FAKE], env: { FAKE_CODEX_EXTRA: LISTS, FAKE_CODEX_THREADS: threads } }]);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;');
    const before = new Set(await call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).map((x) => x.input && x.input.uri ? x.input.uri.toString() : "");'));
    await call('return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
    opened = await until(async () => {
      const now2 = await call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).map((x) => x.input && x.input.uri ? x.input.uri.toString() : "");');
      return now2.find((u) => u && !before.has(u)) || null;
    }, 30000) || '';

    // RT1. The listing, by which the empty page ranks the folder's conversations, dates the conversation at its last
    // turn's end, and Recent sessions, the three newest, places it by that date: its row ends with 4d, or, with three
    // conversations of the folder newer than it, it is not among the rows and each row is newer.
    const empty = await frameWith(page, '#recent .recent-row', 30000);
    if (!check(!!empty, 'cx-rowtime: a new Codex conversation\'s empty page lists the folder\'s recent conversations')) return;
    const dated = async () => {
      const rows = await ext('return api.test.sessions();').catch(() => null);
      const r = Array.isArray(rows) ? rows.find((x) => x && x.id === THREAD) : null;
      return r ? { lastActiveAt: r.lastActiveAt, fromTurnEnd: Math.round((Number(r.lastActiveAt) - ended * 1000) / 1000) } : null;
    };
    const listing = await until(async () => { const d = await dated(); return d && Math.abs(d.fromTurnEnd) < 60 ? d : null; }, 20000) || await dated();
    const readRecent = () => empty.evaluate((title) => {
      const rows = [...document.querySelectorAll('#recent .recent-row')];
      const row = rows.find((r) => ((r.querySelector('.recent-title') || {}).textContent || '') === title);
      const meta = row && row.querySelector('.recent-meta');
      return { agent: document.body.dataset.agent || '', found: !!row, meta: meta ? meta.textContent : '', hover: meta ? meta.title || '' : '',
        metas: rows.map((r) => (r.querySelector('.recent-meta') || {}).textContent || ''),
        rows: rows.map((r) => `${(r.querySelector('.recent-title') || {}).textContent || ''} | ${(r.querySelector('.recent-meta') || {}).textContent || ''}`) };
    }, TITLE);
    /* A row's age in days, read the way the page writes it (shared/page/kit.js age); an age it does not write that way
       counts as older than any. */
    const UNIT = { m: 1 / 1440, h: 1 / 24, d: 1, mo: 30, y: 365 };
    const daysOf = (meta) => { if (meta === 'now') return 0; const m = /^(\d+)(mo|m|h|d|y)$/.exec(String(meta).trim()); return m ? Number(m[1]) * UNIT[m[2]] : Infinity; };
    const placed = (r) => !!r && r.agent === 'Codex' && (r.found ? r.meta === '4d' : r.metas.length >= 3 && r.metas.every((m) => daysOf(m) <= 4));
    const recent = await until(async () => { const r = await readRecent().catch(() => null); return placed(r) ? r : null; }, 20000) || await readRecent().catch(() => null);
    check(!!listing && Math.abs(listing.fromTurnEnd) < 60 && placed(recent),
      'cx-rowtime: a conversation Codex took in a minute ago, whose last turn ended four days ago, is dated at that turn\'s end, and under a new Codex page\'s Recent sessions ends with 4d, as Codex\'s panel dates it, or is left out for three newer conversations of the folder', { listing, recent });
    await page.mouse.move(2, 450);
    await shot('cx-rowtime-1-recent', { features: ['codex row time'], part: EDITOR,
      expect: `A new Codex conversation's empty chat tab: the Codex wordmark in the middle, and under Recent sessions either a row "${TITLE}" ending with "4d" (not "1m" or "now"), or, in a folder with newer conversations, three rows of those, none of them "${TITLE}", each ending with a time of 4d or less. The message box is at the bottom, empty.` });

    // RT2. The session list's row says 4d, and its hover's Last active is the time the last turn ended.
    await call('await vscode.commands.executeCommand("workbench.view.extension.agentTowerSessions"); return true;');
    const sl = await frameWith(page, '.sl-root .sl-new', 30000);
    if (!check(!!sl, 'cx-rowtime: the session list shows')) return;
    const readRow = () => sl.evaluate((id) => {
      const row = [...document.querySelectorAll('.sl-row')].find((r) => { try { return JSON.parse(r.dataset.key || '[]')[1] === id; } catch (_) { return false; } });
      if (!row) return null;
      return { time: (row.querySelector('.sl-time') || {}).textContent || '', hover: (row._row && row._row.hover) || '' };
    }, THREAD);
    const want = `Last active ${stampOf(ended * 1000)}`;
    const listed = await until(async () => { const r = await readRow().catch(() => null); return r && r.time.trim() === '4d' && r.hover.split('\n').includes(want) ? r : null; }, 30000)
      || await readRow().catch(() => null);
    check(!!listed && listed.time.trim() === '4d', 'cx-rowtime: the session list\'s row of that conversation says 4d', listed);
    check(!!listed && listed.hover.split('\n').includes(want), `cx-rowtime: the row's hover has "${want}", when its last turn ended, not when Codex took it in`, listed && listed.hover.split('\n').filter((l) => /^(Started|Last active)/.test(l)));
    await page.mouse.move(5, 5);
    await sleep(300);
    await shot('cx-rowtime-2-list', { on: page, part: SIDEBAR, features: ['codex row time'],
      expect: `Agent Tower's session list in the side bar with a Codex row "${TITLE}" whose time at its right end reads "4d".` });
  } finally {
    if (opened) {
      await call('const u = arg; const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input && x.input.uri && x.input.uri.toString() === u); if (tabs.length) await vscode.window.tabGroups.close(tabs); return tabs.length;', opened).catch(() => {});
    }
    await setting('agentTower.chat.codex.channels', was).catch(() => {});
  }
}

module.exports = { run, THREAD };
