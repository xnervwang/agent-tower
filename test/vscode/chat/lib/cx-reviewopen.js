// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * cx-reviewopen, for test/vscode/chat/run.js on the fake backend: with agentTower.chat.codex.reviewDelivery at
 * 'detached', /review's Review uncommitted changes on a Codex page starts the review in a conversation of its own, which
 * opens in a tab of its own at once, as Codex's page goes to the review's conversation once it has started; the
 * conversation /review was typed in keeps the row Code review started in a new chat, with no details to open, and a
 * click on it brings the review's tab to the front again. The page is opened as New Codex Conversation in a Tab opens
 * one, its channel the stand-in app-server the engine's checks run against (test/fake-codex-app-server.js), in the
 * window's folder made a git repository with a file changed since its commit. Then git init with a page open: on a
 * new Codex page opened while the folder is no repository again, the / menu has no Code review, and once git init has
 * made the folder one, the menu opened again lists it with no message sent, as Codex's page offers /review as soon as
 * the folder is a repository.
 */
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
/* How long the Codex engine keeps its answer to whether a folder is in a git repository (review-init.js), which it gives
   a new page's / list /review by. */
const { REPO_KEPT_MS } = require(path.join(ROOT, 'src', 'engines', 'codex', 'review-init.js'));
const EDITOR = '#workbench\\.parts\\.editor';
const QUIET = 'agentTower.notifications.waiting';
const STARTED = 'Code review started in a new chat';

/* `folder` made a git repository with one commit on main and a file changed since, unless it is one already: a function
   that undoes it, or one that does nothing. */
function makeRepo(folder) {
  const dot = path.join(folder, '.git');
  if (fs.existsSync(dot)) return () => {};
  const git = (...args) => cp.execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', ...args],
    { cwd: folder, stdio: 'pipe', encoding: 'utf8' });
  const file = path.join(folder, 'expenses', 'ledger.py');
  git('init', '-q');
  git('checkout', '-q', '-B', 'main');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, 'def total(rows):\n    return sum(r.amount for r in rows)\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'Start');
  fs.appendFileSync(file, '\n\ndef months(rows):\n    return list({r.month for r in rows})\n');
  return () => {
    try { fs.rmSync(dot, { recursive: true, force: true }); } catch (_) { /* left */ }
    try { fs.unlinkSync(file); } catch (_) { /* left */ }
  };
}

/* The editor's tabs: each one's label and whether it is the active one of the active group. */
const TABS = 'return vscode.window.tabGroups.all.flatMap((g) => g.tabs.map((t, i) => ({ label: t.label, index: i, active: t.isActive && g.isActive, web: !!(t.input && t.input.viewType), uri: t.input && t.input.uri ? String(t.input.uri) : "" })));';
/* Closes the webview tabs after the first `keep` of them. */
const CLOSE_AFTER = 'const web = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input && t.input.viewType); await vscode.window.tabGroups.close(web.slice(arg[0])); return true;';

/* Whether the / menu's rows `rows` list Code review, its /review: the page's list comes with the page's first messages,
   and the menu opened before it is drawn again once it is there. */
const listsReview = (rows) => Array.isArray(rows) && rows.some((r) => r.item && r.name === 'Code review');

/* The rows of the / menu, or null while it is closed. */
function readMenu() {
  const m = document.getElementById('menu');
  if (!m || m.hidden) return null;
  return [...m.children].map((r) => ({ text: r.textContent.replace(/\s+/g, ' ').trim(), item: r.classList.contains('menu-item'), name: (r.querySelector('.menu-name') || {}).textContent || '', index: r.dataset.index || '' }));
}

/* What the page draws of the row the review left in its conversation. */
function readRow(words) {
  const row = [...document.querySelectorAll('#log .tool.other')].find((r) => r.textContent.includes(words));
  if (!row) return null;
  const head = row.querySelector('.tool-head');
  const chev = row.querySelector('.chev');
  const box = row.querySelector('.other-detail');
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0;
  return { chat: row.classList.contains('cx-review-chat'), chevShown: shown(chev), detailShown: shown(box),
    named: /sessionId|"cwd"/.test(row.textContent), label: head ? head.getAttribute('aria-label') || '' : '', open: row.classList.contains('open') };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder } */
