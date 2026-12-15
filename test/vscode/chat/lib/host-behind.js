// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation in the conversation host (agentTower.chat.runInBackground) that stops at a permission request, its tab
 * behind another's when the window reloads, on the fake backend. The tab is not brought to the front by itself and gets
 * no page; the host keeps the conversation waiting with no window on it, and the session list and the status bar say
 * it needs the user. Clicked then, its page shows the request, and answering it there ends the turn. The setting goes
 * back off.
 */
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FIRST = 'Hello there, please fix the failing test';
const SIDEBAR = '#workbench\\.parts\\.sidebar';
const OPEN = '#log .permission:not(.settled) button[data-decision="allowOnce"]';

/* t: { page, call, ext, check, shot, until, sleep, frameWith, reload, home, chatUris, front } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, reload, home, chatUris, front } = t;
  const { setting } = require('./window').helpers(call);
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const d = dirs(path.join(home, '.agent-tower'));
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  const inFront = () => call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom ? t.input.uri.path.split("/")[1] : "";');
  const fresh = async (known) => until(async () => { const x = await inFront(); return x && !known.includes(`agenttowerchat-session:/${x}`) ? x : null; }, 15000) || '';
  const done = async () => { await setting('agentTower.chat.runInBackground', false); await reloaded(); };

  // B1. The setting on, after a reload.
  await setting('agentTower.chat.runInBackground', true);
  await reloaded();
  check(await ext('return api.test.usesHost();') === true, 'with agentTower.chat.runInBackground on, the chat pages use the conversation host');

  // B2. A conversation stops at a permission request; another conversation's tab opens in front of it.
  const before = (await chatUris()) || [];
  await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
  const id = await fresh(before);
  let f = id ? await frameWith(page, '#input', 30000, id) : null;
  if (f) { await f.fill('#input', FIRST); await f.press('#input', 'Enter'); }
  const asked = f ? await until(() => f.$(OPEN), 30000) : null;
  check(!!id && !!asked, 'a conversation in the host stops at a permission request', id);
  if (!asked) { await done(); return; }
  const known = (await chatUris()) || [];
  await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
  const other = await fresh(known);
  check(!!other && other !== id && !!await frameWith(page, '#input', 30000, other), 'another conversation opens in a tab in front of it', { id, other });

  // B3. After a reload its tab is behind the other's and is not shown: no page, and the host keeps the request open.
  await reloaded();
  const tabs = await call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputCustom && t.input.viewType === "agentTower.chat.chat")
    .map((t) => ({ id: t.input.uri.path.split("/")[1], active: t.isActive, column: t.group.viewColumn }));`);
  const mine = (tabs || []).find((x) => x.id === id), theirs = (tabs || []).find((x) => x.id === other);
  check(!!mine && !!theirs && !mine.active && theirs.active && mine.column === theirs.column, 'after the reload its tab is back behind the other one, in the same group', tabs);
  await sleep(10000);
  const pages = (await ext('return api.test.chatPages();')) || [];
  check(!pages.includes(id), 'ten seconds after the reload its tab still has no page: nothing brought it to the front', { id, pages });
  const held = ((await askHost('conversations', { d }).catch(() => null)) || []).filter((c) => c.id === id);
  check(held.length === 1 && held[0].state === 'waiting' && held[0].attached === 0 && (held[0].waitingFor || {}).kind === 'permission',
    'the host holds it once, waiting at the permission request, with no window on it', held);

  // B4. Without a click, the session list shows it waiting for the user, and so does the status bar.
  const list = require('./session-list').create({ page, call, until, sleep });
  await list.show();
  const red = await list.wait((r) => (list.find(r, id) || {}).dot === 'red', 30000);
  check(!!red, 'its row in the session list has the red dot of a conversation that waits for the user', red && list.find(red, id));
  await list.sl.locator('.sl-chip[data-chip="needs"]').click();
  const needs = await list.wait((r) => r.some((x) => x.id === id && x.shown && x.section !== 'closed'), 10000);
  const count = await list.sl.evaluate(() => Number((document.querySelector('.sl-chip[data-chip="needs"] .sl-chip-n') || {}).textContent || 0)).catch(() => 0);
  check(!!needs && count >= 1, 'the Needs you chip keeps it, and counts it', { count, rows: needs && needs.filter((x) => x.shown).map((x) => x.title) });
  /* The number Agent Tower's status bar entry gives for the conversations that need the user, 0 without the entry. */
  const needing = () => page.evaluate(() => {
    const item = [...document.querySelectorAll('.statusbar-item')].find((e) => /\d+ conversations? needs? you/.test(e.textContent));
    return item ? Number((/(\d+)/.exec(item.textContent) || [])[1]) : 0;
  });
  const n = await until(async () => (await needing()) || null, 20000) || 0;
  check(n >= 1, 'the status bar says conversations need the user', { status: n, chip: count });
  await list.away();
  await shot('hb1-behind-needs-you', { features: ['restored tab waiting'],
    expect: `The session list in the side bar with the Needs you chip chosen: the row "${FIRST}" with a red dot, among any other conversation that needs the user. In the editor area the chat tab in front shows another conversation's empty page (the logo, "What to do first? Ask about this codebase or we can start writing code." and its recent conversations); the tab of "${FIRST}" is beside it, not in front, named after its resource (it may read "New conversation" with its id). The status bar at the bottom has an entry "<n> conversation(s) need(s) you", n being 1 or more.` });
  await list.sl.locator('.sl-chip[data-chip="all"]').click();

  // B5. Clicked, its tab shows the request, and answering it ends the turn.
  await front(`agenttowerchat-session:/${id}`);
  f = await frameWith(page, '#input', 30000, id);
  const open = f ? await until(() => f.$(OPEN), 30000) : null;
  check(!!open, 'once its tab is clicked, its page shows the permission request, open');
  if (open) {
    await page.mouse.move(2, 450);
    await shot('hb2-clicked-request', { part: '#workbench\\.parts\\.editor', features: ['restored tab waiting'],
      expect: `The chat tab of "${FIRST}" in front, showing that message and the turn so far, which ends in an open permission request with its Allow and Deny buttons; the message box below it.` });
    await open.click();
  }
  const answered = f && open ? await until(() => f.evaluate(() => (document.body.dataset.status === 'idle' && !document.querySelector('#log .permission:not(.settled)')) || null), 40000) : null;
  check(!!answered, 'answering it there ends the turn');
  const fewer = answered ? await until(async () => { const m = await needing(); return m === n - 1 ? { m } : null; }, 20000) : null;
  check(!!fewer, 'and the status bar counts one conversation fewer: the one counted while its tab had no page', { before: n, after: await needing() });
  const after = ((await askHost('conversations', { d }).catch(() => null)) || []).filter((c) => c.id === id);
  check(after.length === 1 && after[0].state !== 'waiting', 'and the host no longer has it waiting', after);
  await done();
  check(await ext('return api.test.usesHost();') === false, 'with the setting back off, the chat pages run their engines in the window again');
}

module.exports = { run };