async function run(t) {
  const { page, call, check, until, sleep } = t;
  const { setting } = require('./window').helpers(call);
  const shot = async (name, opts) => { await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {}); return t.shot(name, opts); };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-reviewopen-'));
  const log = path.join(dir, 'fake-codex.jsonl');
  const made = !!t.folder && !fs.existsSync(path.join(t.folder, '.git'));
  let undo = t.folder ? makeRepo(t.folder) : () => {};
  /* The step before may have opened a Codex page in this folder while it was none, and a page made while the engine
     still keeps that answer is given a / list without /review, which it keeps until a turn ends: the page is opened
     only once that answer has run out. */
  const madeAt = Date.now();
  await setting(QUIET, false).catch(() => {});
  let kept = null;
  try {
    await setting('agentTower.chat.codex.reviewDelivery', 'detached');
    await setting('agentTower.chat.codex.channels', [{ name: 'Review stand-in', program: process.execPath, args: [FAKE], env: { FAKE_CODEX_LOG: log } }]);
    await sleep(500);
    kept = (await call(TABS).catch(() => [])).filter((x) => x.web).length;
    if (made) await sleep(Math.max(0, madeAt + REPO_KEPT_MS + 250 - Date.now()));
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("agentTower.chat.newCodexConversation"); return true;').catch(() => {});
    await sleep(1500);
    const first = await until(async () => {
      const f = await t.frameWith(page, 'body[data-agent="Codex"] #input', 30000);
      if (!f) return null;
      return (await f.evaluate(() => !!document.body.dataset.status).catch(() => false)) ? f : null;
    }, 30000);
    if (!check(!!first, 'a Codex page opens for a detached review through the Codex channel', null)) return;
    const before = await call(TABS).catch(() => []);
    const own = before.find((x) => x.active);

    // 761. /review with reviewDelivery at detached.
    await first.fill('#input', '');
    await first.click('#input');
    await first.type('#input', '/rev');
    const rows = (await until(() => first.evaluate(readMenu).then((r) => (listsReview(r) ? r : null)), 8000)) || await first.evaluate(readMenu).catch(() => null);
    const review = (rows || []).find((r) => r.item && r.name === 'Code review');
    if (!check(!!review, 'the / menu lists Code review, its /review', rows)) return;
    await first.click(`#menu .menu-item[data-index="${review.index}"]`);
    const sub = await until(() => first.evaluate(readMenu).then((r) => (r && r.some((x) => x.text === 'Review uncommitted changes') && !r.some((x) => /Loading branches/.test(x.text)) ? r : null)), 8000);
    const uncommitted = (sub || []).find((r) => r.text === 'Review uncommitted changes');
    if (!check(!!uncommitted, "/review's menu offers Review uncommitted changes", sub)) return;
    await first.click(`#menu .menu-item[data-index="${uncommitted.index}"]`);

    const opened = await until(async () => {
      const tabs = await call(TABS).catch(() => []);
      const web = tabs.filter((x) => x.web);
      const front = web.find((x) => x.active);
      return web.length === before.filter((x) => x.web).length + 1 && front && !before.some((x) => x.uri === front.uri) ? tabs : null;
    }, 20000);
    check(!!opened, "the review's conversation opens in a tab of its own at once, the tab in front", { before, after: await call(TABS).catch(() => []) });
    const reviewUri = opened ? (opened.find((x) => x.web && x.active) || {}).uri : '';
    await shot('cxro1-review-tab', { features: ['codex detached review'], part: EDITOR,
      expect: 'A second Codex tab is in front: the conversation the review runs in, opened by itself right after Review uncommitted changes was picked; its tab is the active one beside the tab /review was typed in.' });

    /* Back to the conversation /review was typed in. */
    if (own && own.index < 9) await call(`await vscode.commands.executeCommand("workbench.action.openEditorAtIndex${own.index + 1}"); return true;`).catch(() => {});
    const back = await until(async () => {
      const f = await t.frameWith(page, '#log .cx-review-chat', 5000);
      return f && (await f.evaluate(readRow, STARTED).catch(() => null)) ? f : null;
    }, 15000);
    const row = back ? await back.evaluate(readRow, STARTED) : null;
    check(!!row && row.chat && !row.chevShown && !row.detailShown && !row.named && row.label === 'Open the review chat',
      `the conversation /review was typed in keeps the row ${STARTED}, which opens the review's conversation, with no details of the session to show`, row);
    await shot('cxro2-review-row', { features: ['codex detached review'], part: EDITOR,
      expect: `The conversation /review was typed in, in front again: its log ends with the row "${STARTED}" and an open-in-a-tab mark at its right, with no chevron; nothing under it shows a sessionId or cwd.` });
    if (!back) return;
    const wasActive = (await call(TABS).catch(() => [])).filter((x) => x.web).findIndex((x) => x.active);
    await back.click('#log .cx-review-chat .tool-head');
    const again = await until(async () => {
      const tabs = (await call(TABS).catch(() => [])).filter((x) => x.web);
      const i = tabs.findIndex((x) => x.active);
      return i >= 0 && i !== wasActive && (!reviewUri || tabs[i].uri === reviewUri) ? tabs : null;
    }, 10000);
    const still = back ? await back.evaluate(readRow, STARTED).catch(() => null) : null;
    check(!!again && !!still && !still.open && !still.detailShown && !still.named, "a click on the row brings the review's tab to the front, and opens no details", { again, still });

    if (made) await gitInitWithPageOpen(t, undo).then((u) => { undo = u; });
  } finally {
    if (typeof kept === 'number') await call(CLOSE_AFTER, [kept]).catch(() => {});
    await setting('agentTower.chat.codex.channels', undefined).catch(() => {});
    await setting('agentTower.chat.codex.reviewDelivery', undefined).catch(() => {});
    await setting(QUIET, undefined).catch(() => {});
    undo();
  }
}

/* The folder made no repository again, a new Codex page is opened once the engine's answer about it has run out (so
   that the page starts knowing it is none), and its / menu has no Code review; git init then, and the menu opened again
   without a message sent lists Code review, the page asking the engine again as the menu opens. Gives the function
   that undoes the repository made. */
async function gitInitWithPageOpen(t, undo) {
  const { page, call, check, until, sleep } = t;
  undo();
  const goneAt = Date.now();
  await call(`await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;`).catch(() => {});
  await sleep(Math.max(0, goneAt + REPO_KEPT_MS + 250 - Date.now()));
  const known = new Set();
  for (const f of page.frames()) known.add(f);
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("agentTower.chat.newCodexConversation"); return true;').catch(() => {});
  await sleep(1500);
  const fresh = await until(async () => {
    for (const f of page.frames()) {
      if (known.has(f)) continue;
      const ok = await f.evaluate(() => !!document.querySelector('body[data-agent="Codex"] #input') && !!document.body.dataset.status
        && !document.querySelector('#log .tool, #log .user')).catch(() => false);
      if (ok) return f;
    }
    return null;
  }, 30000);
  if (!check(!!fresh, 'a new Codex page opens in the folder while it is no git repository', null)) return () => {};
  const menuOf = async (typed) => {
    await fresh.fill('#input', '');
    await fresh.click('#input');
    await fresh.type('#input', typed);
  };
  const close = async () => { await fresh.fill('#input', '').catch(() => {}); await fresh.press('#input', 'Escape').catch(() => {}); };
  await menuOf('/');
  const none = await until(() => fresh.evaluate(readMenu).then((r) => (r && r.some((x) => x.item) ? r : null)), 8000);
  check(!!none && !listsReview(none), 'the / menu has no Code review while the folder is no git repository', none);
  await close();
  const again = makeRepo(t.folder);
  await menuOf('/');
  const rows = (await until(() => fresh.evaluate(readMenu).then((r) => (listsReview(r) ? r : null)), 3000)) || await fresh.evaluate(readMenu).catch(() => null);
  check(listsReview(rows), 'git init with the page open: the / menu opened again lists Code review with no message sent', rows);
  await close();
  return again;
}

module.exports = { run, listsReview };
